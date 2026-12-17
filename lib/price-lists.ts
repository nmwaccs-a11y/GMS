import type { ErpSeedData } from './erp-seed';
import type { UserRole } from './erp-types';

/**
 * Customer price lists: sections of products (Urdu heading, voltage line, rows of description, model,
 * size and price), the company's contact details and the terms printed on the back page.
 */

export interface PriceListRow {
  id: string;
  /** The ERP item the row was picked from, if any. The printed text is the row's own. */
  itemId?: string;
  description: string;
  model: string;
  size: string;
  /** Whole rupees. Null while the price is not decided yet. */
  price: number | null;
}

export interface PriceListSection {
  id: string;
  title: string;
  subtitle: string;
  rows: PriceListRow[];
}

export interface PriceListCompany {
  name: string;
  address: string;
  contact: string;
  /** Website, email and social links, one per line. */
  links: string;
}

export interface PriceList {
  id: string;
  number: string;
  name: string;
  heading: string;
  dateLabel: string;
  effectiveDate: string;
  company: PriceListCompany;
  terms: string[];
  sections: PriceListSection[];
  createdAt: string;
  updatedAt: string;
  updatedBy: UserRole;
}

export type PriceListInput = Omit<PriceList, 'id' | 'number' | 'createdAt' | 'updatedAt' | 'updatedBy'>;

export const PRICE_LIST_LIMITS = { sections: 30, rows: 240, terms: 16, term: 180, title: 60, subtitle: 40, description: 48, model: 20, size: 24, price: 9_999_999 };

export const canEditPriceLists = (role: UserRole) => role === 'owner_admin' || role === 'accounts_officer';

export const DEFAULT_PRICE_LIST_COMPANY: PriceListCompany = {
  name: 'G.M.S INDUSTRIES',
  address: 'G.T Road, Near Punjab University, Gujranwala',
  contact: '0300-7439216, 055-3413116',
  links: '',
};

export const DEFAULT_PRICE_LIST_TERMS = [
  'کمپنی اپنے تمام پنکھوں کی موٹر میں خالص تانبے کی وائنڈنگ کی گارنٹی دیتی ہے۔',
  'غلط کنکشن یا وولٹیج کی خرابی سے انورٹر پنکھے کا PCB خراب ہونے پر وارنٹی ختم ہو جائے گی۔',
  'وارنٹی کی مدت ختم ہونے کے بعد کوئی پنکھا واپس یا تبدیل نہیں کیا جائے گا۔',
  'ایگزاسٹ فین پر صرف موٹر کی وارنٹی ہے۔',
  'مرمت کے لیے صرف موٹر بھیجیں، مکمل پنکھا بھیجنے کی ضرورت نہیں۔',
  'غلط استعمال، پانی یا ٹوٹ پھوٹ سے ہونے والے نقصان پر وارنٹی لاگو نہیں ہوگی۔',
  'پنکھا لگاتے وقت کمپنی کا دیا ہوا راڈ ہی استعمال کریں۔',
  'اسمارٹ / وائی فائی ریموٹ کی سہولت 1000 روپے فی پنکھا اضافی قیمت پر دستیاب ہے۔',
  'پنکھے کی قیمت میں ڈمر شامل نہیں ہے۔',
  'اشتہار بازی کی بنیاد پر کسی ڈیلر کو اضافی رعایت نہیں دی جائے گی۔',
  'مساجد اور مذہبی اداروں کو کمپنی کی تحریری اجازت کے بغیر رعایت نہ دی جائے۔',
  'یہ قیمتیں فوری طور پر نافذ العمل ہیں اور سابقہ تمام پرائس لسٹیں منسوخ تصور ہوں گی۔',
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-04-01" -> "Apr-2026", as printed under the list heading. */
export function priceListDateLabel(date: string) {
  const [year, month] = date.split('-').map(Number);
  return year && month >= 1 && month <= 12 ? MONTHS[month - 1] + '-' + year : '';
}

const size56 = '56" (1400 MM)';
const row = (description: string, model: string, size: string): Omit<PriceListRow, 'id'> => ({ description, model, size, price: null });

/** The products in the GMS catalogue, grouped the way a dealer price list is read. Prices start empty. */
const GMS_TEMPLATE: { title: string; subtitle: string; rows: Omit<PriceListRow, 'id'>[] }[] = [
  { title: 'جی ایم ایس سیلنگ فین', subtitle: 'AC 220v', rows: [
    row('جی ایم ماڈل', 'GM 1010', size56), row('جی ایم ماڈل', 'GM 1012', size56), row('جی ایم ماڈل', 'GM 1014', size56),
    row('جی ایم ماڈل', 'GM 1016', '36" (900 MM)'),
    row('سی ایم ماڈل', 'CM 1013', size56), row('سی ایم ماڈل', 'CM 1015', size56),
    row('ایس پی ماڈل', 'SP 1012', size56), row('ایس پی ماڈل', 'SP 1013', size56), row('ایس پی ماڈل', 'SP 1014', size56),
    row('ایس ایم ماڈل', 'SM 1018', size56), row('اے ڈی ماڈل', 'AD 1018', size56),
    row('سمائل ماڈل', 'SMILE 1016', size56), row('سمائل ماڈل', 'SMILE 1017', size56),
    row('ہورائزن ماڈل', 'HORIZONE 1018', size56), row('آئیکون ماڈل', 'ICON 1019', size56), row('میگنم ماڈل', 'MAGNUM 1019', size56),
    row('پرنس گولڈن ماڈل', 'PRINCE-G 1019', size56), row('پرنس سلور ماڈل', 'PRINCE-S 1020', size56),
    row('سپریم ماڈل', 'SUPREME 1020', size56), row('ڈیلکس ماڈل', 'DELUXE 1021', size56), row('ٹیولپ ماڈل', 'TULIP 1022', size56),
  ] },
  { title: 'جی ایم ایس پیڈسٹل فین', subtitle: 'AC 220v', rows: [row('ہیوی ڈیوٹی موٹر', 'PEDESTAL', '24" (600 MM)')] },
  { title: 'جی ایم ایس بریکٹ فین', subtitle: 'AC 220v', rows: [row('میگا بریکٹ فین', 'MEGA', '24" (600 MM)')] },
  { title: 'جی ایم ایس ایگزاسٹ فین - پلاسٹک باڈی', subtitle: 'AC 220v', rows: [
    row('پلاسٹک باڈی', '', '8" (200 MM)'), row('پلاسٹک باڈی', '', '10" (250 MM)'), row('پلاسٹک باڈی', '', '12" (300 MM)'),
  ] },
  { title: 'جی ایم ایس ایگزاسٹ فین - میٹل باڈی', subtitle: 'AC 220v', rows: [
    row('میٹل باڈی', '', '10" (250 MM)'), row('میٹل باڈی', '', '12" (300 MM)'), row('میٹل باڈی', '', '14" (350 MM)'),
    row('میٹل باڈی', '', '16" (400 MM)'), row('میٹل باڈی', '', '18" (450 MM)'), row('میٹل باڈی', '', '24" (600 MM)'),
  ] },
  { title: 'جی ایم ایس واشنگ مشین', subtitle: 'AC 220v', rows: [row('واشنگ مشین', 'GM-1600', ''), row('ڈرائر مشین', 'GM-1610', '')] },
  { title: 'جی ایم ایس برقی مدھانی', subtitle: 'AC 220v', rows: [row('برقی مدھانی', '', '')] },
];

const newId = (prefix: string) => prefix + '-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2));

/** A new list filled from the GMS catalogue, effective from `today`. */
export function priceListTemplate(today: string): PriceListInput {
  const dateLabel = priceListDateLabel(today);
  return {
    name: 'Retail price list ' + dateLabel, heading: 'RETAIL PRICE LIST', dateLabel, effectiveDate: today,
    company: { ...DEFAULT_PRICE_LIST_COMPANY }, terms: [...DEFAULT_PRICE_LIST_TERMS],
    sections: GMS_TEMPLATE.map(section => ({ id: newId('pls'), title: section.title, subtitle: section.subtitle,
      rows: section.rows.map(entry => ({ ...entry, id: newId('plr') })) })),
  };
}

/** A copy of a list to edit for a new price change: same products and prices, new date and fresh ids. */
export function copyPriceListInput(list: PriceList, today: string): PriceListInput {
  const dateLabel = priceListDateLabel(today);
  return {
    name: list.name + ' (copy)', heading: list.heading, dateLabel, effectiveDate: today, company: { ...list.company }, terms: [...list.terms],
    sections: list.sections.map(section => ({ ...section, id: newId('pls'), rows: section.rows.map(entry => ({ ...entry, id: newId('plr') })) })),
  };
}

const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();

function within(label: string, value: string, max: number) {
  if (value.length > max) throw new Error(label + ' can be at most ' + max + ' characters.');
  return value;
}

/** Trims and checks a list before it is saved. Throws a message that names the field to fix. */
export function normalizePriceList(input: PriceListInput): PriceListInput {
  const name = within('The list name', clean(input.name), 80);
  if (!name) throw new Error('Give the price list a name.');
  const dateLabel = within('The date shown on the list', clean(input.dateLabel), 20);
  if (!dateLabel) throw new Error('Enter the date to print on the list, for example ' + (priceListDateLabel(input.effectiveDate) || 'Apr-2026') + '.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveDate ?? '')) throw new Error('Choose the date the prices start.');
  const L = PRICE_LIST_LIMITS;
  const terms = (input.terms ?? []).map(clean).filter(Boolean);
  if (terms.length > L.terms) throw new Error('A price list can print at most ' + L.terms + ' terms.');
  terms.forEach((term, index) => within('Term ' + (index + 1), term, L.term));

  const sections = (input.sections ?? []).map((section, s) => {
    const where = 'Section ' + (s + 1);
    const rows = (section.rows ?? []).map((entry, r) => {
      const at = where + ', row ' + (r + 1);
      const description = within(at + ': the description', clean(entry.description), L.description);
      const model = within(at + ': the model number', clean(entry.model), L.model);
      const size = within(at + ': the size', clean(entry.size), L.size);
      const price = entry.price === null || entry.price === undefined || (entry.price as unknown) === '' ? null : Number(entry.price);
      if (price !== null && (!Number.isInteger(price) || price < 0 || price > L.price))
        throw new Error(at + ': the price must be whole rupees between 0 and ' + L.price.toLocaleString('en-US') + '.');
      return { id: entry.id || newId('plr'), ...(entry.itemId ? { itemId: entry.itemId } : {}), description, model, size, price };
    }).filter(entry => entry.description || entry.model || entry.size || entry.price !== null);
    rows.forEach((entry, r) => {
      if (!entry.description && !entry.model) throw new Error(where + ', row ' + (r + 1) + ': enter a description or a model number.');
    });
    const title = within(where + ': the heading', clean(section.title), L.title);
    const subtitle = within(where + ': the line under the heading', clean(section.subtitle), L.subtitle);
    if (rows.length && !title) throw new Error(where + ': enter a heading, for example جی ایم ایس سیلنگ فین.');
    return { id: section.id || newId('pls'), title, subtitle, rows };
  }).filter(section => section.rows.length || section.title);

  if (sections.length > L.sections) throw new Error('A price list can have at most ' + L.sections + ' sections.');
  const rowCount = sections.reduce((sum, section) => sum + section.rows.length, 0);
  if (!rowCount) throw new Error('Add at least one product row.');
  if (rowCount > L.rows) throw new Error('A price list can have at most ' + L.rows + ' product rows.');

  const company = {
    name: within('The company name', clean(input.company?.name), 80),
    address: within('The address', clean(input.company?.address), 120),
    contact: within('The contact numbers', clean(input.company?.contact), 120),
    links: within('The website and links', String(input.company?.links ?? '').split('\n').map(clean).filter(Boolean).slice(0, 4).join('\n'), 240),
  };
  if (!company.name) throw new Error('Enter the company name to print on the list.');
  return { name, heading: within('The heading', clean(input.heading), 40) || 'RETAIL PRICE LIST', dateLabel, effectiveDate: input.effectiveDate, company, terms, sections };
}

function nextNumber(lists: PriceList[]) {
  const highest = lists.reduce((max, list) => Math.max(max, Number(/^PL-(\d+)$/.exec(list.number)?.[1] ?? 0)), 0);
  return 'PL-' + String(highest + 1).padStart(4, '0');
}

/** Returns the price lists with `input` saved under `id` (added when new). */
export function savePriceListRecord(data: ErpSeedData, input: PriceListInput, id: string, role: UserRole, now: string): PriceList[] {
  if (!canEditPriceLists(role)) throw new Error('Only the owner or an accounts officer can change price lists.');
  const lists = data.priceLists ?? [];
  const existing = lists.find(list => list.id === id);
  const clean = normalizePriceList(input);
  if (lists.some(list => list.id !== id && list.name.toLowerCase() === clean.name.toLowerCase()))
    throw new Error('Another price list is already called ' + clean.name + '. Use a different name.');
  const saved: PriceList = { ...clean, id, number: existing?.number ?? nextNumber(lists), createdAt: existing?.createdAt ?? now, updatedAt: now, updatedBy: role };
  return existing ? lists.map(list => list.id === id ? saved : list) : [saved, ...lists];
}

export function deletePriceListRecord(data: ErpSeedData, id: string, role: UserRole): PriceList[] {
  if (!canEditPriceLists(role)) throw new Error('Only the owner or an accounts officer can delete price lists.');
  const lists = data.priceLists ?? [];
  if (!lists.some(list => list.id === id)) throw new Error('This price list no longer exists.');
  return lists.filter(list => list.id !== id);
}

export const priceListRows = (list: Pick<PriceList, 'sections'>) => list.sections.reduce((sum, section) => sum + section.rows.length, 0);
export const priceListMissingPrices = (list: Pick<PriceList, 'sections'>) =>
  list.sections.reduce((sum, section) => sum + section.rows.filter(entry => entry.price === null).length, 0);

/* ---------- Page layout ---------- */

/** Sizes in millimetres on an A4 landscape page; the printed sheet uses the same numbers. */
export const PRICE_LIST_GEOMETRY = { pageWidth: 297, pageHeight: 210, margin: 7, gap: 4, columns: 4, header: 15, tableHead: 6.5, row: 6.6, sectionGap: 3.5 };
export const priceListColumnHeight = () => PRICE_LIST_GEOMETRY.pageHeight - 2 * PRICE_LIST_GEOMETRY.margin;

export interface PlacedSection { section: number; from: number; to: number; continued: boolean }
export type PriceListColumn = PlacedSection[];
export interface PriceListPage { kind: 'products' | 'back'; columns: PriceListColumn[] }

/**
 * Flows the sections into page columns, right to left as Urdu is read: the front page holds four
 * columns, extra pages four more each, and the back page one column beside the terms and company panel.
 * A section moves to the next column rather than leave its heading with fewer than two rows; a section
 * longer than a whole column continues in the next one under its repeated heading.
 */
export function layoutPriceList(list: Pick<PriceList, 'sections'>): PriceListPage[] {
  const g = PRICE_LIST_GEOMETRY;
  const height = priceListColumnHeight();
  const block = (rows: number) => g.header + g.tableHead + rows * g.row;
  const columns: PriceListColumn[] = [[]];
  let used = 0;
  list.sections.forEach((section, index) => {
    const total = section.rows.length;
    let from = 0;
    while (from < total) {
      const gap = columns[columns.length - 1].length ? g.sectionGap : 0;
      const room = Math.floor((height - used - gap - g.header - g.tableHead) / g.row);
      const needed = Math.min(2, total - from);
      if (room < needed) { columns.push([]); used = 0; continue; }
      const take = Math.min(room, total - from);
      columns[columns.length - 1].push({ section: index, from, to: from + take, continued: from > 0 });
      used += gap + block(take);
      from += take;
    }
  });
  const filled = columns.filter(column => column.length);
  // One column left over after full product pages fits beside the terms on the back page.
  const onBack = filled.length > g.columns && filled.length % g.columns === 1;
  const product = onBack ? filled.slice(0, -1) : filled;
  const pages: PriceListPage[] = [];
  for (let start = 0; start === 0 || start < product.length; start += g.columns) {
    const slice = product.slice(start, start + g.columns);
    while (slice.length < g.columns) slice.push([]);
    pages.push({ kind: 'products', columns: slice });
  }
  pages.push({ kind: 'back', columns: [onBack ? filled[filled.length - 1] : []] });
  return pages;
}
