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

export const PRICE_LIST_LIMITS = { sections: 30, rows: 240, terms: 16, term: 280, title: 60, subtitle: 40, description: 48, model: 20, size: 24, price: 9_999_999 };

export const canEditPriceLists = (role: UserRole) => role === 'owner_admin' || role === 'accounts_officer';

export const GMS_WEBSITE = 'https://gmsfans-landingpage.vercel.app/';

export const DEFAULT_PRICE_LIST_COMPANY: PriceListCompany = {
  name: 'G.M.S INDUSTRIES',
  address: 'G.T Road, Near Punjab University, Gujranwala',
  contact: '0300-7439216, 055-3413116',
  links: GMS_WEBSITE,
};

/** The terms printed on the GMS rate list, in English and in the company's own Urdu. Both can be edited on each list. */
export const STANDARD_TERMS: { en: string; ur: string }[] = [
  { en: 'We guarantee that all our fans have 100% copper winding.', ur: 'یہ گارنٹی دی جاتی ہے کہ تمام پنکھے سو فیصد کاپر وائنڈنگ پر مشتمل ہیں۔' },
  { en: 'Ceiling fan rates do not include a dimmer.', ur: 'سیلنگ فین کا ریٹ بغیر ڈیمر کے ہے۔' },
  { en: "No discount will be given to mosques or religious institutions without the company's prior written permission.", ur: 'مساجد اور دینی اداروں کا ڈسکاؤنٹ پیشگی، تحریری اجازت کے بغیر نہیں دیا جائے گا۔' },
  { en: 'The company gives dealers no discount for advertising.', ur: 'تشہیر کے لئے ڈیلر حضرات کو کمپنی کی طرف سے کوئی ڈسکاؤنٹ نہیں دیا جائے گا۔' },
  { en: 'Returned fans are not accepted after the guarantee period. Goods received are repaired and sent back.', ur: 'واپسی کے پنکھے مقررکردہ گارنٹی کی معیاد سے زائد نہیں وصول کئے جائیں گے اور وصول شدہ مال ہی مرمت کر کے واپس بھیجا جائے گا۔' },
  { en: "Faults caused by the customer's carelessness or mishandling will be repaired against a proper bill.", ur: 'پنکھوں میں گاہک کی بے احتیاطی / مس ہینڈلنگ کی وجہ سے پیدا ہو جانے والے نقائص کی مرمت کا باقاعدہ بل چارج کیا جائے گا۔' },
  { en: 'For repair, send only the motor to the factory, never the guard: guards get damaged further in transport, and no claim for a guard will be accepted.', ur: 'براہ مہربانی قابل مرمت پنکھے کی صرف موٹر فیکٹری روانہ کی جائے، گارڈ ہرگز ساتھ نہ بھیجا جائے، کیونکہ ٹرانسپورٹیشن کے دوران گارڈ کی حالت مزید خراب ہو جاتی ہے۔ گارڈ کی واپسی کا کوئی کلیم ہرگز قابل قبول نہ ہو گا۔' },
  { en: "Dealers should supply ceiling fans only with the company's rod or one of equal quality, avoid light, substandard rods and advise customers the same.", ur: 'ڈیلر حضرات سے گزارش ہے کہ سیلنگ فین کے ساتھ صرف کمپنی کا فراہم کردہ یا اس کے مساوی معیار کا سیلنگ راڈ ہی فراہم کریں۔ غیر معیاری اور ہلکے راڈ کے استعمال سے مکمل اجتناب کریں اور گاہک کو بھی یہی ہدایت کی جائے۔' },
  { en: 'Plastic exhaust fans carry a guarantee on the motor only. A complete fan will not be taken back in any case.', ur: 'پلاسٹک ایگزاسٹ کی صرف موٹر کی گارنٹی ہے۔ مکمل پنکھا کسی صورت واپس نہیں لیا جائے گا۔' },
];

export const defaultPriceListTerms = (): PriceListTerm[] => STANDARD_TERMS.map(term => ({ id: newId('plt'), text: term.en, textUr: term.ur }));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-04-01" -> "Apr-2026", as printed under the list heading. */
export function priceListDateLabel(date: string) {
  const [year, month] = date.split('-').map(Number);
  return year && month >= 1 && month <= 12 ? MONTHS[month - 1] + '-' + year : '';
}

const in56 = '56" (1400 MM)';
const inch = (size: number) => size + '" (' + Math.round(size * 25) + ' MM)';
/** Urdu for the rate list's headings and model names, so a new list starts with its Urdu filled in. */
const TEMPLATE_URDU: Record<string, string> = {
  'Ceiling Fans': 'سیلنگ فین',
  'Ceiling Fans AC / DC': 'سیلنگ فین اے سی / ڈی سی',
  'Pedestal Fans': 'پیڈسٹل فین',
  'Bracket Fans (Special Steel)': 'بریکٹ فین (اسپیشل اسٹیل)',
  'Exhaust Fans (Metal Body)': 'ایگزاسٹ فین (میٹل باڈی)',
  'Other Products': 'دیگر مصنوعات',
  'GM Special': 'جی ایم اسپیشل',
  'Deluxe': 'ڈیلکس',
  'AD': 'اے ڈی',
  'Prince': 'پرنس',
  'Crystal': 'کرسٹل',
  'Smile': 'سمائل',
  'Magnum (V.I.P)': 'میگنم (وی آئی پی)',
  'Magnum': 'میگنم',
  'SP 4 Blade': 'ایس پی فور بلیڈ',
  'SP': 'ایس پی',
  'GM': 'جی ایم',
  'SP Golden': 'ایس پی گولڈن',
  'GM Waterproof': 'جی ایم واٹر پروف',
  'Pedestal Fan': 'پیڈسٹل فین',
  'Pedestal Fan Special': 'پیڈسٹل فین اسپیشل',
  'Air Master': 'ایئر ماسٹر',
  'Exhaust (Metal)': 'ایگزاسٹ (میٹل)',
  'Exhaust': 'ایگزاسٹ',
  'Fix Fan': 'فکس فین',
  'Madhani': 'مدھانی',
};
const row = (description: string, size: string, price: number | null = null): Omit<PriceListRow, 'id'> =>
  ({ description, descriptionUr: TEMPLATE_URDU[description], model: '', size, price });

/** The GMS rate list, section by section, with its rates. */
const GMS_TEMPLATE: { title: string; subtitle: string; rows: Omit<PriceListRow, 'id'>[] }[] = [
  { title: 'Ceiling Fans', subtitle: 'AC 220v', rows: [
    row('GM Special', inch(36), 7495), row('Deluxe', in56, 6895), row('AD', in56, 7295), row('Prince', in56, 7495),
    row('Crystal', in56, 7495), row('Smile', in56, 7960), row('Magnum (V.I.P)', in56, 8700), row('Magnum', in56, 8160),
    row('SP 4 Blade', in56, 9800), row('SP', in56, 9200), row('GM', in56, 11000), row('GM Special', in56, 11500),
    row('SP Golden', in56, 9500), row('GM Waterproof', in56, 13500),
  ] },
  { title: 'Ceiling Fans AC / DC', subtitle: 'AC / DC', rows: [
    row('Prince', in56, 8250), row('Crystal', in56, 8250), row('Smile', in56, 8720), row('Magnum (V.I.P)', in56, 9550), row('SP', in56, 9750),
  ] },
  { title: 'Pedestal Fans', subtitle: 'AC 220v', rows: [
    row('Pedestal Fan', inch(24), 11800), row('Pedestal Fan Special', inch(24), 14000), row('Pedestal Fan', inch(26), 15500),
  ] },
  { title: 'Bracket Fans (Special Steel)', subtitle: 'AC 220v', rows: [
    row('Air Master', inch(18), 10300), row('Air Master', inch(20), 11300), row('Air Master', inch(24), 11500),
  ] },
  { title: 'Exhaust Fans (Metal Body)', subtitle: 'AC 220v', rows: [
    row('Exhaust (Metal)', inch(8), 4300), row('Exhaust (Metal)', inch(10), 4500), row('Exhaust (Metal)', inch(12), 4700),
    row('Exhaust', inch(14), 5200), row('Exhaust', inch(16), 7070), row('Exhaust', inch(18), 7800),
  ] },
  { title: 'Other Products', subtitle: 'AC 220v', rows: [row('Fix Fan', '', 11000), row('Madhani', '', 6600)] },
];

const newId = (prefix: string) => prefix + '-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2));

/** A new list filled from the GMS rate list, effective from `today`. */
export function priceListTemplate(today: string): PriceListInput {
  const dateLabel = priceListDateLabel(today);
  return {
    name: 'Rate list ' + dateLabel, heading: 'RATE LIST', dateLabel, effectiveDate: today,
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
export const PRICE_LIST_GEOMETRY = { pageWidth: 297, pageHeight: 210, margin: 7, gap: 4, banner: 17, bannerGap: 3, footer: 5.5, footerGap: 3, panelMin: 34, panelMax: 60 };
/** Room for the tables between the banner and the footer of a product page. */
export const priceListColumnHeight = () => {
  const g = PRICE_LIST_GEOMETRY;
  return g.pageHeight - 2 * g.margin - g.banner - g.bannerGap - g.footerGap - g.footer;
};

/** How large the tables print. */
export interface PriceListSpec { columns: number; title: number; head: number; row: number; sectionGap: number }
/**
 * From roomy to compact. A heading, its column names and the space after a table always add up to one and a
 * half or two rows, so rows and table edges line up across the columns.
 */
export const PRICE_LIST_SPECS: PriceListSpec[] = [
  { columns: 2, title: 8, head: 5.5, row: 11, sectionGap: 3 },
  { columns: 3, title: 8, head: 5.5, row: 11, sectionGap: 3 },
  { columns: 3, title: 7.2, head: 4.6, row: 9.6, sectionGap: 2.6 },
  { columns: 3, title: 8, head: 5.3, row: 8.4, sectionGap: 3.5 },
  { columns: 4, title: 8, head: 5.3, row: 8.4, sectionGap: 3.5 },
  { columns: 4, title: 7.2, head: 4.8, row: 7.4, sectionGap: 2.8 },
  { columns: 4, title: 6.4, head: 4.4, row: 6.6, sectionGap: 2.4 },
];
export const priceListColumnWidth = (columns: number) => {
  const g = PRICE_LIST_GEOMETRY;
  return (g.pageWidth - 2 * g.margin - (columns - 1) * g.gap) / columns;
};

export interface PlacedSection { section: number; from: number; to: number; continued: boolean }
export type PriceListColumn = PlacedSection[];
export interface PriceListPage {
  kind: 'products' | 'back';
  columns: PriceListColumn[];
  spec: PriceListSpec;
  /** The contact box that closes the last column of the last product page, when there is room for it. */
  panel?: { column: number; height: number };
}

const tableHeight = (spec: PriceListSpec, rows: number) => spec.title + spec.head + rows * spec.row;
export const priceListColumnUsed = (spec: PriceListSpec, column: PriceListColumn) =>
  column.reduce((sum, placed, index) => sum + (index ? spec.sectionGap : 0) + tableHeight(spec, placed.to - placed.from), 0);

/** Flows the sections into columns. Without `split`, only a section longer than a whole column is divided. */
function flow(sections: PriceListSection[], spec: PriceListSpec, split: boolean) {
  const height = priceListColumnHeight();
  const fits = (space: number) => Math.floor((space - spec.title - spec.head + 1e-6) / spec.row);
  const columns: PriceListColumn[] = [[]];
  sections.forEach((section, index) => {
    const total = section.rows.length;
    let from = 0;
    while (from < total) {
      const column = columns[columns.length - 1];
      const room = fits(height - (column.length ? priceListColumnUsed(spec, column) + spec.sectionGap : 0));
      const left = total - from;
      // A heading is never left with fewer than two rows under it.
      const needed = split || left > fits(height) ? Math.min(2, left) : left;
      if (room < needed) { columns.push([]); continue; }
      const take = Math.min(room, left);
      column.push({ section: index, from, to: from + take, continued: from > 0 });
      from += take;
    }
  });
  return columns.filter(column => column.length);
}

/**
 * The product pages, then the page with the terms and the company. The list prints on the fewest pages it can,
 * at the largest size that fits them, keeping each section in one piece where possible; a divided section
 * carries on in the next column under its repeated heading.
 */
export function layoutPriceList(list: Pick<PriceList, 'sections'>): PriceListPage[] {
  const g = PRICE_LIST_GEOMETRY;
  const choices = [false, true].flatMap(split => PRICE_LIST_SPECS.map(spec => {
    const columns = flow(list.sections, spec, split);
    return { spec, columns, pages: Math.max(1, Math.ceil(columns.length / spec.columns)) };
  }));
  const fewest = Math.min(...choices.map(choice => choice.pages));
  const { spec, columns, pages: count } = choices.find(choice => choice.pages === fewest)!;
  const pages: PriceListPage[] = Array.from({ length: count }, (_, page) => ({
    kind: 'products', spec, columns: Array.from({ length: spec.columns }, (_, column) => columns[page * spec.columns + column] ?? []),
  }));

  const last = pages[count - 1];
  const heights = last.columns.map(column => priceListColumnUsed(spec, column));
  const tallest = Math.max(...heights);
  const spaceFrom = (column: number) => heights[column] ? heights[column] + spec.sectionGap : 0;
  const room = (column: number) => priceListColumnHeight() - spaceFrom(column) >= g.panelMin;
  const filled = heights.filter(Boolean).length;
  const column = filled < spec.columns ? filled : room(filled - 1) ? filled - 1 : -1;
  // The box ends level with the tallest column, so the page closes on one straight edge.
  if (column >= 0) last.panel = { column, height: Math.min(g.panelMax, Math.max(g.panelMin, tallest - spaceFrom(column))) };

  pages.push({ kind: 'back', spec, columns: [] });
  return pages;
}
