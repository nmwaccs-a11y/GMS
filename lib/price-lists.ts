import type { ErpSeedData } from './erp-seed';
import type { UserRole } from './erp-types';

/**
 * Customer price lists: sections of products (heading, voltage line, rows of description, model, size and
 * price), the company's contact details and the terms printed on the back page. Text is written in
 * English; each heading, description and term can also carry its own Urdu, used by the Urdu PDF in place
 * of the automatic conversion.
 */

export type PriceListLanguage = 'en' | 'ur';

export interface PriceListRow {
  id: string;
  /** The ERP item the row was picked from, if any. The printed text is the row's own. */
  itemId?: string;
  description: string;
  /** Urdu written by hand. Empty: the Urdu PDF converts the English description. */
  descriptionUr?: string;
  model: string;
  size: string;
  /** Whole rupees. Null while the price is not decided yet. */
  price: number | null;
}

export interface PriceListSection {
  id: string;
  title: string;
  titleUr?: string;
  subtitle: string;
  rows: PriceListRow[];
}

export interface PriceListTerm {
  id: string;
  text: string;
  textUr?: string;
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
  terms: PriceListTerm[];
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

/** The 12 terms a new price list starts with, in English and in Urdu. Both can be edited on each list. */
export const STANDARD_TERMS: { en: string; ur: string }[] = [
  { en: 'All GMS fan motors carry a guarantee of pure copper winding.', ur: 'کمپنی اپنے تمام پنکھوں کی موٹر میں خالص تانبے کی وائنڈنگ کی گارنٹی دیتی ہے۔' },
  { en: 'The PCB warranty of inverter fans is void if it is damaged by a wrong connection or faulty voltage.', ur: 'غلط کنکشن یا وولٹیج کی خرابی سے انورٹر پنکھے کا PCB خراب ہونے پر وارنٹی ختم ہو جائے گی۔' },
  { en: 'No fan will be returned or replaced after the warranty period ends.', ur: 'وارنٹی کی مدت ختم ہونے کے بعد کوئی پنکھا واپس یا تبدیل نہیں کیا جائے گا۔' },
  { en: 'Exhaust fans carry a warranty on the motor only.', ur: 'ایگزاسٹ فین پر صرف موٹر کی وارنٹی ہے۔' },
  { en: 'For repair, send only the motor. There is no need to send the complete fan.', ur: 'مرمت کے لیے صرف موٹر بھیجیں، مکمل پنکھا بھیجنے کی ضرورت نہیں۔' },
  { en: 'The warranty does not cover damage from misuse, water or breakage.', ur: 'غلط استعمال، پانی یا ٹوٹ پھوٹ سے ہونے والے نقصان پر وارنٹی لاگو نہیں ہوگی۔' },
  { en: 'Install the fan only with the rod supplied by the company.', ur: 'پنکھا لگاتے وقت کمپنی کا دیا ہوا راڈ ہی استعمال کریں۔' },
  { en: 'A smart / Wi-Fi remote is available for Rs 1,000 extra per fan.', ur: 'اسمارٹ / وائی فائی ریموٹ کی سہولت 1,000 روپے فی پنکھا اضافی قیمت پر دستیاب ہے۔' },
  { en: 'Fan prices do not include a dimmer.', ur: 'پنکھے کی قیمت میں ڈمر شامل نہیں ہے۔' },
  { en: 'No extra discount will be given to any dealer for advertising.', ur: 'اشتہار بازی کی بنیاد پر کسی ڈیلر کو اضافی رعایت نہیں دی جائے گی۔' },
  { en: "No discount may be given to mosques or religious institutions without the company's written permission.", ur: 'مساجد اور مذہبی اداروں کو کمپنی کی تحریری اجازت کے بغیر رعایت نہ دی جائے۔' },
  { en: 'These prices take effect immediately and cancel all previous price lists.', ur: 'یہ قیمتیں فوری طور پر نافذ العمل ہیں اور سابقہ تمام پرائس لسٹیں منسوخ تصور ہوں گی۔' },
];

export const defaultPriceListTerms = (): PriceListTerm[] => STANDARD_TERMS.map(term => ({ id: newId('plt'), text: term.en, textUr: term.ur }));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-04-01" -> "Apr-2026", as printed under the list heading. */
export function priceListDateLabel(date: string) {
  const [year, month] = date.split('-').map(Number);
  return year && month >= 1 && month <= 12 ? MONTHS[month - 1] + '-' + year : '';
}

const size56 = '56" (1400 MM)';
/** Urdu for the catalogue's headings and descriptions, so a new list starts with its Urdu filled in. */
const TEMPLATE_URDU: Record<string, string> = {
  'GMS Ceiling Fan': 'جی ایم ایس سیلنگ فین',
  'GMS Pedestal Fan': 'جی ایم ایس پیڈسٹل فین',
  'GMS Bracket Fan': 'جی ایم ایس بریکٹ فین',
  'GMS Exhaust Fan - Plastic Body': 'جی ایم ایس ایگزاسٹ فین - پلاسٹک باڈی',
  'GMS Exhaust Fan - Metal Body': 'جی ایم ایس ایگزاسٹ فین - میٹل باڈی',
  'GMS Washing Machine': 'جی ایم ایس واشنگ مشین',
  'GMS Electric Madhani': 'جی ایم ایس برقی مدھانی',
  'GM Model': 'جی ایم ماڈل',
  'CM Model': 'سی ایم ماڈل',
  'SP Model': 'ایس پی ماڈل',
  'SM Model': 'ایس ایم ماڈل',
  'AD Model': 'اے ڈی ماڈل',
  'Smile Model': 'سمائل ماڈل',
  'Horizone Model': 'ہورائزن ماڈل',
  'Icon Model': 'آئیکون ماڈل',
  'Magnum Model': 'میگنم ماڈل',
  'Prince Golden Model': 'پرنس گولڈن ماڈل',
  'Prince Silver Model': 'پرنس سلور ماڈل',
  'Supreme Model': 'سپریم ماڈل',
  'Deluxe Model': 'ڈیلکس ماڈل',
  'Tulip Model': 'ٹیولپ ماڈل',
  'Heavy Duty Motor': 'ہیوی ڈیوٹی موٹر',
  'Mega Bracket Fan': 'میگا بریکٹ فین',
  'Plastic Body': 'پلاسٹک باڈی',
  'Metal Body': 'میٹل باڈی',
  'Washing Machine': 'واشنگ مشین',
  'Dryer Machine': 'ڈرائر مشین',
  'Electric Madhani': 'برقی مدھانی',
};
const row = (description: string, model: string, size: string): Omit<PriceListRow, 'id'> =>
  ({ description, descriptionUr: TEMPLATE_URDU[description], model, size, price: null });

/** The products in the GMS catalogue, grouped the way a dealer price list is read. Prices start empty. */
const GMS_TEMPLATE: { title: string; subtitle: string; rows: Omit<PriceListRow, 'id'>[] }[] = [
  { title: 'GMS Ceiling Fan', subtitle: 'AC 220v', rows: [
    row('GM Model', 'GM 1010', size56), row('GM Model', 'GM 1012', size56), row('GM Model', 'GM 1014', size56),
    row('GM Model', 'GM 1016', '36" (900 MM)'),
    row('CM Model', 'CM 1013', size56), row('CM Model', 'CM 1015', size56),
    row('SP Model', 'SP 1012', size56), row('SP Model', 'SP 1013', size56), row('SP Model', 'SP 1014', size56),
    row('SM Model', 'SM 1018', size56), row('AD Model', 'AD 1018', size56),
    row('Smile Model', 'SMILE 1016', size56), row('Smile Model', 'SMILE 1017', size56),
    row('Horizone Model', 'HORIZONE 1018', size56), row('Icon Model', 'ICON 1019', size56), row('Magnum Model', 'MAGNUM 1019', size56),
    row('Prince Golden Model', 'PRINCE-G 1019', size56), row('Prince Silver Model', 'PRINCE-S 1020', size56),
    row('Supreme Model', 'SUPREME 1020', size56), row('Deluxe Model', 'DELUXE 1021', size56), row('Tulip Model', 'TULIP 1022', size56),
  ] },
  { title: 'GMS Pedestal Fan', subtitle: 'AC 220v', rows: [row('Heavy Duty Motor', 'PEDESTAL', '24" (600 MM)')] },
  { title: 'GMS Bracket Fan', subtitle: 'AC 220v', rows: [row('Mega Bracket Fan', 'MEGA', '24" (600 MM)')] },
  { title: 'GMS Exhaust Fan - Plastic Body', subtitle: 'AC 220v', rows: [
    row('Plastic Body', '', '8" (200 MM)'), row('Plastic Body', '', '10" (250 MM)'), row('Plastic Body', '', '12" (300 MM)'),
  ] },
  { title: 'GMS Exhaust Fan - Metal Body', subtitle: 'AC 220v', rows: [
    row('Metal Body', '', '10" (250 MM)'), row('Metal Body', '', '12" (300 MM)'), row('Metal Body', '', '14" (350 MM)'),
    row('Metal Body', '', '16" (400 MM)'), row('Metal Body', '', '18" (450 MM)'), row('Metal Body', '', '24" (600 MM)'),
  ] },
  { title: 'GMS Washing Machine', subtitle: 'AC 220v', rows: [row('Washing Machine', 'GM-1600', ''), row('Dryer Machine', 'GM-1610', '')] },
  { title: 'GMS Electric Madhani', subtitle: 'AC 220v', rows: [row('Electric Madhani', '', '')] },
];

const newId = (prefix: string) => prefix + '-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2));

/** A new list filled from the GMS catalogue, effective from `today`. */
export function priceListTemplate(today: string): PriceListInput {
  const dateLabel = priceListDateLabel(today);
  return {
    name: 'Retail price list ' + dateLabel, heading: 'RETAIL PRICE LIST', dateLabel, effectiveDate: today,
    company: { ...DEFAULT_PRICE_LIST_COMPANY }, terms: defaultPriceListTerms(),
    sections: GMS_TEMPLATE.map(section => ({ id: newId('pls'), title: section.title, titleUr: TEMPLATE_URDU[section.title], subtitle: section.subtitle,
      rows: section.rows.map(entry => ({ ...entry, id: newId('plr') })) })),
  };
}

/** A copy of a list to edit for a new price change: same products and prices, new date and fresh ids. */
export function copyPriceListInput(list: PriceList, today: string): PriceListInput {
  const dateLabel = priceListDateLabel(today);
  return {
    name: list.name + ' (copy)', heading: list.heading, dateLabel, effectiveDate: today, company: { ...list.company }, terms: list.terms.map(term => ({ ...term, id: newId('plt') })),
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
  const terms = (input.terms ?? []).map((term, index) => {
    const text = within('Term ' + (index + 1), clean(term.text), L.term);
    const textUr = within('Term ' + (index + 1) + ' in Urdu', clean(term.textUr), L.term);
    return { id: term.id || newId('plt'), text, ...(textUr ? { textUr } : {}) };
  }).filter(term => term.text || term.textUr);
  if (terms.length > L.terms) throw new Error('A price list can print at most ' + L.terms + ' terms.');

  const sections = (input.sections ?? []).map((section, s) => {
    const where = 'Section ' + (s + 1);
    const rows = (section.rows ?? []).map((entry, r) => {
      const at = where + ', row ' + (r + 1);
      const description = within(at + ': the description', clean(entry.description), L.description);
      const descriptionUr = within(at + ': the Urdu description', clean(entry.descriptionUr), L.description);
      const model = within(at + ': the model number', clean(entry.model), L.model);
      const size = within(at + ': the size', clean(entry.size), L.size);
      const price = entry.price === null || entry.price === undefined || (entry.price as unknown) === '' ? null : Number(entry.price);
      if (price !== null && (!Number.isInteger(price) || price < 0 || price > L.price))
        throw new Error(at + ': the price must be whole rupees between 0 and ' + L.price.toLocaleString('en-US') + '.');
      return { id: entry.id || newId('plr'), ...(entry.itemId ? { itemId: entry.itemId } : {}), description,
        ...(descriptionUr ? { descriptionUr } : {}), model, size, price };
    }).filter(entry => entry.description || entry.descriptionUr || entry.model || entry.size || entry.price !== null);
    rows.forEach((entry, r) => {
      if (!entry.description && !entry.descriptionUr && !entry.model) throw new Error(where + ', row ' + (r + 1) + ': enter a description or a model number.');
    });
    const title = within(where + ': the heading', clean(section.title), L.title);
    const titleUr = within(where + ': the Urdu heading', clean(section.titleUr), L.title);
    const subtitle = within(where + ': the line under the heading', clean(section.subtitle), L.subtitle);
    if (rows.length && !title && !titleUr) throw new Error(where + ': enter a heading, for example GMS Ceiling Fan.');
    return { id: section.id || newId('pls'), title, ...(titleUr ? { titleUr } : {}), subtitle, rows };
  }).filter(section => section.rows.length || section.title || section.titleUr);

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
export const PRICE_LIST_GEOMETRY = { pageWidth: 297, pageHeight: 210, margin: 7, gap: 4, columns: 4, banner: 17, bannerGap: 3, header: 15, tableHead: 6.5, row: 6.6, sectionGap: 3.5, frame: 0.8 };
/** Product pages carry the logo banner above the columns. */
export const priceListColumnHeight = () => {
  const g = PRICE_LIST_GEOMETRY;
  return g.pageHeight - 2 * g.margin - g.banner - g.bannerGap;
};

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
  const block = (rows: number) => g.frame + g.header + g.tableHead + rows * g.row;
  const columns: PriceListColumn[] = [[]];
  let used = 0;
  list.sections.forEach((section, index) => {
    const total = section.rows.length;
    let from = 0;
    while (from < total) {
      const gap = columns[columns.length - 1].length ? g.sectionGap : 0;
      const room = Math.floor((height - used - gap - g.frame - g.header - g.tableHead) / g.row);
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
