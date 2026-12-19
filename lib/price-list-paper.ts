import { PRICE_LIST_GEOMETRY as G, layoutPriceList, type PriceList, type PriceListColumn, type PriceListInput, type PriceListLanguage } from './price-lists';

/**
 * The printed price list: A4 landscape pages with the logo banner, product sections in boxed columns with
 * red headings, and a back page with the company panel and the terms. English pages read left to right;
 * Urdu pages read right to left, with Urdu headings, descriptions and terms.
 */

export type PrintablePriceList = PriceListInput & Partial<Pick<PriceList, 'number'>>;

export const PRICE_LIST_FONT_URL = '/fonts/noto-nastaliq-urdu-arabic.woff2';
export const PRICE_LIST_LOGO_URL = '/price-list/gms-logo.png';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: string) => value.replace(/[&<>"']/g, character => entities[character]);

const columnWidth = (G.pageWidth - 2 * G.margin - (G.columns - 1) * G.gap) / G.columns;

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

export function priceListStyles(lang: PriceListLanguage = 'en', origin = '') {
  const ur = lang === 'ur';
  return `
  @font-face { font-family: 'GMS Urdu'; src: url('${origin}${PRICE_LIST_FONT_URL}') format('woff2'); font-display: block; }
  @font-face { font-family: 'GMS Sans'; src: url('${origin}${PRICE_LIST_LATIN_FONT_URL}') format('woff2'); font-weight: 100 900; font-display: block; }
  .pl-sheet, .pl-sheet * { box-sizing: border-box; }
  .pl-sheet { margin: 0; color: ${INK}; font-family: 'GMS Sans', Arial, Helvetica, sans-serif; -webkit-font-smoothing: antialiased; }
  .pl-page { position: relative; width: ${G.pageWidth}mm; height: ${G.pageHeight}mm; padding: ${G.margin}mm; background: #fff; overflow: hidden;
    direction: ${ur ? 'rtl' : 'ltr'}; break-after: page; page-break-after: always; }
  .pl-page:last-child { break-after: auto; page-break-after: auto; }
  .pl-row { display: flex; gap: ${G.gap}mm; height: ${G.pageHeight - 2 * G.margin}mm; }
  .pl-banner + .pl-row { height: ${G.pageHeight - 2 * G.margin - G.banner - G.bannerGap}mm; }
  .pl-urdu { font-family: 'GMS Urdu', 'Noto Nastaliq Urdu', serif; direction: rtl; font-weight: 400; }
  .pl-ltr { direction: ltr; unicode-bidi: isolate; }

  /* Banner on product pages */
  .pl-banner { height: ${G.banner}mm; margin-bottom: ${G.bannerGap}mm; display: flex; align-items: center; gap: 4mm; padding-bottom: 1.6mm; border-bottom: 0.6mm solid ${RED}; }
  .pl-banner img { height: ${G.banner - 2.4}mm; width: auto; flex: none; }
  .pl-banner-co { flex: 1 1 auto; min-width: 0; direction: ltr; text-align: ${ur ? 'right' : 'left'}; }
  .pl-banner-co strong { display: block; font-size: 15pt; font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; }
  .pl-banner-co span { display: block; margin-top: 1.2mm; font-size: 7.6pt; font-weight: 500; color: #52525b; }
  .pl-banner-title { flex: none; direction: ltr; display: flex; flex-direction: column; align-items: ${ur ? 'flex-start' : 'flex-end'}; gap: 1.2mm; }
  .pl-banner-title strong { font-size: 12.5pt; font-weight: 800; letter-spacing: 0.08em; line-height: 1; }
  .pl-pill { display: inline-block; background: ${RED}; color: #fff; font-weight: 800; font-size: 10.5pt; letter-spacing: 0.02em; line-height: 1; padding: 1.3mm 3.2mm; border-radius: 1.2mm; }

  /* Product sections */
  .pl-col { width: ${columnWidth}mm; flex: 0 0 ${columnWidth}mm; display: flex; flex-direction: column; gap: ${G.sectionGap}mm; }
  .pl-sec { border: 0.35mm solid ${INK}; border-radius: 1mm; overflow: hidden; }
  .pl-head { height: ${G.header}mm; display: flex; flex-direction: column; }
  .pl-title { height: 9mm; flex: none; background: ${RED}; color: #fff; display: flex; align-items: center; justify-content: center; gap: 1.5mm;
    padding: 0 2mm; white-space: nowrap; overflow: hidden; ${ur ? 'font-size: 11pt; line-height: 2; padding-bottom: 1.4mm;' : 'font-size: 10pt; font-weight: 800; letter-spacing: 0.01em; line-height: 1;'} }
  .pl-cont { font-family: 'GMS Sans', Arial, sans-serif; font-size: 6.2pt; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; opacity: .85; }
  .pl-sub { flex: 1; display: flex; align-items: center; justify-content: center; background: #fdf2f3; color: #1d3f9a; font-size: 7.8pt; font-weight: 700; letter-spacing: 0.02em; border-bottom: 0.3mm solid ${INK}; direction: ltr; }
  .pl-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .pl-table th, .pl-table td { padding: 0 1.2mm; vertical-align: middle; white-space: nowrap; overflow: hidden; }
  .pl-table th + th, .pl-table td + td { border-${ur ? 'right' : 'left'}: 0.2mm solid #d4d4d8; }
  .pl-table th { height: ${G.tableHead}mm; background: #f4f4f5; color: #3f3f46; text-align: center; border-bottom: 0.3mm solid ${INK};
    ${ur ? 'font-family: \'GMS Urdu\', serif; font-weight: 400; font-size: 7.8pt; line-height: 1.2;' : 'font-size: 5.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; line-height: 1;'} }
  .pl-table td { height: ${G.row}mm; border-top: 0.2mm solid #e4e4e7; line-height: 1; text-align: center; }
  .pl-table tbody tr:first-child td { border-top: 0; }
  .pl-table tbody tr:nth-child(even) td { background: #fafafa; }
  .pl-table td.pl-desc { text-align: ${ur ? 'right' : 'left'}; ${ur ? 'font-family: \'GMS Urdu\', serif; font-size: 7.8pt;' : 'font-size: 6.3pt; font-weight: 500; padding: 0 1mm;'} }
  .pl-table td.pl-model { font-size: 5.9pt; font-weight: 700; padding: 0 0.5mm; direction: ltr; }
  .pl-table td.pl-size { font-size: 5.7pt; font-weight: 500; color: #52525b; padding: 0 0.4mm; direction: ltr; }
  .pl-table td.pl-price { font-size: 7.2pt; font-weight: 800; direction: ltr; text-align: ${ur ? 'center' : 'right'}; padding: 0 1.4mm; font-feature-settings: 'tnum' 1; }
  .pl-table td.pl-price.pl-none { color: #a1a1aa; font-weight: 500; }
  .pl-table col.c-desc { width: 33%; } .pl-table col.c-model { width: 25%; } .pl-table col.c-size { width: 24%; } .pl-table col.c-price { width: 18%; }
  .pl-no-model col.c-desc { width: 50%; } .pl-no-model col.c-size { width: 30%; } .pl-no-model col.c-price { width: 20%; }
  .pl-table td.pl-tight { font-size: 5.5pt; letter-spacing: -0.01em; }

  /* Back page */
  .pl-terms { width: ${columnWidth + 8}mm; flex: 0 0 ${columnWidth + 8}mm; display: flex; flex-direction: column; }
  .pl-terms.pl-wide { width: 118mm; flex-basis: 118mm; }
  .pl-terms h2 { margin: 0 0 1mm; background: ${RED}; color: #fff; text-align: center; border-radius: 1mm;
    ${ur ? 'font-family: \'GMS Urdu\', serif; font-size: 12pt; font-weight: 400; line-height: 2; padding: 0 0 1.4mm;' : 'font-size: 10pt; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; padding: 2.6mm 0;'} }
  .pl-terms ol { list-style: none; margin: 0; padding: 0; counter-reset: term; }
  .pl-terms li { counter-increment: term; display: flex; gap: 2.2mm; align-items: baseline; border-bottom: 0.25mm dashed #a1a1aa;
    ${ur ? 'padding: 1.2mm 0.5mm 2mm; font-size: 8.6pt; line-height: 2;' : 'padding: 2.2mm 0.5mm; font-size: 8pt; line-height: 1.45; color: #27272a;'} }
  .pl-terms li::before { content: counter(term); flex: none; min-width: 4.2mm; height: 4.2mm; border-radius: 50%; background: #fdf2f3; color: ${RED}; font-family: 'GMS Sans', Arial, sans-serif;
    font-size: 6.4pt; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; line-height: 1; direction: ltr; ${ur ? 'transform: translateY(-1mm);' : ''} }
  .pl-terms li span { flex: 1; min-width: 0; }
  .pl-brand { flex: 1 1 auto; direction: ltr; display: flex; flex-direction: column; align-items: center; padding: 6mm 4mm 0; }
  .pl-logo { display: block; height: 70mm; width: auto; margin: 2mm auto 7mm; object-fit: contain; }
  .pl-heading { text-align: center; font-size: 15pt; font-weight: 800; letter-spacing: 0.1em; margin: 0 0 2.5mm; }
  .pl-brand .pl-pill { font-size: 16pt; padding: 2mm 6mm; border-radius: 1.6mm; }
  .pl-effective { margin: 2.2mm 0 0; font-size: 8pt; font-weight: 500; color: #52525b; }
  .pl-company { align-self: stretch; margin-top: auto; padding: 4mm 0 2mm; border-top: 0.6mm solid ${RED}; }
  .pl-company strong { display: block; font-size: 14pt; font-weight: 800; letter-spacing: -0.01em; margin-bottom: 2.5mm; }
  .pl-company dl { display: grid; grid-template-columns: 16mm 1fr; gap: 1.6mm 3mm; margin: 0; }
  .pl-company dt { font-size: 6.4pt; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #71717a; padding-top: 0.5mm; }
  .pl-company dd { margin: 0; font-size: 8.6pt; font-weight: 600; }
  .pl-foot { position: absolute; bottom: 2.4mm; left: ${G.margin}mm; right: ${G.margin}mm; display: flex; justify-content: space-between; direction: ltr;
    font-size: 6.2pt; font-weight: 500; color: #71717a; }
  @page { size: A4 landscape; margin: 0; }
  @media print { html, body { margin: 0; } .pl-page { box-shadow: none !important; } }
  `;
}

const price = (value: number | null) => value === null ? '—' : value.toLocaleString('en-US');

function columnMarkup(list: PrintablePriceList, column: PriceListColumn, lang: PriceListLanguage) {
  const label = LABELS[lang];
  const ur = lang === 'ur' ? ' pl-urdu' : '';
  return `<div class="pl-col">${column.map(placed => {
    const section = list.sections[placed.section];
    const rows = section.rows.slice(placed.from, placed.to);
    // Sections whose rows carry no model numbers print without that column, giving the names more room.
    const models = section.rows.some(row => row.model);
    return `<section class="pl-sec">
      <header class="pl-head"><div class="pl-title${ur}">${escape(sectionTitle(section, lang))}${placed.continued ? `<span class="pl-cont">${label.continued}</span>` : ''}</div>
        <div class="pl-sub">${escape(section.subtitle)}</div></header>
      <table class="pl-table${models ? '' : ' pl-no-model'}"><colgroup><col class="c-desc">${models ? '<col class="c-model">' : ''}<col class="c-size"><col class="c-price"></colgroup>
        <thead><tr><th>${label.description}</th>${models ? `<th>${label.model}</th>` : ''}<th>${label.size}</th><th>${label.price}</th></tr></thead>
        <tbody>${rows.map(row => `<tr><td class="pl-desc${lang === 'en' && rowDescription(row, lang).length > (models ? 18 : 26) ? ' pl-tight' : ''}">${escape(rowDescription(row, lang))}</td>`
          + (models ? `<td class="pl-model${row.model.length > 13 ? ' pl-tight' : ''}">${escape(row.model)}</td>` : '')
          + `<td class="pl-size">${escape(row.size)}</td><td class="pl-price${row.price === null ? ' pl-none' : ''}">${price(row.price)}</td></tr>`).join('')}</tbody>
      </table></section>`;
  }).join('')}</div>`;
}

const longDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return year && month && day ? new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
};

/** The pages as HTML elements (without <html>), for the preview, printing and the PDF. */
export function priceListPagesMarkup(list: PrintablePriceList, lang: PriceListLanguage = 'en', origin = '') {
  const pages = layoutPriceList(list);
  const links = list.company.links.split('\n').filter(Boolean);
  const logo = `${origin}${PRICE_LIST_LOGO_URL}`;
  const effective = longDate(list.effectiveDate);
  const footer = (index: number) => `<footer class="pl-foot"><span>${escape([list.number, list.company.name, effective && 'Prices effective ' + effective].filter(Boolean).join('  ·  '))}</span>`
    + `<span>Prices in Pakistani rupees  ·  Page ${index + 1} of ${pages.length}</span></footer>`;
  const banner = `<header class="pl-banner"><img src="${logo}" alt="GMS">
    <div class="pl-banner-co"><strong>${escape(list.company.name)}</strong><span>${escape([list.company.address, list.company.contact].filter(Boolean).join('   ·   '))}</span></div>
    <div class="pl-banner-title"><strong>${escape(list.heading)}</strong><span class="pl-pill">${escape(list.dateLabel)}</span></div></header>`;
  const terms = list.terms.map(term => termText(term, lang)).filter(Boolean);
  return pages.map((page, index) => {
    if (page.kind === 'products') return `<div class="pl-page">${banner}<div class="pl-row">${page.columns.map(column => columnMarkup(list, column, lang)).join('')}</div>${footer(index)}</div>`;
    return `<div class="pl-page"><div class="pl-row">
      ${page.columns[0].length ? columnMarkup(list, page.columns[0], lang) : ''}
      ${terms.length ? `<div class="pl-terms${page.columns[0].length ? '' : ' pl-wide'}"><h2>${LABELS[lang].terms}</h2><ol>${terms.map(term =>
        `<li class="${lang === 'ur' && /[\u0600-\u06FF]/.test(term) ? 'pl-urdu' : 'pl-ltr'}"><span>${escape(term)}</span></li>`).join('')}</ol></div>` : ''}
      <div class="pl-brand">
        <img class="pl-logo" src="${logo}" alt="GMS Fans &amp; Home Appliances">
        <p class="pl-heading">${escape(list.heading)}</p>
        <span class="pl-pill">${escape(list.dateLabel)}</span>
        ${effective ? `<p class="pl-effective">Prices effective from ${escape(effective)}</p>` : ''}
        <div class="pl-company">
          <strong>${escape(list.company.name)}</strong>
          <dl>
            ${list.company.address ? `<dt>Address</dt><dd>${escape(list.company.address)}</dd>` : ''}
            ${list.company.contact ? `<dt>Phone</dt><dd>${escape(list.company.contact)}</dd>` : ''}
            ${links.length ? `<dt>Online</dt><dd>${links.map(escape).join('   ·   ')}</dd>` : ''}
          </dl>
        </div>
      </div></div>${footer(index)}
    </div>`;
  }).join('');
}

export function priceListFileName(list: PrintablePriceList, lang: PriceListLanguage = 'en') {
  return ('GMS-price-list-' + list.dateLabel + '-' + (lang === 'ur' ? 'Urdu' : 'English')).replace(/[^a-zA-Z0-9-]+/g, '-') + '.pdf';
}

/** A whole document for the print preview frame. */
export function priceListPaperHtml(list: PrintablePriceList, lang: PriceListLanguage = 'en', origin = '') {
  return `<!doctype html><html lang="${lang}" dir="${lang === 'ur' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escape(priceListFileName(list, lang).slice(0, -4))}</title>
    <style>body { margin: 0; background: #fff; }${priceListStyles(lang, origin)}</style></head>
    <body class="pl-sheet">${priceListPagesMarkup(list, lang, origin)}</body></html>`;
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

/**
 * Draws each page as the browser itself lays it out (through an SVG picture, so Urdu joins and reads right
 * to left exactly as in print) and saves the pages as one A4 landscape PDF.
 */
export async function priceListPdfFile(list: PrintablePriceList, lang: PriceListLanguage = 'en', scale = 3): Promise<File> {
  const [{ jsPDF }, font, latin, logo] = await Promise.all([import('jspdf'), embed(PRICE_LIST_FONT_URL), embed(PRICE_LIST_LATIN_FONT_URL), embed(PRICE_LIST_LOGO_URL)]);
  const width = Math.round(G.pageWidth * 96 / 25.4);
  const height = Math.round(G.pageHeight * 96 / 25.4);
  const css = priceListStyles(lang).replace(PRICE_LIST_FONT_URL, font).replace(PRICE_LIST_LATIN_FONT_URL, latin);
  const parsed = new DOMParser().parseFromString('<div>' + priceListPagesMarkup(list, lang).split(PRICE_LIST_LOGO_URL).join(logo) + '</div>', 'text/html');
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
  }
  return new File([pdf.output('blob')], priceListFileName(list, lang), { type: 'application/pdf' });
}
