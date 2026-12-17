import { PRICE_LIST_GEOMETRY as G, layoutPriceList, type PriceList, type PriceListColumn, type PriceListInput } from './price-lists';

/**
 * The printed price list: A4 landscape pages read right to left, product sections in boxed columns with
 * red Urdu headings, and a back page with the company panel and the terms (شرائط و ضوابط).
 */

export type PrintablePriceList = PriceListInput & Partial<Pick<PriceList, 'number'>>;

export const PRICE_LIST_FONT_URL = '/fonts/noto-nastaliq-urdu-arabic.woff2';
export const PRICE_LIST_LOGO_URL = '/price-list/gms-logo.png';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: string) => value.replace(/[&<>"']/g, character => entities[character]);

const columnWidth = (G.pageWidth - 2 * G.margin - (G.columns - 1) * G.gap) / G.columns;

export function priceListStyles(origin = '') {
  return `
  @font-face { font-family: 'GMS Urdu'; src: url('${origin}${PRICE_LIST_FONT_URL}') format('woff2'); font-display: block; }
  .pl-sheet, .pl-sheet * { box-sizing: border-box; }
  .pl-sheet { margin: 0; color: #111; font-family: Arial, Helvetica, sans-serif; }
  .pl-page { position: relative; width: ${G.pageWidth}mm; height: ${G.pageHeight}mm; padding: ${G.margin}mm; background: #fff; overflow: hidden;
    display: flex; direction: rtl; gap: ${G.gap}mm; break-after: page; page-break-after: always; }
  .pl-page:last-child { break-after: auto; page-break-after: auto; }
  .pl-col { width: ${columnWidth}mm; flex: 0 0 ${columnWidth}mm; display: flex; flex-direction: column; gap: ${G.sectionGap}mm; }
  .pl-urdu { font-family: 'GMS Urdu', 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif; direction: rtl; }
  .pl-latin { font-family: Arial, Helvetica, sans-serif; font-weight: 700; direction: ltr; unicode-bidi: isolate; }
  .pl-head { height: ${G.header}mm; border: 0.45mm solid #111; border-bottom: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .pl-title { color: #d7191f; font-size: 11pt; line-height: 1.5; white-space: nowrap; overflow-x: clip; max-width: 100%; padding: 0 2mm 2.4mm; }
  .pl-sub { color: #1d3f9a; font-size: 8.6pt; line-height: 1.1; }
  .pl-cont { color: #555; font-size: 8pt; }
  .pl-table { width: 100%; border-collapse: collapse; table-layout: fixed; direction: rtl; }
  .pl-table th, .pl-table td { border: 0.3mm solid #111; padding: 0 1.2mm; text-align: center; vertical-align: middle; white-space: nowrap; overflow-x: clip; }
  .pl-table th { height: ${G.tableHead}mm; font-weight: 400; font-size: 8pt; line-height: 1; background: #fff; }
  .pl-table td { height: ${G.row}mm; font-size: 6.4pt; line-height: 1; }
  .pl-table td.pl-desc { text-align: right; font-size: 7.6pt; }
  .pl-table td.pl-price { font-size: 7.4pt; }
  .pl-table col.c-desc { width: 32%; } .pl-table col.c-model { width: 27%; } .pl-table col.c-size { width: 25%; } .pl-table col.c-price { width: 16%; }
  .pl-table td.pl-model { font-size: 6.2pt; padding: 0 0.6mm; }
  .pl-terms { width: ${columnWidth + 6}mm; flex: 0 0 ${columnWidth + 6}mm; display: flex; flex-direction: column; }
  .pl-terms.pl-wide { width: 112mm; flex-basis: 112mm; }
  .pl-terms h2 { margin: 0 auto 1.5mm; padding: 0.8mm 5mm 1.8mm; border: 0.45mm solid #111; font-size: 11pt; font-weight: 400; line-height: 1.6; }
  .pl-terms ol { list-style: none; margin: 0; padding: 0; }
  .pl-terms li { padding: 1.2mm 0.5mm 2mm; border-bottom: 0.3mm dashed #111; font-size: 8.4pt; line-height: 2; text-align: right; }
  .pl-brand { flex: 1 1 auto; direction: ltr; display: flex; flex-direction: column; padding: 4mm 3mm 0; }
  .pl-logo { display: block; height: 72mm; width: auto; margin: 4mm auto 6mm; object-fit: contain; }
  .pl-heading { text-align: center; font-size: 12pt; font-weight: 700; letter-spacing: .02em; margin: 0; }
  .pl-date { text-align: center; color: #d7191f; font-size: 18pt; font-weight: 700; margin: 1mm 0 0; }
  .pl-company { margin-top: auto; padding-bottom: 2mm; }
  .pl-company strong { display: block; font-size: 13pt; margin-bottom: 2.5mm; }
  .pl-company p { margin: 0 0 2mm; font-size: 9pt; font-weight: 700; }
  .pl-company .pl-links { display: flex; flex-wrap: wrap; gap: 1mm 8mm; }
  .pl-company .pl-links span { text-decoration: underline; }
  .pl-number { position: absolute; bottom: 2.2mm; left: ${G.margin}mm; font-size: 6.5pt; color: #888; direction: ltr; }
  @page { size: A4 landscape; margin: 0; }
  @media print { html, body { margin: 0; } .pl-page { box-shadow: none !important; } }
  `;
}

const price = (value: number | null) => value === null ? '—' : String(value);

function columnMarkup(list: PrintablePriceList, column: PriceListColumn) {
  return `<div class="pl-col">${column.map(placed => {
    const section = list.sections[placed.section];
    const rows = section.rows.slice(placed.from, placed.to);
    return `<section>
      <header class="pl-head"><div class="pl-title pl-urdu">${escape(section.title)}${placed.continued ? ' <span class="pl-cont">(جاری)</span>' : ''}</div>
        ${section.subtitle ? `<div class="pl-sub pl-latin">${escape(section.subtitle)}</div>` : ''}</header>
      <table class="pl-table"><colgroup><col class="c-desc"><col class="c-model"><col class="c-size"><col class="c-price"></colgroup>
        <thead><tr><th class="pl-urdu">تفصیل</th><th class="pl-urdu">ماڈل نمبر</th><th class="pl-urdu">سائز</th><th class="pl-urdu">قیمت</th></tr></thead>
        <tbody>${rows.map(row => `<tr><td class="pl-desc pl-urdu">${escape(row.description)}</td><td class="pl-model pl-latin">${escape(row.model)}</td>`
          + `<td class="pl-latin">${escape(row.size)}</td><td class="pl-price pl-latin">${price(row.price)}</td></tr>`).join('')}</tbody>
      </table></section>`;
  }).join('')}</div>`;
}

/** The pages as HTML elements (without <html>), for the preview, printing and the PDF. */
export function priceListPagesMarkup(list: PrintablePriceList, origin = '') {
  const pages = layoutPriceList(list);
  const number = list.number ? `<span class="pl-number">${escape(list.number)} · ${escape(list.dateLabel)}</span>` : '';
  const links = list.company.links.split('\n').filter(Boolean);
  return pages.map(page => {
    if (page.kind === 'products') return `<div class="pl-page">${page.columns.map(column => columnMarkup(list, column)).join('')}${number}</div>`;
    return `<div class="pl-page">
      ${page.columns[0].length ? columnMarkup(list, page.columns[0]) : ''}
      ${list.terms.length ? `<div class="pl-terms pl-urdu${page.columns[0].length ? '' : ' pl-wide'}"><h2>شرائط و ضوابط</h2><ol>${list.terms.map(term => `<li>${escape(term)}</li>`).join('')}</ol></div>` : ''}
      <div class="pl-brand">
        <img class="pl-logo" src="${origin}${PRICE_LIST_LOGO_URL}" alt="GMS Fans &amp; Home Appliances">
        <p class="pl-heading">${escape(list.heading)}</p>
        <p class="pl-date">${escape(list.dateLabel)}</p>
        <div class="pl-company">
          <strong>${escape(list.company.name)}</strong>
          ${list.company.address ? `<p>${escape(list.company.address)}</p>` : ''}
          ${list.company.contact ? `<p>CONTACT: ${escape(list.company.contact)}</p>` : ''}
          ${links.length ? `<p class="pl-links">${links.map(link => `<span>${escape(link)}</span>`).join('')}</p>` : ''}
        </div>
      </div>${number}
    </div>`;
  }).join('');
}

export function priceListFileName(list: PrintablePriceList) {
  return ('GMS-price-list-' + list.dateLabel).replace(/[^a-zA-Z0-9-]+/g, '-') + '.pdf';
}

/** A whole document for the print preview frame. */
export function priceListPaperHtml(list: PrintablePriceList, origin = '') {
  return `<!doctype html><html lang="ur" dir="rtl"><head><meta charset="utf-8"><title>${escape(priceListFileName(list).slice(0, -4))}</title>
    <style>body { margin: 0; background: #fff; }${priceListStyles(origin)}</style></head>
    <body class="pl-sheet">${priceListPagesMarkup(list, origin)}</body></html>`;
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
export async function priceListPdfFile(list: PrintablePriceList, scale = 3): Promise<File> {
  const [{ jsPDF }, font, logo] = await Promise.all([import('jspdf'), embed(PRICE_LIST_FONT_URL), embed(PRICE_LIST_LOGO_URL)]);
  const width = Math.round(G.pageWidth * 96 / 25.4);
  const height = Math.round(G.pageHeight * 96 / 25.4);
  const css = priceListStyles().replace(PRICE_LIST_FONT_URL, font);
  const parsed = new DOMParser().parseFromString('<div>' + priceListPagesMarkup(list).split(PRICE_LIST_LOGO_URL).join(logo) + '</div>', 'text/html');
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
  return new File([pdf.output('blob')], priceListFileName(list), { type: 'application/pdf' });
}
