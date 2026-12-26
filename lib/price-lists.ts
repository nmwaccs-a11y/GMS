import type { ErpSeedData } from './erp-seed';
import type { UserRole } from './erp-types';
import { urduKey, type UrduPair } from './urdu';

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
  /** A short selling line printed beside the phone numbers on the last page. */
  claim?: string;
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
  claim: '99.9% COPPER WIRE',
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
  'Ceiling Fans 30 Watt': 'سیلنگ فین تیس واٹ',
  'Exhaust Fans (Plastic Body)': 'ایگزاسٹ فین (پلاسٹک باڈی)',
  'Washing & Dryer Machines': 'واشنگ اور ڈرائر مشین',
  'GM White': 'جی ایم وائٹ',
  'GM Golden': 'جی ایم گولڈن',
  'GM Wood': 'جی ایم ووڈ',
  'CM': 'سی ایم',
  'Supreme': 'سپریم',
  'Tulip': 'ٹیولپ',
  'Horizone': 'ہورائزن',
  'SM': 'ایس ایم',
  'Icon': 'آئیکون',
  'Prince-G': 'پرنس جی',
  'Prince-S': 'پرنس ایس',
  'Mega Bracket Fan': 'میگا بریکٹ فین',
  'Exhaust (Plastic)': 'ایگزاسٹ (پلاسٹک)',
  'Washing Machine': 'واشنگ مشین',
  'Dryer Machine': 'ڈرائر مشین',
};
const row = (description: string, size: string, price: number | null = null, model = ''): Omit<PriceListRow, 'id'> =>
  ({ description, descriptionUr: TEMPLATE_URDU[description], model, size, price });
/** A product of the 2027 catalogue, which shows models but no rates. */
const unpriced = (description: string, model = '', size = in56) => row(description, size, null, model);

type FanType = 'ac220' | 'acdc' | 'watt30';
/**
 * Every ceiling fan: name, catalogue number, its rate as AC 220v and as AC / DC, and the types it is not made in.
 * Each is sold in all three types at a different rate. The catalogue gives none for the 30 watt fans.
 */
const CEILING_FANS: { name: string; model?: string; size?: string; ac220?: number; acdc?: number; not?: FanType[] }[] = [
  { name: 'GM Special', model: '1016', size: inch(36), ac220: 7495 },
  { name: 'GM', model: '1010', ac220: 11000 }, { name: 'GM', model: '1012', ac220: 11000 }, { name: 'GM', model: '1014', ac220: 11000 },
  { name: 'GM White', ac220: 11000 }, { name: 'GM Golden', ac220: 11000 }, { name: 'GM Wood', ac220: 11000 },
  { name: 'GM Special', ac220: 11500 }, { name: 'GM Waterproof', ac220: 13500 },
  { name: 'CM', model: '1013' }, { name: 'CM', model: '1015' },
  { name: 'SP', model: '1012', ac220: 9200, acdc: 9750 }, { name: 'SP', model: '1013', ac220: 9200, acdc: 9750 }, { name: 'SP', model: '1014', ac220: 9200, acdc: 9750 },
  { name: 'SP 4 Blade', ac220: 9800 }, { name: 'SP Golden', ac220: 9500 },
  { name: 'Magnum', model: '1019', ac220: 8160 }, { name: 'Magnum (V.I.P)', ac220: 8700, acdc: 9550 },
  { name: 'Prince-G', model: '1019', ac220: 7495, acdc: 8250 }, { name: 'Prince-S', model: '1020', ac220: 7495, acdc: 8250 },
  { name: 'Deluxe', model: '1021', ac220: 6895 },
  { name: 'Icon', model: '1019' }, { name: 'Supreme', model: '1020' }, { name: 'Tulip', model: '1022' }, { name: 'Horizone', model: '1018' }, { name: 'SM', model: '1018' },
  { name: 'Smile', model: '1016', acdc: 8720, not: ['ac220'] }, { name: 'Smile', model: '1017', acdc: 8720, not: ['ac220'] },
  { name: 'AD', model: '1018', not: ['ac220'] }, { name: 'Crystal', acdc: 8250, not: ['ac220', 'watt30'] },
];
const ceilingFans = (type: FanType) => CEILING_FANS.filter(fan => !fan.not?.includes(type))
  .map(fan => row(fan.name, fan.size ?? in56, (type === 'watt30' ? undefined : fan[type]) ?? null, fan.model));

/** The GMS rate list, section by section, with its rates, and the 2027 catalogue's products that it did not have yet. */
const GMS_TEMPLATE: { title: string; subtitle: string; rows: Omit<PriceListRow, 'id'>[] }[] = [
  { title: 'Ceiling Fans', subtitle: 'AC 220v', rows: ceilingFans('ac220') },
  { title: 'Ceiling Fans AC / DC', subtitle: 'AC / DC', rows: ceilingFans('acdc') },
  { title: 'Ceiling Fans 30 Watt', subtitle: 'Inverter', rows: ceilingFans('watt30') },
  { title: 'Pedestal Fans', subtitle: 'AC 220v', rows: [
    row('Pedestal Fan', inch(24), 11800), row('Pedestal Fan Special', inch(24), 14000), row('Pedestal Fan', inch(26), 15500),
  ] },
  { title: 'Bracket Fans (Special Steel)', subtitle: 'AC 220v', rows: [
    row('Air Master', inch(18), 10300), row('Air Master', inch(20), 11300), row('Air Master', inch(24), 11500),
    unpriced('Mega Bracket Fan', '', ''),
  ] },
  { title: 'Exhaust Fans (Metal Body)', subtitle: 'AC 220v', rows: [
    row('Exhaust (Metal)', inch(8), 4300), row('Exhaust (Metal)', inch(10), 4500), row('Exhaust (Metal)', inch(12), 4700),
    row('Exhaust', inch(14), 5200), row('Exhaust', inch(16), 7070), row('Exhaust', inch(18), 7800),
  ] },
  { title: 'Exhaust Fans (Plastic Body)', subtitle: 'AC 220v', rows: [
    unpriced('Exhaust (Plastic)', '', inch(8)), unpriced('Exhaust (Plastic)', '', inch(10)), unpriced('Exhaust (Plastic)', '', inch(12)),
  ] },
  { title: 'Washing & Dryer Machines', subtitle: 'AC 220v', rows: [unpriced('Washing Machine', 'GM-1600', ''), unpriced('Dryer Machine', 'GM-1610', '')] },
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

/** Urdu already written for an English text: the standard wording, then every saved list, this list last so it wins. */
export function knownPriceListUrdu(list: Pick<PriceListInput, 'sections' | 'terms'>, others: Pick<PriceListInput, 'sections' | 'terms'>[] = []) {
  const known = new Map<string, UrduPair>();
  const add = (en?: string, ur?: string) => { if (en?.trim() && ur?.trim()) known.set(urduKey(en), { en: en.trim(), ur: ur.trim() }); };
  Object.entries(TEMPLATE_URDU).forEach(([en, ur]) => add(en, ur));
  STANDARD_TERMS.forEach(term => add(term.en, term.ur));
  for (const { sections, terms } of [...others, list]) {
    for (const section of sections) { add(section.title, section.titleUr); section.rows.forEach(row => add(row.description, row.descriptionUr)); }
    terms.forEach(term => add(term.text, term.textUr));
  }
  return known;
}

export type UrduGap = { en: string; kind: 'Heading' | 'Product' | 'Term'; max: number };

/** Each different English text in the list that has no Urdu yet, in printing order. */
export function priceListUrduGaps(list: Pick<PriceListInput, 'sections' | 'terms'>): UrduGap[] {
  const gaps = new Map<string, UrduGap>();
  const add = (kind: UrduGap['kind'], max: number, en?: string, ur?: string) => {
    if (!en?.trim() || ur?.trim()) return;
    const found = gaps.get(urduKey(en));
    if (found) found.max = Math.min(found.max, max); else gaps.set(urduKey(en), { en: en.trim(), kind, max });
  };
  for (const section of list.sections) {
    add('Heading', PRICE_LIST_LIMITS.title, section.title, section.titleUr);
    section.rows.forEach(row => add('Product', PRICE_LIST_LIMITS.description, row.description, row.descriptionUr));
  }
  list.terms.forEach(term => add('Term', PRICE_LIST_LIMITS.term, term.text, term.textUr));
  return [...gaps.values()];
}

/** Puts the Urdu beside every matching English text that has none. Urdu already in the list is never changed. */
export function fillPriceListUrdu<T extends Pick<PriceListInput, 'sections' | 'terms'>>(list: T, pairs: UrduPair[]): T {
  const urdu = new Map(pairs.filter(pair => pair.ur.trim()).map(pair => [urduKey(pair.en), pair.ur.trim()]));
  const fill = (en: string, ur?: string) => ur?.trim() ? ur : urdu.get(urduKey(en)) ?? ur;
  return {
    ...list,
    sections: list.sections.map(section => ({ ...section, titleUr: fill(section.title, section.titleUr),
      rows: section.rows.map(row => ({ ...row, descriptionUr: fill(row.description, row.descriptionUr) })) })),
    terms: list.terms.map(term => ({ ...term, textUr: fill(term.text, term.textUr) })),
  };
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
    claim: within('The selling line', clean(input.company?.claim), 40),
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
export const PRICE_LIST_GEOMETRY = { pageWidth: 297, pageHeight: 210, margin: 7, gap: 4, banner: 17, bannerGap: 3, footer: 5.5, footerGap: 3, widest: 190, rowMin: 6.2, rowMax: 13 };
/** Room for the tables between the banner and the footer of a product page. */
export const priceListColumnHeight = () => {
  const g = PRICE_LIST_GEOMETRY;
  return g.pageHeight - 2 * g.margin - g.banner - g.bannerGap - g.footerGap - g.footer;
};

/** How large the tables print. Everything follows from the row height, which follows from how much there is to print. */
export interface PriceListSpec { columns: number; row: number; title: number; head: number; sectionGap: number; text: number }
const between = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));
export const priceListSpec = (columns: number, row: number): PriceListSpec =>
  ({ columns, row, title: between(6.2, row * 0.9, 10), head: between(4.4, row * 0.65, 6), sectionGap: between(2.4, row * 0.38, 4), text: Math.min(13.5, row * 1.45) });
export const priceListColumnWidth = (columns: number) => {
  const g = PRICE_LIST_GEOMETRY;
  return Math.min(g.widest, (g.pageWidth - 2 * g.margin - (columns - 1) * g.gap) / columns);
};

export interface PlacedSection { section: number; from: number; to: number; continued: boolean }
export type PriceListColumn = PlacedSection[];
export interface PriceListPage {
  kind: 'products' | 'back';
  columns: PriceListColumn[];
  spec: PriceListSpec;
  /** The row height of each column: a column with fewer rows spaces them out, so all columns end level. */
  rows: number[];
}

const rowsIn = (column: PriceListColumn) => column.reduce((sum, placed) => sum + placed.to - placed.from, 0);
/** The height of a column's headings and gaps, without its rows. */
const headings = (spec: PriceListSpec, column: PriceListColumn) => column.length * (spec.title + spec.head) + Math.max(0, column.length - 1) * spec.sectionGap;
export const priceListColumnUsed = (spec: PriceListSpec, column: PriceListColumn, row = spec.row) => headings(spec, column) + rowsIn(column) * row;

/**
 * Flows the sections, in their order, into columns of at most `height`. Without `split`, only a section longer
 * than a full page column is divided. Returns null when a section cannot fit a column this short.
 */
function flow(sections: Pick<PriceListSection, 'rows'>[], spec: PriceListSpec, split: boolean, height: number) {
  const fits = (space: number) => Math.floor((space - spec.title - spec.head + 1e-6) / spec.row);
  const longest = fits(priceListColumnHeight());
  const columns: PriceListColumn[] = [[]];
  for (const [index, section] of sections.entries()) {
    const total = section.rows.length;
    let from = 0;
    while (from < total) {
      const column = columns[columns.length - 1];
      const room = fits(height - (column.length ? priceListColumnUsed(spec, column) + spec.sectionGap : 0));
      const left = total - from;
      const divide = split || total > longest;
      // A heading never has fewer than two rows under it, here or where the section carries on.
      let take = divide ? Math.min(room, left) : left;
      if (divide && left - take === 1) take -= 1;
      if (room < take || take < Math.min(2, left)) {
        if (!column.length) return null;
        columns.push([]);
        continue;
      }
      column.push({ section: index, from, to: from + take, continued: from > 0 });
      from += take;
    }
  }
  return columns.filter(column => column.length);
}

/** About how wide bold text runs, in ems. Slightly generous, so a fitted text never touches its box. */
export const textEms = (text: string) => /[\u0600-\u06FF]/.test(text) ? text.length * 0.56
  : [...text].reduce((sum, letter) => sum + (/[MW]/.test(letter) ? 0.92 : /[mw]/.test(letter) ? 0.84 : /[A-Z@&%—]/.test(letter) ? 0.73 : /\d/.test(letter) ? 0.68 : /[a-z]/.test(letter) ? 0.57 : /[ .,:;'|/()]/.test(letter) ? 0.34 : 0.48), 0);

interface Arrangement { spec: PriceListSpec; columns: PriceListColumn[]; score: number }

/** The best way to print the sections on `pages` pages with this many columns, or null when they do not fit. */
function arrange(sections: Pick<PriceListSection, 'rows'>[], pages: number, count: number, split: boolean, nameEms: number): Arrangement | null {
  const g = PRICE_LIST_GEOMETRY;
  const full = priceListColumnHeight();
  const slots = count * pages;
  let best: Arrangement | null = null;
  let largest = 0;
  // Rows a touch smaller than the largest that fit can leave a section in fewer pieces.
  for (let row = g.rowMax; row >= Math.max(g.rowMin, largest * 0.93) - 1e-9; row -= 0.1) {
    const spec = priceListSpec(count, row);
    const whole = flow(sections, spec, split, full);
    if (!whole || whole.length > slots) continue;
    // Shorter columns are more even ones, but may cut a section into more pieces: every way that fits is weighed.
    const ways = [whole];
    let low = 0, high = full;
    for (let step = 0; step < 14; step++) {
      const middle = (low + high) / 2;
      const tried = flow(sections, spec, split, middle);
      if (tried && tried.length <= slots) { ways.push(tried); high = middle; } else low = middle;
    }
    const filled = ways.filter(columns => columns.length > slots - count && (pages > 1 || columns.length === count));
    if (!filled.length) return best;
    largest ||= row;
    for (const columns of filled) {
      // Rows of about the same height in every column read as one table; stretched ones do not.
      const rows = columns.map(column => (full - headings(spec, column)) / rowsIn(column));
      const even = Math.min(...rows) / Math.max(...rows);
      const text = Math.min(spec.text, priceListColumnWidth(count) * (sections.some(section => section.rows.some(entry => entry.model)) ? 0.32 : 0.47) / (nameEms * 0.3528));
      const continued = columns.flat().filter(placed => placed.continued);
      // Dividing a section that could have stayed whole is the last resort, and more than one cut is worse still.
      const divided = continued.some(placed => priceListColumnUsed(priceListSpec(count, g.rowMin), [{ ...placed, from: 0, to: sections[placed.section].rows.length }]) <= full);
      const score = text * even * (divided ? 0.55 : 1) * (count === 1 ? 0.8 : 1) * 0.7 ** Math.max(0, continued.length - 1);
      if (!best || score > best.score) best = { spec, columns, score };
    }
  }
  return best;
}

/**
 * The product pages, then the page with the terms and the company. Nothing here is a fixed size: the list prints on
 * the fewest pages it can, in whichever number of columns gives the largest, most even tables, and the rows are
 * then spaced to fill the page and end every column on one straight edge. Sections keep their order and stay in one
 * piece where possible; a divided one carries on in the next column under its repeated heading.
 */
export function layoutPriceList(list: Pick<PriceList, 'sections'>): PriceListPage[] {
  const g = PRICE_LIST_GEOMETRY;
  const { sections } = list;
  const names = sections.flatMap(section => section.rows.map(entry => textEms(entry.description || entry.descriptionUr || ''))).sort((a, b) => a - b);
  const nameEms = Math.max(4, names[Math.floor(names.length * 0.85)] ?? 0);
  let best: Arrangement | null = null;
  let count = names.length ? 0 : 1;
  while (!best && names.length && count < 60) {
    count++;
    for (const columns of [1, 2, 3, 4]) for (const split of [false, true]) {
      const tried = arrange(sections, count, columns, split, nameEms);
      if (tried && tried.score > (best?.score ?? 0)) best = tried;
    }
  }
  const spec = best?.spec ?? priceListSpec(1, g.rowMax);
  const pages: PriceListPage[] = Array.from({ length: count }, (_, page) => {
    const columns = (best?.columns ?? []).slice(page * spec.columns, (page + 1) * spec.columns);
    const spaced = (column: PriceListColumn, height: number) => (height - headings(spec, column)) / rowsIn(column);
    // As tall as the page, unless even the fullest column would need oversized rows for that.
    const level = Math.min(priceListColumnHeight(), ...columns.map(column => priceListColumnUsed(spec, column, Math.max(g.rowMax, spec.row))).sort((a, b) => b - a).slice(0, 1));
    return { kind: 'products', spec, columns, rows: columns.map(column => Math.min(spaced(column, level), Math.max(g.rowMax, spec.row) * 1.35)) };
  });
  pages.push({ kind: 'back', spec, columns: [], rows: [] });
  return pages;
}
