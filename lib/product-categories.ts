import type { CatalogItem, CategoryField, FanFamily, ProductCategory } from './erp-types';

/**
 * Product categories: the kinds of finished product the factory makes. Each category sets the
 * finished item's form fields, its item code prefix, default unit and store, and whether its
 * recipes need a motor. The owner manages them; until then the built-in fan categories apply.
 */

const FAN_FIELDS: CategoryField[] = [
  { key: 'model', label: 'Model name or code', type: 'text', required: true },
  { key: 'size', label: 'Sweep / size', type: 'text', required: true },
  { key: 'finish', label: 'Colour / finish', type: 'text', required: true },
  { key: 'power', label: 'Power configuration', type: 'choice', required: true, choices: ['AC', 'DC', 'AC/DC'] },
  { key: 'technology', label: 'Motor technology', type: 'choice', required: true, choices: ['AC induction', 'BLDC', 'Brushed DC', 'Other'] },
  { key: 'mount', label: 'Mounting style', type: 'text', required: false },
  { key: 'features', label: 'Controls / features', type: 'text', required: false },
];

const FAN_CATEGORY_NAMES: Record<FanFamily, string> = {
  ceiling: 'Ceiling fan', bracket: 'Bracket / wall fan', pedestal: 'Pedestal / stand fan', table: 'Table / convertible fan',
  exhaust: 'Exhaust / ventilation fan', box_louver: 'Box / louver fan', false_ceiling: 'False ceiling fan', circomatic: 'Circomatic / fixed fan',
};

export const DEFAULT_PRODUCT_CATEGORIES: ProductCategory[] = (Object.keys(FAN_CATEGORY_NAMES) as FanFamily[]).map(family => ({
  id: 'cat-fan-' + family, name: FAN_CATEGORY_NAMES[family], prefix: 'FAN', unit: 'pcs', location: 'Finished goods',
  needsMotor: true, status: 'active', fields: FAN_FIELDS, fanFamily: family,
}));

/** Prefixes used by the other item types, which a product category cannot take. */
export const RESERVED_PREFIXES = ['MTR', 'CU', 'PRT', 'CON', 'PKG', 'SCR', 'RM', 'FG'];

export function productCategories(data: { productCategories?: ProductCategory[] }) {
  return data.productCategories?.length ? data.productCategories : DEFAULT_PRODUCT_CATEGORIES;
}

/** The category of a finished item: its own category, or for older fans the category of its fan family. */
export function itemCategory(item: CatalogItem, categories: ProductCategory[]) {
  if (item.role !== 'finished_good') return undefined;
  const id = item.profile?.categoryId;
  if (id) return categories.find(category => category.id === id);
  const family = item.profile?.fanFamily;
  return family ? categories.find(category => category.fanFamily === family) : undefined;
}

export const fieldKey = (label: string) => label.trim().toLowerCase().replace(/[^a-z0-9]+(.)?/g, (_, next: string | undefined) => next ? next.toUpperCase() : '')
  .replace(/^[^a-z]+/, '') || 'field';

export type ProductCategoryInput = Omit<ProductCategory, 'id' | 'fanFamily' | 'fields'> & {
  fields: (Omit<CategoryField, 'key'> & { key?: string })[];
};

/** Checks and builds a category. An edit keeps its id, fan family and the keys of fields it already had. */
export function buildProductCategory(categories: ProductCategory[], input: ProductCategoryInput, id: string, existing?: ProductCategory): ProductCategory {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const prefix = input.prefix.trim().toUpperCase();
  const location = input.location.trim();
  if (!name) throw new Error('Enter a category name.');
  if (categories.some(category => category.id !== id && category.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('A product category with this name already exists.');
  }
  if (!/^[A-Z]{2,5}$/.test(prefix)) throw new Error('Use 2 to 5 letters for the item code prefix, for example WM.');
  if (RESERVED_PREFIXES.includes(prefix)) throw new Error('The prefix ' + prefix + ' is used by another item type. Choose another.');
  if (!location) throw new Error('Enter the default store location.');
  if (input.unit !== 'pcs' && input.unit !== 'set') throw new Error('Choose pieces or sets as the unit.');
  if (input.status !== 'active' && input.status !== 'inactive') throw new Error('Choose a status.');
  const used = new Set<string>();
  const fields = input.fields.map(field => {
    const label = field.label.trim().replace(/\s+/g, ' ');
    if (!label) throw new Error('Give every field a label.');
    if (!['text', 'number', 'choice'].includes(field.type)) throw new Error('Choose a type for ' + label + '.');
    const choices = field.type === 'choice'
      ? [...new Set((field.choices ?? []).map(choice => choice.trim()).filter(Boolean))] : undefined;
    if (choices && choices.length < 2) throw new Error('Give ' + label + ' at least two choices.');
    let key = field.key && existing?.fields.some(old => old.key === field.key) ? field.key : fieldKey(label);
    for (let n = 2; used.has(key); n++) key = fieldKey(label) + n;
    used.add(key);
    return { key, label, type: field.type, required: Boolean(field.required), ...(choices ? { choices } : {}) };
  });
  const labels = fields.map(field => field.label.toLowerCase());
  if (new Set(labels).size !== labels.length) throw new Error('Each field needs a different label.');
  return { id, name, prefix, unit: input.unit, location, needsMotor: Boolean(input.needsMotor), status: input.status, fields,
    ...(existing?.fanFamily ? { fanFamily: existing.fanFamily } : {}) };
}

/** Adds or replaces a category in the stored list, saving the built-in list the first time one is changed. */
export function saveProductCategory(data: { productCategories?: ProductCategory[] }, input: ProductCategoryInput, id: string) {
  const categories = productCategories(data);
  const existing = categories.find(category => category.id === id);
  const category = buildProductCategory(categories, input, id, existing);
  return existing ? categories.map(row => row.id === id ? category : row) : [...categories, category];
}

/** Checks one finished item's details against its category's fields. */
export function categoryFieldIssue(category: ProductCategory, specs: Record<string, string>) {
  for (const field of category.fields) {
    const value = specs[field.key]?.trim() ?? '';
    if (field.required && !value) return 'Enter ' + field.label.toLowerCase() + '.';
    if (!value) continue;
    if (field.type === 'number' && !Number.isFinite(Number(value))) return 'Enter a number for ' + field.label.toLowerCase() + '.';
    if (field.type === 'choice' && !field.choices?.includes(value)) return 'Choose a listed option for ' + field.label.toLowerCase() + '.';
  }
}
