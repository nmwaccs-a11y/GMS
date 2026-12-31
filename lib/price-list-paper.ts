import { GMS_LOGO, GMS_MARK } from './gms-logo';
import { MAKER_CONTACT, MAKER_LINE, OAKDUO_LOGO } from './maker-credit';
import { PRICE_LIST_GEOMETRY as G, layoutPriceList, priceListColumnWidth, textEms, type PriceList, type PriceListColumn, type PriceListInput, type PriceListLanguage, type PriceListPage } from './price-lists';

/**
 * The printed price list: A4 landscape pages with the logo banner and the products in boxed tables, and a last
 * page with the terms in one box beside the company's own panel: logo, date, phone numbers and address. The website, email and phone
 * numbers are links. English pages read left to right; Urdu pages read right to left, with Urdu headings,
 * descriptions and terms.
 */

export type PrintablePriceList = PriceListInput & Partial<Pick<PriceList, 'number'>>;

export const PRICE_LIST_FONT_URL = '/fonts/noto-nastaliq-urdu-arabic.woff2';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: string) => value.replace(/[&<>"']/g, character => entities[character]);

/**
 * The largest size in points, up to `max`, at which `text` fits `lines` lines of `width` millimetres. Long names
 * print a little smaller instead of being cut off.
 */
function fit(text: string, width: number, max: number, min: number, lines = 1) {
  const perLine = lines === 1 ? textEms(text) : Math.max(...text.split(/\s+/).map(textEms), textEms(text) / lines * 1.2);
  return Math.max(min, Math.min(max, Math.floor(width / (Math.max(0.5, perLine) * 0.3528) * 10) / 10));
}
/** One line at full size when it fits; otherwise two smaller lines. */
const fitName = (text: string, width: number, max: number, min: number) => {
  const single = fit(text, width, max, 1);
  return single >= max * 0.64 ? single : fit(text, width, max * 0.7, min, 2);
};
/** Urdu needs taller lines, so it goes to two lines only when one would be hard to read. */
function urduName(text: string, width: number, max: number) {
  const single = fit(text, width, max, 1);
  return single >= max * 0.55 ? { size: single, two: false } : { size: fit(text, width, max * 0.55, 4.5, 2), two: true };
}
const pt = (size: number) => ` style="font-size:${size}pt"`;

export interface PriceListLink { text: string; href: string }
/** A line of "Website, email and social links": web and email addresses become links, anything else stays text. */
export function priceListLink(line: string): PriceListLink {
  const text = line.trim();
  if (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(text)) return { text, href: 'mailto:' + text };
  if (/^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(text))
    return { text: text.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), href: /^https?:/i.test(text) ? text : 'https://' + text };
  return { text, href: '' };
}
const icon = (path: string) => `<svg class="pl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICONS = {
  phone: icon('<path d="M5 3h4l2 5-2.6 1.6a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2.2 2A17 17 0 0 1 3 5.2A2 2 0 0 1 5 3z"/>'),
  pin: icon('<path d="M12 21.5s7-6.3 7-12a7 7 0 0 0-14 0c0 5.7 7 12 7 12z"/><circle cx="12" cy="9.5" r="2.6"/>'),
  globe: icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9s1.3-6.3 3.9-9z"/>'),
  mail: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>'),
};
const linkMarkup = ({ text, href }: PriceListLink) =>
  href ? `<a class="pl-link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>` : `<span>${escape(text)}</span>`;
const phoneLinks = (contact: string) => contact.split(',').map(part => part.trim()).filter(Boolean).map(part => {
  const digits = part.replace(/[^\d+]/g, '');
  return linkMarkup({ text: part, href: /^[\d+()\s-]+$/.test(part) && digits.length >= 7 ? 'tel:' + digits : '' });
}).join('<i>,</i> ');

/** The text each language prints. Where the Urdu has not been typed, the Urdu PDF prints the English. */
export const sectionTitle = (section: PriceListInput['sections'][number], lang: PriceListLanguage) =>
  lang === 'ur' ? section.titleUr || section.title : section.title || section.titleUr || '';
export const rowDescription = (row: PriceListInput['sections'][number]['rows'][number], lang: PriceListLanguage) =>
  lang === 'ur' ? row.descriptionUr || row.description : row.description || row.descriptionUr || '';
export const termText = (term: PriceListInput['terms'][number], lang: PriceListLanguage) =>
  lang === 'ur' ? term.textUr || term.text : term.text || term.textUr || '';
/** Terms that have no Urdu yet, so the Urdu PDF prints them in English. */
export const termsWithoutUrdu = (list: Pick<PriceListInput, 'terms'>) => list.terms.filter(term => !term.textUr).length;
/** Everything that will print in English on the Urdu PDF because no Urdu was typed for it. */
export const missingUrdu = (list: Pick<PriceListInput, 'terms' | 'sections'>) =>
  list.sections.filter(section => section.rows.length && section.title && !section.titleUr).length
  + list.sections.reduce((count, section) => count + section.rows.filter(row => row.description && !row.descriptionUr).length, 0)
  + termsWithoutUrdu(list);

const LABELS = {
  en: { description: 'Description', model: 'Model No.', size: 'Size', price: 'Price (Rs)', terms: 'Terms &amp; Conditions', continued: 'continued' },
  ur: { description: 'تفصیل', model: 'ماڈل نمبر', size: 'سائز', price: 'قیمت', terms: 'شرائط و ضوابط', continued: 'جاری' },
};

export const PRICE_LIST_LATIN_FONT_URL = '/fonts/inter-latin-wght.woff2';

const RED = '#c8102e';
const INK = '#18181b';
const GREY = '#d4d4d8';

export function priceListStyles(lang: PriceListLanguage = 'en', origin = '') {
  const ur = lang === 'ur';
  const urduFont = "'GMS Urdu', 'Noto Nastaliq Urdu', serif";
  return `
  @font-face { font-family: 'GMS Urdu'; src: url('${origin}${PRICE_LIST_FONT_URL}') format('woff2'); font-display: block; }
  @font-face { font-family: 'GMS Sans'; src: url('${origin}${PRICE_LIST_LATIN_FONT_URL}') format('woff2'); font-weight: 100 900; font-display: block; }
  .pl-sheet, .pl-sheet * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .pl-sheet { margin: 0; color: ${INK}; font-family: 'GMS Sans', Arial, Helvetica, sans-serif; -webkit-font-smoothing: antialiased; }
  .pl-page { position: relative; width: ${G.pageWidth}mm; height: ${G.pageHeight}mm; padding: ${G.margin}mm; background: #fff; overflow: hidden;
    direction: ${ur ? 'rtl' : 'ltr'}; break-after: page; page-break-after: always; }
  .pl-page:last-child { break-after: auto; page-break-after: auto; }
  .pl-page svg { display: block; }
  .pl-row { display: flex; gap: ${G.gap}mm; align-items: flex-start; }
  .pl-products { justify-content: center; }
  .pl-urdu { font-family: ${urduFont}; direction: rtl; font-weight: 400; }
  .pl-ltr { direction: ltr; unicode-bidi: isolate; }
  .pl-link { color: inherit; text-decoration: none; }

  /* Banner on product pages */
  .pl-banner { height: ${G.banner}mm; margin-bottom: ${G.bannerGap}mm; display: flex; align-items: center; gap: 4mm; padding-bottom: 2mm; border-bottom: 0.7mm solid ${RED}; }
  .pl-banner svg { height: ${G.banner - 2.7}mm; width: ${G.banner - 2.7}mm; flex: none; }
  .pl-banner-co { flex: 1 1 auto; min-width: 0; direction: ltr; text-align: ${ur ? 'right' : 'left'}; }
  .pl-banner-co strong { display: block; font-size: 17pt; font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; }
  .pl-banner-co span { display: block; margin-top: 1.1mm; font-size: 9pt; font-weight: 500; color: #3f3f46; }
  .pl-banner-co i { font-style: normal; }
  .pl-banner-title { flex: none; direction: ltr; display: flex; align-items: center; gap: 3.5mm; }
  .pl-banner-title strong { font-size: 17pt; font-weight: 800; letter-spacing: 0.05em; line-height: 1; }
  .pl-pill { display: inline-block; background: ${RED}; color: #fff; font-weight: 800; font-size: 13pt; line-height: 1; padding: 2.2mm 4mm; border-radius: 1.2mm; white-space: nowrap; }

  /* Boxes: every table and panel is one. The frame is drawn over the box so it adds nothing to its height. */
  .pl-box { position: relative; border-radius: 1.4mm; overflow: hidden; background: #fff; }
  .pl-box::after { content: ''; position: absolute; inset: 0; border: 0.35mm solid ${INK}; border-radius: 1.4mm; pointer-events: none; }
  .pl-title { background: ${INK}; border-bottom: 0.9mm solid ${RED}; color: #fff; display: flex; align-items: center; justify-content: space-between; gap: 3mm; padding: 0 3mm; overflow: hidden; }
  .pl-title b { font-weight: 800; line-height: 1.05; }
  .pl-title b.pl-urdu { font-weight: 700; line-height: 2; white-space: nowrap; margin: -10mm 0; }
  .pl-title span { flex: none; font-size: 8pt; font-weight: 700; color: #e4e4e7; white-space: nowrap; direction: ltr; }
  .pl-title span.pl-cont { font-weight: 500; ${ur ? `font-family: ${urduFont}; direction: rtl;` : ''} }

  /* Product tables */
  .pl-col { flex: none; display: flex; flex-direction: column; }
  .pl-table { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; }
  .pl-table th, .pl-table td { padding: 0 3mm; vertical-align: middle; overflow: hidden; line-height: 1.12; text-align: center; white-space: nowrap; }
  .pl-table th { background: #e4e4e7; color: ${INK}; border-bottom: 0.25mm solid ${INK}; line-height: 1;
    ${ur ? `font-family: ${urduFont}; font-weight: 700; overflow: visible;` : 'font-size: 7.4pt; font-weight: 700;'} }
  .pl-table td { border-bottom: 0.2mm solid #d4d4d8; font-weight: 600; direction: ltr; }
  .pl-table tbody tr:last-child td { border-bottom: 0; }
  .pl-table tbody tr:nth-child(even) td { background: #f6f6f7; }
  .pl-table th + th, .pl-table td + td { border-${ur ? 'right' : 'left'}: 0.2mm solid #d4d4d8; }
  .pl-table .pl-desc { text-align: ${ur ? 'right' : 'left'}; }
  .pl-table td.pl-desc { font-weight: 800; color: #09090b; white-space: normal; ${ur ? 'direction: rtl;' : ''} }
  .pl-table td.pl-desc.pl-urdu { font-weight: 700; line-height: 1; white-space: nowrap; overflow: visible; }
  .pl-table td.pl-urdu span { display: inline-block; line-height: 2; margin: -10mm 0; }
  .pl-table td.pl-desc.pl-two { white-space: normal; } .pl-table td.pl-desc.pl-two span { line-height: 1.55; margin: 0; }
  .pl-table .pl-model, .pl-table .pl-size { padding: 0 1mm; }
  .pl-table td.pl-model { white-space: normal; overflow-wrap: anywhere; }
  .pl-table td.pl-size { font-weight: 500; color: #27272a; }
  .pl-table .pl-price { text-align: right; padding: 0 3mm 0 1mm; }
  .pl-table td.pl-price { font-weight: 800; color: #09090b; font-feature-settings: 'tnum' 1; }
  .pl-table td.pl-price.pl-none { color: #71717a; font-weight: 500; }
  .pl-tight td, .pl-tight th { padding: 0 1.8mm; } .pl-tight th { font-size: 6.4pt; }
  .pl-tight .pl-price { padding: 0 1.8mm 0 0.6mm; }

  /* Last page: the terms and the company panel share one black, red and grey band across the top */
  .pl-back { height: ${G.pageHeight - 2 * G.margin - G.footerGap - G.footer}mm; align-items: stretch; }
  .pl-band { flex: none; height: 19mm; background: ${INK}; border-bottom: 4mm solid ${GREY}; box-shadow: inset 0 -1.4mm 0 ${RED}; display: flex; align-items: center; justify-content: center; padding-bottom: 1.4mm; }
  .pl-band h2 { margin: 0; color: #fff; font-size: 17pt; font-weight: 800; line-height: 1; ${ur ? 'font-weight: 700; font-size: 16pt; line-height: 2; margin: -10mm 0;' : ''} }
  .pl-terms { flex: 0 0 157mm; display: flex; flex-direction: column; }
  .pl-terms ol { flex: 1; min-height: 0; list-style: none; margin: 0; padding: 1mm 5mm; counter-reset: term; display: flex; flex-direction: column; }
  .pl-terms li { counter-increment: term; flex: 1 1 auto; max-height: 26mm; display: flex; align-items: center; gap: 4mm; font-weight: 500; }
  .pl-terms li + li { border-top: 0.2mm solid #d4d4d8; }
  .pl-terms li::before { content: counter(term); flex: none; width: 7mm; height: 7mm; border-radius: 50%; background: ${RED}; color: #fff; font-family: 'GMS Sans', Arial, sans-serif;
    font-size: 9pt; font-weight: 800; display: flex; align-items: center; justify-content: center; line-height: 1; direction: ltr; }
  .pl-terms li span { flex: 1; min-width: 0; text-wrap: pretty; }
  .pl-terms li.pl-ltr span { line-height: 1.4; } .pl-terms li.pl-urdu span { line-height: 1.95; }
  .pl-dense li { gap: 3mm; } .pl-dense li::before { width: 5mm; height: 5mm; font-size: 7pt; }
  .pl-company { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; direction: ltr; text-align: center; }
  .pl-company p { margin: 0; }
  .pl-cover { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: space-evenly; padding: 3mm 0; }
  .pl-cover svg { height: 70mm; width: 51.1mm; flex: none; }
  .pl-heading strong { display: block; font-weight: 800; letter-spacing: 0.02em; line-height: 1; }
  .pl-heading span { display: block; margin-top: 2.2mm; font-size: 15pt; font-weight: 700; line-height: 1; }
  .pl-icon { width: 1.35em; height: 1.35em; flex: none; }
  .pl-strip { flex: none; height: 10mm; background: ${GREY}; display: flex; align-items: center; justify-content: space-between; padding: 0 6mm; font-weight: 700; line-height: 1; white-space: nowrap; }
  .pl-strip.pl-single { justify-content: center; }
  .pl-claim { font-weight: 800; color: #8f3a06; } .pl-claim b { font-weight: 800; color: ${INK}; }
  .pl-phone { display: flex; align-items: center; gap: 1.6mm; } .pl-phone i { font-style: normal; }
  .pl-base { flex: none; background: ${INK}; border-top: 1.4mm solid ${RED}; color: #fff; padding: 4.6mm 5mm 5mm; }
  .pl-name { display: flex; align-items: center; justify-content: center; gap: 2mm; font-weight: 800; letter-spacing: 0.02em; line-height: 1.1; color: #ffc20e; }
  .pl-name .pl-icon { color: #fff; background: ${RED}; border-radius: 50%; padding: 0.24em; width: 1.5em; height: 1.5em; }
  .pl-address { margin-top: 2mm !important; font-weight: 600; line-height: 1.25; }
  .pl-online { margin-top: 3mm !important; display: flex; flex-wrap: wrap; justify-content: center; gap: 1.6mm 6mm; font-weight: 700; line-height: 1.2; }
  .pl-online > span { display: inline-flex; align-items: center; gap: 1.4mm; }
  .pl-online .pl-link { text-decoration: underline; text-decoration-thickness: 0.2mm; text-underline-offset: 0.8mm; }

  .pl-foot { position: absolute; bottom: ${G.margin}mm; left: ${G.margin}mm; right: ${G.margin}mm; height: ${G.footer}mm; display: grid; grid-template-columns: 1fr auto 1fr; gap: 4mm; align-items: center;
    border-top: 0.25mm solid #a1a1aa; direction: ltr; font-size: 7.4pt; font-weight: 500; line-height: 1; color: #52525b; white-space: nowrap; }
  .pl-foot > span:last-child { display: flex; align-items: center; justify-content: flex-end; }
  .pl-foot .pl-maker { display: flex; align-items: center; gap: 1.5mm; margin-left: 3mm; padding-left: 3mm; border-left: 0.25mm solid #a1a1aa; }
  .pl-foot .pl-maker svg { display: block; width: auto; height: 4.2mm; }
  .pl-foot .pl-link { color: ${RED}; font-weight: 700; }
  @page { size: A4 landscape; margin: 0; }
  @media print { html, body { margin: 0; } .pl-page { box-shadow: none !important; } }
  `;
}

const price = (value: number | null) => value === null ? '—' : value.toLocaleString('en-US');
const isUrdu = (text: string) => /[\u0600-\u06FF]/.test(text);

function titleMarkup(text: string, height: number, width: number, note = '', continued = '') {
  const urdu = isUrdu(text);
  const max = Math.min(13, height * (urdu ? 1.17 : 1.55));
  const room = width - 6 - (note ? 3 + note.length * 1.75 : 0) - (continued ? 3 + continued.length * 1.6 : 0);
  return `<div class="pl-title" style="height:${height}mm"><b class="${urdu ? 'pl-urdu' : 'pl-latin'}"${pt(urdu ? fit(text, room, max, 6) : fitName(text, room, max, 6))}>${escape(text)}</b>`
    + `${continued ? `<span class="pl-cont">${continued}</span>` : ''}${note ? `<span>${escape(note)}</span>` : ''}</div>`;
}

function columnMarkup(list: PrintablePriceList, page: PriceListPage, column: PriceListColumn, rowHeight: number, lang: PriceListLanguage) {
  const { spec } = page;
  const label = LABELS[lang];
  const width = priceListColumnWidth(spec.columns);
  const tight = spec.columns > 3;
  const { text } = spec;
  // Prices and sizes each keep one size down the whole list, set by the longest of them.
  const all = list.sections.flatMap(section => section.rows);
  const longest = (values: string[]) => values.reduce((long, value) => value.length > long.length ? value : long, '');
  const [longSize, longPrice] = [longest(all.map(row => row.size)), longest(all.map(row => price(row.price)))];
  const tables = column.map(placed => {
    const section = list.sections[placed.section];
    // A column nobody filled in is left out, giving the names more room.
    const models = section.rows.some(row => row.model);
    const sizes = section.rows.some(row => row.size);
    // Short model numbers take a narrow column and leave the room to the sizes, which are long and would print small.
    const model = models ? Math.min(0.235, Math.max(0.15, (Math.max(...section.rows.map(row => textEms(row.model))) * text * 0.8 * 0.3528 + 2.6) / width)) : 0;
    const share = { model, size: sizes ? (models ? Math.min(0.28, 0.455 - model) : 0.26) : 0, price: tight ? 0.21 : 0.2 };
    const nameWidth = width * (1 - share.model - share.size - share.price) - (tight ? 3.8 : 6.2);
    const sizeSize = pt(fit(longSize, width * share.size - 1.4, text * 0.8, 4));
    const priceSize = pt(fit(longPrice, width * share.price - (tight ? 2.4 : 4), text, 5));
    const rows = section.rows.slice(placed.from, placed.to).map(row => {
      const name = rowDescription(row, lang);
      const urdu = isUrdu(name) ? urduName(name, nameWidth, Math.min(text * 0.88, spec.row * 1.08)) : null;
      return `<tr style="height:${rowHeight.toFixed(3)}mm">` + (urdu
        ? `<td class="pl-desc pl-urdu${urdu.two ? ' pl-two' : ''}"${pt(urdu.size)}><span>${escape(name)}</span></td>`
        : `<td class="pl-desc"${pt(fitName(name, nameWidth, text, 5))}>${escape(name)}</td>`)
        + (models ? `<td class="pl-model"${pt(fitName(row.model, width * share.model - 2.4, text * 0.8, 4))}>${escape(row.model)}</td>` : '')
        + (sizes ? `<td class="pl-size"${sizeSize}>${escape(row.size)}</td>` : '')
        + `<td class="pl-price${row.price === null ? ' pl-none' : ''}"${priceSize}>${price(row.price)}</td></tr>`;
    }).join('');
    const percent = (value: number) => `<col style="width:${(value * 100).toFixed(2)}%">`;
    return `<section class="pl-box pl-sec">${titleMarkup(sectionTitle(section, lang), spec.title, width, section.subtitle, placed.continued ? label.continued : '')}
      <table class="pl-table${models ? '' : ' pl-no-model'}${tight ? ' pl-tight' : ''}"><colgroup>${percent(1 - share.model - share.size - share.price)}${models ? percent(share.model) : ''}${sizes ? percent(share.size) : ''}${percent(share.price)}</colgroup>
        <thead><tr style="height:${spec.head}mm${lang === 'ur' ? `;font-size:${(spec.head * 1.22).toFixed(1)}pt` : ''}"><th class="pl-desc">${label.description}</th>${models ? `<th class="pl-model">${lang === 'en' && width * share.model < 14 ? 'Model' : label.model}</th>` : ''}${sizes ? `<th class="pl-size">${label.size}</th>` : ''}<th class="pl-price">${label.price}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></section>`;
  });
  return `<div class="pl-col" style="width:${width}mm;gap:${spec.sectionGap}mm">${tables.join('')}</div>`;
}

const longDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return year && month && day ? new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
};

/** The pages as HTML elements (without <html>), for the preview, printing and the PDF. */
export function priceListPagesMarkup(list: PrintablePriceList, lang: PriceListLanguage = 'en') {
  const pages = layoutPriceList(list);
  const label = LABELS[lang];
  const { company } = list;
  const links = company.links.split('\n').filter(line => line.trim()).map(priceListLink);
  const website = links.find(link => /^https?:/i.test(link.href));
  const effective = longDate(list.effectiveDate);

  const footer = (index: number) => `<footer class="pl-foot"><span>${escape([list.number, effective && 'Prices effective ' + effective, 'Prices in Pakistani rupees'].filter(Boolean).join('  ·  '))}</span>`
    + `<span>${website ? linkMarkup(website) : escape(company.name)}</span><span>Page ${index + 1} of ${pages.length}<span class="pl-maker">${MAKER_LINE} ${OAKDUO_LOGO} ${MAKER_CONTACT}</span></span></footer>`;
  const banner = `<header class="pl-banner">${GMS_MARK}
    <div class="pl-banner-co"><strong${pt(fitName(company.name, 155, 17, 9))}>${escape(company.name)}</strong><span${pt(fitName([company.address, company.contact].join('  ·  '), 155, 9, 6))}>${[escape(company.address), phoneLinks(company.contact)].filter(Boolean).join(' &#160;·&#160; ')}</span></div>
    <div class="pl-banner-title"><strong>${escape(list.heading)}</strong><span class="pl-pill">${escape(list.dateLabel)}</span></div></header>`;

  const terms = list.terms.map(term => termText(term, lang)).filter(Boolean);
  const termSize = termsSize(terms);
  return pages.map((page, index) => {
    if (page.kind === 'products') return `<div class="pl-page">${banner}<div class="pl-row pl-products">${page.columns.map((column, position) =>
      columnMarkup(list, page, column, page.rows[position], lang)).join('')}</div>${footer(index)}</div>`;
    return `<div class="pl-page"><div class="pl-row pl-back">
      ${terms.length ? `<section class="pl-box pl-terms${termSize < 9 ? ' pl-dense' : ''}"><div class="pl-band"><h2 class="${lang === 'ur' ? 'pl-urdu' : ''}">${label.terms}</h2></div><ol>${terms.map(term =>
        `<li class="${lang === 'ur' && isUrdu(term) ? 'pl-urdu' : 'pl-ltr'}"${pt(termSize)}><span>${escape(term)}</span></li>`).join('')}</ol></section>` : ''}
      ${companyPanel(list, links, terms.length ? 122 : G.pageWidth - 2 * G.margin)}
    </div>${footer(index)}</div>`;
  }).join('');
}

/** The company's panel, laid out like the cover of the GMS rate list: one frame from the logo down to the address. */
function companyPanel(list: PrintablePriceList, links: PriceListLink[], width: number) {
  const { company } = list;
  const [, figure = '', words = ''] = /^([\d.,]+\s*%?)?\s*(.*)$/.exec(company.claim ?? '') ?? [];
  const claim = company.claim ? `<span class="pl-claim">${figure ? `<b>${escape(figure)}</b> ` : ''}${escape(words)}</span>` : '';
  const phone = company.contact ? `<span class="pl-phone">${ICONS.phone}<span>${phoneLinks(company.contact)}</span></span>` : '';
  const strip = claim || phone ? `<div class="pl-strip${claim && phone ? '' : ' pl-single'}"${pt(fit((company.claim ?? '') + company.contact, width - 26, 10.5, 5.5))}>${claim}${phone}</div>` : '';
  const online = links.length ? `<p class="pl-online"${pt(fit(links.map(link => link.text).join('      '), (width - 24) * (links.length > 2 ? 1.7 : 1), 11, 7))}>${links.map(link =>
    `<span>${link.href.startsWith('mailto:') ? ICONS.mail : ICONS.globe}${linkMarkup(link)}</span>`).join('')}</p>` : '';
  return `<section class="pl-box pl-company"><div class="pl-band"></div>
    <div class="pl-cover">${GMS_LOGO}<div class="pl-heading"><strong${pt(fit(list.heading, width - 16, 30, 12))}>${escape(list.heading)}</strong><span>(${escape(list.dateLabel)})</span></div></div>
    ${strip}
    <div class="pl-base">
      <p class="pl-name"${pt(fitName(company.name, width - 24, 19, 9))}>${ICONS.pin}<span>${escape(company.name)}</span></p>
      ${company.address ? `<p class="pl-address"${pt(fitName(company.address, width - 14, 11, 7))}>${escape(company.address)}</p>` : ''}
      ${online}
    </div></section>`;
}

/** The largest type at which all the terms fit their box. */
function termsSize(terms: string[]) {
  const height = G.pageHeight - 2 * G.margin - G.footerGap - G.footer - 19 - 2;
  for (let size = 11.5; size > 6; size -= 0.5) {
    const em = size * 0.3528;
    const used = terms.reduce((sum, term) => sum + Math.ceil(term.length * em * (isUrdu(term) ? 0.46 : 0.53) / 134) * em * (isUrdu(term) ? 1.95 : 1.4) + Math.min(4, size * 0.35), 0);
    if (used <= height) return size;
  }
  return 6;
}

export function priceListFileName(list: PrintablePriceList, lang: PriceListLanguage = 'en') {
  return ('GMS-price-list-' + list.dateLabel + '-' + (lang === 'ur' ? 'Urdu' : 'English')).replace(/[^a-zA-Z0-9-]+/g, '-') + '.pdf';
}

/** A whole document for the print preview frame. */
export function priceListPaperHtml(list: PrintablePriceList, lang: PriceListLanguage = 'en', origin = '') {
  return `<!doctype html><html lang="${lang}" dir="${lang === 'ur' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escape(priceListFileName(list, lang).slice(0, -4))}</title>
    <style>body { margin: 0; background: #fff; }${priceListStyles(lang, origin)}</style></head>
    <body class="pl-sheet">${priceListPagesMarkup(list, lang)}</body></html>`;
}

const embed = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
};

/** Where each link sits on its page, in millimetres, measured on the real layout. */
async function linkAreas(list: PrintablePriceList, lang: PriceListLanguage) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${G.pageWidth + 10}mm;height:${G.pageHeight}mm;border:0;visibility:hidden`;
  const loaded = new Promise(done => { frame.onload = done; });
  frame.srcdoc = priceListPaperHtml(list, lang, location.origin);
  document.body.append(frame);
  try {
    await loaded;
    const doc = frame.contentDocument!;
    await doc.fonts.ready;
    const mm = 25.4 / 96;
    return [...doc.querySelectorAll('.pl-page')].map(page => {
      const origin = page.getBoundingClientRect();
      return [...page.querySelectorAll<HTMLAnchorElement>('a[href]')].flatMap(link => [...link.getClientRects()].map(box => ({
        url: link.getAttribute('href')!, x: (box.left - origin.left) * mm, y: (box.top - origin.top) * mm, width: box.width * mm, height: box.height * mm })));
    });
  } finally {
    frame.remove();
  }
}

/**
 * Draws each page as the browser itself lays it out (through an SVG picture, so Urdu joins and reads right
 * to left exactly as in print), lays the clickable links over it and saves the pages as one A4 landscape PDF.
 */
export async function priceListPdfFile(list: PrintablePriceList, lang: PriceListLanguage = 'en', scale = 3): Promise<File> {
  const [{ jsPDF }, font, latin, areas] = await Promise.all([import('jspdf'), embed(PRICE_LIST_FONT_URL), embed(PRICE_LIST_LATIN_FONT_URL), linkAreas(list, lang)]);
  const width = Math.round(G.pageWidth * 96 / 25.4);
  const height = Math.round(G.pageHeight * 96 / 25.4);
  const css = priceListStyles(lang).replace(PRICE_LIST_FONT_URL, font).replace(PRICE_LIST_LATIN_FONT_URL, latin);
  const parsed = new DOMParser().parseFromString('<div>' + priceListPagesMarkup(list, lang) + '</div>', 'text/html');
  const pages = [...parsed.querySelectorAll<HTMLElement>('.pl-page')];
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true });
  pdf.setProperties({ title: list.heading + ' ' + list.dateLabel, author: list.company.name });
  for (const [index, page] of pages.entries()) {
    const wrapper = parsed.createElement('div');
    wrapper.className = 'pl-sheet';
    const style = parsed.createElement('style');
    style.textContent = css;
    wrapper.append(style, page);
    const xhtml = new XMLSerializer().serializeToString(wrapper);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}">`
      + `<foreignObject x="0" y="0" width="${width}" height="${height}">${xhtml}</foreignObject></svg>`;
    const image = new Image();
    image.decoding = 'sync';
    await new Promise<void>((done, fail) => {
      image.onload = () => done();
      image.onerror = () => fail(new Error('The page could not be drawn.'));
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (index) pdf.addPage('a4', 'landscape');
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, G.pageWidth, G.pageHeight, undefined, 'FAST');
    for (const area of areas[index] ?? []) pdf.link(area.x, area.y, area.width, area.height, { url: area.url });
  }
  return new File([pdf.output('blob')], priceListFileName(list, lang), { type: 'application/pdf' });
}
