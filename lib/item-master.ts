import type { BaseUnit, CatalogItem, FanFamily, ItemKind, ItemProfile, ItemRole, ItemStatus, ProductCategory } from './erp-types';
import { DEFAULT_PRODUCT_CATEGORIES, categoryFieldIssue, itemCategory } from './product-categories';

export const FAN_FAMILIES: Record<FanFamily, string> = {
  ceiling: 'Ceiling', bracket: 'Bracket / wall', pedestal: 'Pedestal / stand', table: 'Table / convertible',
  exhaust: 'Exhaust / ventilation', box_louver: 'Box / louver', false_ceiling: 'False ceiling', circomatic: 'Circomatic / fixed',
};

export const UNIT_LABELS: Record<BaseUnit, string> = {
  kg: 'Kilograms', pcs: 'Pieces', unit: 'Units (legacy)', set: 'Sets', m: 'Metres', L: 'Litres',
};

export function quantityDecimals(unit: BaseUnit) {
  return unit === 'kg' || unit === 'm' || unit === 'L' ? 3 : 0;
}

export function quantityStep(unit: BaseUnit) {
  return 10 ** -quantityDecimals(unit);
}

export function roundQuantity(value: number, unit: BaseUnit) {
  const scale = 10 ** quantityDecimals(unit);
  return Math.round(value * scale) / scale;
}

export function validQuantity(value: number, unit: BaseUnit) {
  return Number.isFinite(value) && value >= 0 &&
    Number.isSafeInteger(Math.round(value / quantityStep(unit))) && Math.abs(roundQuantity(value, unit) - value) < 1e-9;
}

export function availableStock(item: CatalogItem) {
  return roundQuantity(item.onHand - (item.heldQty ?? 0), item.baseUnit);
}

export function isPurchasable(item: CatalogItem) {
  return item.role === 'raw_material' || (item.role === 'subassembly' && item.profile?.specs.supply === 'Buy');
}

export function stockAsset(item: CatalogItem) {
  if (item.role === 'subassembly') return { accountCode: '1220', accountName: 'WIP & Wound Motor Subassemblies' };
  if (item.role === 'finished_good') return { accountCode: '1230', accountName: 'Finished Goods Inventory (Fans)' };
  if (item.role === 'recoverable_scrap') return { accountCode: '1240', accountName: 'Recoverable Scrap Inventory' };
  return { accountCode: '1210', accountName: 'Raw Material Inventory' };
}

type SpecField = { key: string; label: string; required?: boolean; choices?: string[] };
type Subtype = { label: string; units: BaseUnit[]; fields?: SpecField[] };
const field = (key: string, label: string, required = false, choices?: string[]): SpecField => ({ key, label, required, choices });
const piece = (label: string, ...fields: SpecField[]): Subtype => ({ label, units: ['pcs'], fields });
const grade = field('grade', 'Grade / specification', true);

export const ITEM_KINDS: Record<ItemKind, {
  label: string; prefix: string; role: ItemRole; location: string; tracking: ItemProfile['tracking']; subtypes: Record<string, Subtype>;
}> = {
  fan: { label: 'Finished products', prefix: 'FAN', role: 'finished_good', location: 'Finished goods', tracking: 'lot', subtypes: {
    // The fields come from the product category; the stored key stays finished_fan for older records.
    finished_fan: { label: 'Finished product', units: ['pcs', 'set'] },
  }},
  motor: { label: 'Motors & sub-assemblies', prefix: 'MTR', role: 'subassembly', location: 'Motor store', tracking: 'lot', subtypes: {
    wound_stator: piece('Wound stator'), complete_motor: piece('Complete motor'),
    sub_assembly: piece('Other sub-assembly (not wound)'),
  }},
  wire: { label: 'Winding wire', prefix: 'CU', role: 'raw_material', location: 'Raw material store', tracking: 'spool', subtypes: {
    enamelled_wire: { label: 'Enamelled copper wire', units: ['kg'], fields: [
      field('gaugeSystem', 'Gauge system', true, ['SWG', 'AWG', 'Metric']),
      field('gauge', 'Gauge / metric designation', true), field('diameter', 'Nominal diameter (mm)', true),
      field('enamel', 'Enamel grade / insulation specification', true),
    ]},
  }},
  component: { label: 'Components', prefix: 'PRT', role: 'raw_material', location: 'Component store', tracking: 'none', subtypes: {
    bearing: piece('Bearing', field('bearingCode', 'Bearing code', true), field('dimensions', 'Bore × OD × width (mm)'), field('seal', 'Shield / seal')),
    capacitor: piece('Capacitor', field('capacitance', 'Capacitance (µF)', true), field('voltage', 'Rated voltage', true)),
    core: piece('Stator core / lamination stack', field('specification', 'Stack and slot specification', true)),
    rotor: piece('Rotor', grade), shaft: piece('Shaft / downrod', field('dimensions', 'Dimensions / fit', true)),
    blade: piece('Individual blade / impeller', field('size', 'Size / fit', true)),
    guard: piece('Guard / grille', field('size', 'Size / fit', true)),
    housing: piece('Cover / frame / housing', grade),
    mount: piece('Bracket / base / pole / mounting part', grade),
    electrical: piece('Switch / harness / PCB / remote', field('specification', 'Part specification / revision', true)),
    hardware: piece('Fastener / small hardware', field('dimensions', 'Size / specification', true)),
    matched_set: { label: 'Matched part set / hardware kit', units: ['set'], fields: [field('contents', 'Set contents / quantity', true)] },
    other: piece('Other component', grade),
  }},
  consumable: { label: 'Consumables', prefix: 'CON', role: 'raw_material', location: 'Raw material store', tracking: 'none', subtypes: {
    continuous: { label: 'Continuous wire / tape / sleeve / strip', units: ['m'], fields: [grade] },
    precut: piece('Precut insulation / sleeve', grade),
    liquid: { label: 'Varnish / liquid', units: ['L', 'kg'], fields: [grade] },
    bulk: { label: 'Powder / grease / raw sheet', units: ['kg'], fields: [grade] },
  }},
  packaging: { label: 'Packaging', prefix: 'PKG', role: 'raw_material', location: 'Packing store', tracking: 'none', subtypes: {
    carton: piece('Carton / insert', field('dimensions', 'Dimensions / size', true)),
    piece: piece('Label / bag / manual', grade),
    length: { label: 'Tape / strapping', units: ['m'], fields: [grade] },
    kit: { label: 'Packing kit', units: ['set'], fields: [field('contents', 'Kit contents', true)] },
  }},
  scrap: { label: 'Recoverable scrap', prefix: 'SCR', role: 'recoverable_scrap', location: 'Scrap store', tracking: 'lot', subtypes: {
    recyclable: { label: 'Recoverable material', units: ['kg'], fields: [
      field('material', 'Material', true, ['Copper', 'Steel', 'Aluminium', 'Plastic', 'Mixed']),
      grade, field('stage', 'Source stage', false, ['Winding', 'Assembly', 'Both']),
    ]},
  }},
};

export function itemFields(kind: ItemKind, subtype: string, category?: ProductCategory) {
  if (kind === 'fan') return (category?.fields ?? []).map(spec => field(spec.key, spec.label, spec.required, spec.choices));
  if (kind === 'motor' && subtype === 'sub_assembly') return [
    field('model', 'Sub-assembly model or code', true),
    field('supply', 'Supply method', true, ['Make', 'Buy']),
    field('specification', 'Specification / revision'),
  ];
  if (kind === 'motor') return [
    field('model', 'Motor model or code', true),
    field('technology', 'Motor technology', true, ['AC induction', 'BLDC', 'Brushed DC', 'Other']),
    field('supply', 'Supply method', true, ['Make', 'Buy']),
    field('core', 'Core / frame reference'), field('rating', 'Electrical rating'),
  ];
  return ITEM_KINDS[kind].subtypes[subtype]?.fields ?? [];
}

export function itemKind(item: CatalogItem): ItemKind {
  if (item.profile) return item.profile.kind;
  if (item.role === 'finished_good') return 'fan';
  if (item.role === 'subassembly') return 'motor';
  if (item.role === 'recoverable_scrap') return 'scrap';
  if (/packag/i.test(item.category)) return 'packaging';
  if (item.baseUnit === 'kg' && /copper|cu-/i.test(item.name + item.sku)) return 'wire';
  if (/varnish|insulation|sleeving/i.test(item.name)) return 'consumable';
  return 'component';
}

/** Wound motors and stators need winding wire in their recipe; other sub-assemblies do not. */
export function isWoundItem(item: CatalogItem) {
  return item.role === 'subassembly' && item.profile?.subtype !== 'sub_assembly';
}

export function fanFamily(item: CatalogItem): FanFamily | undefined {
  if (item.profile?.fanFamily) return item.profile.fanFamily;
  if (item.role !== 'finished_good') return undefined;
  const legacy = (item.category + ' ' + item.name).toLowerCase();
  if (legacy.includes('false ceiling')) return 'false_ceiling';
  if (/bracket|wall fan/.test(legacy)) return 'bracket';
  if (/pedestal|stand fan/.test(legacy)) return 'pedestal';
  if (/table|desk/.test(legacy)) return 'table';
  if (/exhaust|ventilat/.test(legacy)) return 'exhaust';
  if (/louv[er]+|box fan/.test(legacy)) return 'box_louver';
  if (/circ[ou]matic|fixed fan/.test(legacy)) return 'circomatic';
  return legacy.includes('ceiling') ? 'ceiling' : undefined;
}

export type NewItemInput = {
  name: string; profile: ItemProfile; baseUnit: BaseUnit; status: ItemStatus; reorderLevel: number; specNote?: string;
};

/** The next item code for a type or product category, e.g. FAN-000012 or WM-000003. Codes are never reused or changed. */
export function nextItemSku(items: CatalogItem[], kind: ItemKind, category?: ProductCategory) {
  const prefix = (kind === 'fan' && category ? category.prefix : ITEM_KINDS[kind].prefix) + '-';
  const maxCode = items.reduce((max, item) => {
    const serial = item.sku.startsWith(prefix) ? item.sku.slice(prefix.length) : '';
    return /^\d+$/.test(serial) ? Math.max(max, Number(serial)) : max;
  }, 0);
  return prefix + String(maxCode + 1).padStart(6, '0');
}

export function buildCatalogItem(items: CatalogItem[], input: NewItemInput, id: string,
  categories: ProductCategory[] = DEFAULT_PRODUCT_CATEGORIES): CatalogItem {
  const { kind, subtype, specs } = input.profile;
  const config = ITEM_KINDS[kind];
  const choice = config?.subtypes[subtype];
  if (!choice?.units.includes(input.baseUnit)) throw new Error('Choose a unit permitted for this item type.');
  if (!input.name.trim() || !input.profile.location.trim()) throw new Error('Enter an item name and default stock location.');
  if (!validQuantity(input.reorderLevel, input.baseUnit)) throw new Error('Enter a valid reorder quantity for the selected unit.');
  let category: ProductCategory | undefined;
  if (kind === 'fan') {
    category = itemCategory({ role: 'finished_good', profile: input.profile } as CatalogItem, categories);
    if (!category || category.status !== 'active') throw new Error('Choose an active product category.');
    const issue = categoryFieldIssue(category, specs);
    if (issue) throw new Error(issue);
    input = { ...input, profile: { ...input.profile, categoryId: category.id, fanFamily: category.fanFamily } };
    if (!input.profile.fanFamily) delete input.profile.fanFamily;
  }
  for (const spec of kind === 'fan' ? [] : itemFields(kind, subtype)) {
    const value = specs[spec.key]?.trim();
    if ((spec.required && !value) || (value && spec.choices && !spec.choices.includes(value))) {
      throw new Error('Enter a valid ' + spec.label.toLowerCase() + '.');
    }
  }
  for (const key of kind === 'wire' ? ['diameter'] : subtype === 'capacitor' ? ['capacitance'] : []) {
    if (!Number.isFinite(Number(specs[key])) || Number(specs[key]) <= 0) throw new Error('Enter a positive ' + key + '.');
  }
  const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const signature = (profile: ItemProfile) => JSON.stringify([
    profile.kind, profile.subtype, profile.categoryId ?? profile.fanFamily ?? '',
    Object.entries(profile.specs).filter(([, value]) => value.trim()).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => [key, normalize(value)]),
  ]);
  const hasUniqueSpecification = kind === 'fan' || kind === 'motor' || kind === 'wire' || subtype === 'bearing' || subtype === 'capacitor';
  const signed = (profile: ItemProfile, item?: CatalogItem) => item && kind === 'fan'
    ? signature({ ...profile, categoryId: itemCategory(item, categories)?.id ?? profile.categoryId }) : signature(profile);
  if (items.some(item => itemKind(item) === kind && (normalize(item.name) === normalize(input.name) ||
      (hasUniqueSpecification && item.profile && signed(item.profile, item) === signature(input.profile))))) {
    throw new Error('An item with this name or specification already exists in this category.');
  }
  const pack = input.profile.purchasePack;
  if (pack && (kind === 'wire' || !pack.name.trim() || pack.quantity <= 0 || !validQuantity(pack.quantity, input.baseUnit))) {
    throw new Error('Enter a valid fixed pack quantity. Winding wire uses measured spool weights.');
  }
  const barcode = input.profile.barcode?.trim();
  if (barcode && items.some(item => item.profile?.barcode === barcode)) throw new Error('This barcode is already assigned.');
  if (input.profile.compatibleFanIds?.some(fanId => !items.some(item => item.id === fanId && item.role === 'finished_good'))) {
    throw new Error('Choose compatible products from the item catalog.');
  }
  return {
    ...input, id, sku: nextItemSku(items, input.profile.kind, category), name: input.name.trim(),
    role: config.role, category: category?.name ?? config.label, onHand: 0, weightedAvgCost: 0,
  };
}
