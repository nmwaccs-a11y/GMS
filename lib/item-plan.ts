import type { BaseUnit, BomLine, BomRevision, CatalogItem, ItemKind, ProductCategory } from './erp-types';
import type { ErpSeedData } from './erp-seed';
import { ITEM_KINDS, buildCatalogItem, itemFields, itemKind, quantityStep, roundQuantity } from './item-master';
import { RESERVED_PREFIXES, productCategories, saveProductCategory } from './product-categories';
import { bomLineIssue, canBuildItem } from './manufacturing-boms';

/**
 * A drafted product with its parts and recipes. The assistant fills one from a description, the person
 * corrects it, and `applyItemPlan` then saves it through the same checks as items entered by hand.
 */
export type PlanSpec = { key: string; value: string };

export type PlanPart = {
  key: string;
  /** 'product', or the key of the sub-assembly this part goes into. */
  usedIn: string;
  /** An item already in the catalog, or '' for a new one. */
  itemId: string;
  name: string;
  /** Item type and subtype, for example component.bearing. */
  type: string;
  unit: BaseUnit;
  quantity: number;
  specs: Record<string, string>;
};

export type ItemPlan = {
  product: {
    itemId: string; name: string;
    /** A category already set up, or '' for a new one named below. */
    categoryId: string; categoryName: string; categoryPrefix: string; needsMotor: boolean;
    /** Keyed by the category's fields, or by label when the category is new. */
    specs: Record<string, string>;
  };
  parts: PlanPart[];
  notes: string[];
};

/** The item types a part can have. Finished products and scrap are never parts. */
export const PART_TYPES = (Object.keys(ITEM_KINDS) as ItemKind[]).filter(kind => kind !== 'fan' && kind !== 'scrap')
  .flatMap(kind => Object.entries(ITEM_KINDS[kind].subtypes).map(([subtype, option]) => ({
    id: kind + '.' + subtype, kind, subtype, label: option.label, units: option.units,
  })));

export const partType = (id: string) => PART_TYPES.find(type => type.id === id);
export const isSubAssembly = (part: PlanPart) => part.type.startsWith('motor.');
const isWire = (part: PlanPart) => part.type.startsWith('wire.');

const text = (value: unknown, max = 120) => (typeof value === 'string' ? value : '').trim().replace(/\s+/g, ' ').slice(0, max);
const same = (a: string, b: string) => text(a).toLowerCase() === text(b).toLowerCase();
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : [];
const record = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;

/** Matches a drafted value to the field's choices and strips units from number fields. No match is left blank to be chosen. */
function specValue(field: { key: string; choices?: string[]; number?: boolean }, value: string) {
  if (field.choices) return field.choices.find(choice => same(choice, value)) ?? '';
  if (field.number) return value.match(/\d+(\.\d+)?/)?.[0] ?? '';
  return value;
}

function planQuantity(value: unknown, unit: BaseUnit) {
  const quantity = Number(value);
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  return Math.max(quantityStep(unit), roundQuantity(quantity, unit));
}

/** The item a drafted line means: the code it gave, else one of the same type and name. */
function existingItem(items: CatalogItem[], code: string, name: string, kind: ItemKind) {
  const usable = items.filter(item => item.status === 'active' && itemKind(item) === kind);
  return usable.find(item => code !== '' && same(item.sku, code)) ?? usable.find(item => same(item.name, name));
}

/** An unused 2 to 5 letter code prefix, from the suggestion or else the category's name. */
function categoryPrefix(suggested: string, name: string, categories: ProductCategory[]) {
  const letters = (value: string) => value.toUpperCase().replace(/[^A-Z]/g, '');
  const used = (value: string) => RESERVED_PREFIXES.includes(value) || categories.some(category => category.prefix === value);
  for (const option of [letters(suggested).slice(0, 5), letters(name).slice(0, 3), letters(name).slice(0, 4), letters(name).slice(0, 5)]) {
    if (option.length >= 2 && !used(option)) return option;
  }
  return '';
}

/** Turns the assistant's answer, which cannot be trusted to follow every rule, into a plan the ERP can show and save. */
export function cleanItemPlan(answer: unknown, data: Pick<ErpSeedData, 'items' | 'boms' | 'productCategories'>): ItemPlan {
  const source = record(answer);
  const drafted = record(source.product);
  const categories = productCategories(data);
  const name = text(drafted.name);
  if (!name) throw new Error('The assistant did not name a product. Describe the product and try again.');

  const existing = existingItem(data.items, text(drafted.existingCode), name, 'fan');
  const categoryName = text(drafted.categoryName) || name;
  const category = categories.find(row => row.status === 'active' && same(row.name, categoryName));
  const productSpecs = list(drafted.specs).map(row => ({ key: text(row.key, 60), value: text(row.value) })).filter(row => row.key);
  const specs: Record<string, string> = {};
  if (category) {
    for (const field of category.fields) {
      const given = productSpecs.find(row => same(row.key, field.key) || same(row.key, field.label));
      specs[field.key] = given ? specValue({ key: field.key, choices: field.choices, number: field.type === 'number' }, given.value) : '';
    }
  } else {
    // Two products of a category must differ in a detail, so a new category always has a model.
    if (!productSpecs.some(row => /^model/i.test(row.key) && row.value)) specs.Model = name;
    for (const row of productSpecs.slice(0, 11)) {
      if (row.value && !Object.keys(specs).some(key => same(key, row.key))) specs[row.key] = row.value;
    }
  }

  const keys = new Set<string>(['product']);
  let parts: PlanPart[] = [];
  for (const row of list(source.parts).slice(0, 80)) {
    const type = partType(text(row.type)) ?? partType('component.other')!;
    const partName = text(row.name);
    if (!partName) continue;
    let key = text(row.key, 60) || 'part';
    for (let n = 2, base = key; keys.has(key); n++) key = base + '-' + n;
    keys.add(key);
    const found = existingItem(data.items, text(row.existingCode), partName, type.kind);
    const unit = found?.baseUnit ?? type.units.find(option => option === row.unit) ?? type.units[0];
    const given = list(row.specs);
    parts.push({
      key, usedIn: text(row.usedIn, 60) || 'product', itemId: found?.id ?? '', name: found?.name ?? partName,
      type: found?.profile ? found.profile.kind + '.' + found.profile.subtype : type.id, unit, quantity: planQuantity(row.quantity, unit),
      specs: Object.fromEntries(itemFields(type.kind, type.subtype).map(field => {
        const value = text(given.find(entry => same(text(entry.key), field.key) || same(text(entry.key), field.label))?.value);
        return [field.key, specValue({ ...field, number: field.key === 'diameter' || field.key === 'capacitance' }, value)];
      })),
    });
  }

  // Sub-assemblies go straight into the product. A part that names no real sub-assembly goes there too.
  const subs = parts.filter(isSubAssembly);
  const wound = subs.filter(part => part.type !== 'motor.sub_assembly' && part.specs.supply !== 'Buy');
  parts = parts.map(part => {
    const parent = subs.find(sub => sub.key === part.usedIn);
    if (isSubAssembly(part) || part.type.startsWith('packaging.') || !parent) {
      return { ...part, usedIn: isWire(part) && wound.length === 1 ? wound[0].key : 'product' };
    }
    return part;
  });
  // One the factory buys, or already has a recipe for, needs no parts here.
  const closed = new Set(subs.filter(sub => (!sub.itemId && sub.specs.supply === 'Buy') || data.items.some(item => item.id === sub.itemId &&
    (item.profile?.specs.supply === 'Buy' || data.boms.some(bom => bom.parentItemId === item.id && bom.status !== 'archived')))).map(sub => sub.key));
  parts = parts.filter(part => !closed.has(part.usedIn));
  // The same item twice in one recipe becomes one line.
  parts = parts.reduce<PlanPart[]>((kept, part) => {
    const twin = isSubAssembly(part) ? undefined : kept.find(other => other.usedIn === part.usedIn && other.type === part.type &&
      other.unit === part.unit && same(other.name, part.name));
    if (twin) twin.quantity = roundQuantity(twin.quantity + part.quantity, part.unit);
    else kept.push({ ...part });
    return kept;
  }, []);
  if (!parts.length) throw new Error('The assistant did not suggest any parts. Add more detail about the product and try again.');

  return {
    product: {
      itemId: existing?.id ?? '', name: existing?.name ?? name, categoryId: category?.id ?? '', categoryName: category?.name ?? categoryName,
      categoryPrefix: category?.prefix ?? categoryPrefix(text(drafted.categoryPrefix), categoryName, categories),
      needsMotor: category?.needsMotor ?? subs.length > 0, specs,
    },
    parts,
    notes: (Array.isArray(source.notes) ? source.notes : []).map(note => text(note, 240)).filter(Boolean).slice(0, 6),
  };
}

/** Changes a line's type, keeping only the unit and details that still apply. */
export function retypePart(part: PlanPart, typeId: string): PlanPart {
  const type = partType(typeId);
  if (!type) return part;
  const unit = type.units.includes(part.unit) ? part.unit : type.units[0];
  return { ...part, type: typeId, unit, quantity: planQuantity(part.quantity, unit),
    specs: Object.fromEntries(itemFields(type.kind, type.subtype).map(field => [field.key, part.specs[field.key] ?? ''])) };
}

/** Takes a line out, with the parts of it when it is a sub-assembly. */
export function removePart(plan: ItemPlan, key: string): ItemPlan {
  return { ...plan, parts: plan.parts.filter(part => part.key !== key && part.usedIn !== key) };
}

/**
 * Saves the plan: the category if it is new, the items that are new, and one draft recipe for the product
 * and for each sub-assembly with parts. Nothing is returned if any line fails, so a plan is saved whole or not at all.
 */
export function applyItemPlan(data: ErpSeedData, plan: ItemPlan, date: string, newId: () => string) {
  let next = data;
  const created: CatalogItem[] = [];
  const named = <T,>(name: string, run: () => T) => {
    try { return run(); } catch (error) {
      throw new Error((name || 'A line without a name') + ': ' + (error instanceof Error ? error.message : 'could not be saved.'));
    }
  };
  const add = (input: Parameters<typeof buildCatalogItem>[1]) => named(input.name, () => {
    const item = buildCatalogItem(next.items, input, newId(), productCategories(next));
    next = { ...next, items: [item, ...next.items] };
    created.push(item);
    return item;
  });
  const saved = (id: string, name: string) => {
    const item = next.items.find(row => row.id === id && row.status === 'active');
    if (!item) throw new Error((name || 'An item') + ' is no longer an active item. Choose another or add it as new.');
    return item;
  };

  const { product } = plan;
  let output: CatalogItem;
  if (product.itemId) output = saved(product.itemId, product.name);
  else {
    let categoryId = product.categoryId;
    let specs = product.specs;
    if (!categoryId) {
      categoryId = 'cat-' + newId();
      const labels = Object.keys(specs);
      next = { ...next, productCategories: named('Product category', () => saveProductCategory(next, {
        name: product.categoryName, prefix: product.categoryPrefix, unit: 'pcs', location: ITEM_KINDS.fan.location, needsMotor: product.needsMotor,
        status: 'active', fields: labels.map(label => ({ label, type: 'text' as const, required: false })),
      }, categoryId)) };
      const fields = next.productCategories!.find(row => row.id === categoryId)!.fields;
      specs = Object.fromEntries(labels.map((label, index) => [fields[index].key, plan.product.specs[label]]));
    }
    const category = productCategories(next).find(row => row.id === categoryId);
    output = add({
      name: product.name, baseUnit: category?.unit ?? 'pcs', status: 'active', reorderLevel: 0,
      profile: { kind: 'fan', subtype: 'finished_fan', categoryId, location: category?.location ?? ITEM_KINDS.fan.location, tracking: 'lot', specs },
    });
  }

  // A new item used in two recipes is created once.
  const items = new Map<string, CatalogItem>();
  for (const part of plan.parts) {
    const type = partType(part.type);
    if (!type) throw new Error(part.name + ': choose an item type.');
    const twin = !part.itemId && !isSubAssembly(part) ? created.find(item => itemKind(item) === type.kind && same(item.name, part.name) &&
      item.profile?.subtype === type.subtype && item.baseUnit === part.unit) : undefined;
    const config = ITEM_KINDS[type.kind];
    items.set(part.key, part.itemId ? saved(part.itemId, part.name) : twin ?? add({
      name: part.name, baseUnit: part.unit, status: 'active', reorderLevel: 0,
      profile: { kind: type.kind, subtype: type.subtype, location: config.location, tracking: config.tracking, specs: part.specs },
    }));
  }

  const recipes: BomRevision[] = [];
  const recipe = (parent: CatalogItem, level: BomRevision['level'], parts: PlanPart[]) => {
    if (!parts.length) return;
    if (!canBuildItem(parent, level)) throw new Error(parent.name + ' is set as bought, so it cannot have a recipe. Set its supply method to Make or remove its parts.');
    const revisions = next.boms.filter(bom => bom.parentItemId === parent.id && bom.level === level);
    if (revisions.some(bom => bom.status === 'draft')) throw new Error(parent.name + ' already has a draft recipe. Finish or activate it first.');
    const draft: BomRevision = {
      id: newId(), code: revisions[0]?.code ?? 'BOM-' + parent.sku, parentItemId: parent.id, level,
      revision: 'R' + (Math.max(0, ...revisions.map(bom => Number(bom.revision.replace(/^R/i, '')) || 0)) + 1),
      status: 'draft', effectiveDate: date, notes: 'Drafted by the AI assistant. Check the quantities before activating.', lines: [],
    };
    for (const part of parts) {
      const item = items.get(part.key)!;
      const line: BomLine = { id: newId(), componentItemId: item.id, qtyPerParent: part.quantity, unit: item.baseUnit,
        consumptionMode: itemKind(item) === 'wire' ? 'measured_weight' : 'auto_backflush', allowancePct: 0 };
      const issue = bomLineIssue(draft, line, next.items);
      if (issue) throw new Error(item.name + ' in the recipe of ' + parent.name + ': ' + issue);
      draft.lines.push(line);
    }
    recipes.push(draft);
    next = { ...next, boms: [draft, ...next.boms] };
  };
  for (const part of plan.parts.filter(isSubAssembly)) recipe(items.get(part.key)!, 1, plan.parts.filter(row => row.usedIn === part.key));
  recipe(output, 2, plan.parts.filter(part => part.usedIn === 'product'));
  return { data: next, product: output, created, recipes };
}
