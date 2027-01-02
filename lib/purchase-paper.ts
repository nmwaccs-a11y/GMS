import type { PurchaseDocument } from '@/lib/print-purchase';
import { MAKER_CONTACT, MAKER_LINE, OAKDUO_LOGO, oakduoWidth } from '@/lib/maker-credit';

type CompanyHeader = { name: string; address: string };

const sheetStyles = `
  .gms-paper, .gms-paper * { box-sizing: border-box; }
  .gms-paper { width: 100%; margin: 0; padding: 32px; background: #fff; color: #17171b; font: 14px/1.45 Arial, Helvetica, sans-serif; overflow-wrap: break-word; }
  .gms-paper h1, .gms-paper h2, .gms-paper p, .gms-paper dl, .gms-paper dd { margin: 0; }
  .gms-paper h1, .gms-paper h2 { font-size: 20px; font-weight: 700; line-height: 1.2; }
  .gms-paper .paper-head { display: table; width: 100%; table-layout: fixed; padding: 0 0 20px; border-bottom: 2px solid #27272a; }
  .gms-paper .paper-head > div { display: table-cell; width: 58%; padding-right: 16px; vertical-align: top; }
  .gms-paper .paper-head > div + div { width: 42%; padding: 0; text-align: right; }
  .gms-paper .paper-head p { margin-top: 5px; }
  .gms-paper .paper-label { color: #52525b; font-size: 10px; font-weight: bold; letter-spacing: .05em; text-transform: uppercase; }
  .gms-paper .paper-muted { color: #52525b; font-size: 12px; }
  .gms-paper .paper-party { margin: 18px 0 14px; }
  .gms-paper .paper-party strong { display: block; margin: 2px 0; }
  .gms-paper .paper-meta { margin: 0 0 16px; }
  .gms-paper .paper-meta > div { display: inline-block; width: 33.33%; padding: 0 12px 10px 0; vertical-align: top; }
  .gms-paper .paper-meta dd { margin-top: 3px; }
  .gms-paper .paper-lines { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .gms-paper .paper-lines th, .gms-paper .paper-lines td { padding: 10px 6px; border-bottom: 1px solid #dedee3; vertical-align: top; text-align: right; font-variant-numeric: tabular-nums; }
  .gms-paper .paper-lines th { background: #f5f5f7; border-bottom-color: #27272a; }
  .gms-paper .paper-lines th:first-child, .gms-paper .paper-lines td:first-child { width: 46%; padding-left: 10px; text-align: left; }
  .gms-paper .paper-lines td:last-child, .gms-paper .paper-lines th:last-child { padding-right: 10px; }
  .gms-paper .paper-lines th:nth-child(2) { width: 14%; }
  .gms-paper .paper-lines th:nth-child(3), .gms-paper .paper-lines th:nth-child(4) { width: 20%; }
  .gms-paper .paper-lines small { display: block; margin-top: 3px; }
  .gms-paper .paper-totals { margin: 18px 0 0 auto; max-width: 320px; }
  .gms-paper .paper-totals > div { display: table; width: 100%; table-layout: fixed; padding: 5px 0; }
  .gms-paper .paper-totals dt, .gms-paper .paper-totals dd { display: table-cell; vertical-align: top; }
  .gms-paper .paper-totals dd { width: 44%; text-align: right; font-variant-numeric: tabular-nums; }
  .gms-paper .paper-totals .paper-total { margin-top: 5px; padding: 9px 0; border-top: 1px solid #27272a; font-weight: bold; }
  .gms-paper .paper-account { display: table; width: 100%; table-layout: fixed; margin: 20px 0 0; border: 1px solid #27272a; }
  .gms-paper .paper-account > div { display: table-cell; padding: 10px; border-left: 1px solid #dedee3; vertical-align: top; }
  .gms-paper .paper-account > div:first-child { border-left: 0; }
  .gms-paper .paper-account > div:last-child { background: #f5f5f7; border-left-color: #27272a; }
  .gms-paper .paper-account dd { margin-top: 5px; font-size: 15px; font-variant-numeric: tabular-nums; }
  .gms-paper .paper-account > div:last-child dt { color: #17171b; }
  .gms-paper .paper-account > div:last-child dd { font-weight: bold; }
  .gms-paper .paper-footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #dedee3; }
  .gms-paper .paper-note { white-space: pre-wrap; margin-top: 5px; }
  .gms-paper .paper-signature { margin-top: 32px; margin-left: auto; max-width: 180px; padding-top: 5px; border-top: 1px solid #8c8c94; text-align: center; }
  .gms-paper .paper-maker { display: flex; align-items: center; justify-content: flex-end; gap: 7px; margin: 24px 0 0; padding-top: 8px; border-top: 1px solid #dedee3; color: #52525b; font: 10px/1 Arial, Helvetica, sans-serif; }
  .gms-paper .paper-maker svg { display: block; width: auto; height: 18px; }
  @media screen and (max-width: 500px) {
    .gms-paper { padding: 16px; font-size: 12px; }
    .gms-paper h1, .gms-paper h2 { font-size: 16px; }
    .gms-paper .paper-meta > div { width: 50%; }
    .gms-paper .paper-lines th, .gms-paper .paper-lines td { padding-left: 3px; padding-right: 3px; }
    .gms-paper .paper-account > div { padding: 8px 6px; }
    .gms-paper .paper-account dd { font-size: 12px; }
  }
  @media print {
    @page { size: A4; margin: 14mm; }
    /* The credit sits at the foot of every page; the repeating table footer keeps the document clear of it. */
    .gms-paper { display: table; padding: 0; }
    .gms-paper::after { content: ''; display: table-footer-group; height: 12mm; break-inside: avoid; }
    .gms-paper .paper-maker { position: fixed; right: 0; bottom: 0; left: 0; margin: 0; background: #fff; }
    .gms-paper tr, .gms-paper .paper-head, .gms-paper .paper-totals, .gms-paper .paper-account, .gms-paper .paper-signature { break-inside: avoid; }
  }
`;

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => entities[character]);

const previewStyles = `
  @media screen {
    html { overflow: hidden; }
    .gms-paper { padding: 20px; }
    .gms-paper .paper-head { padding-bottom: 12px; }
    .gms-paper .paper-party { margin: 11px 0 8px; }
    .gms-paper .paper-meta { margin-bottom: 8px; }
    .gms-paper .paper-meta > div { padding-bottom: 6px; }
    .gms-paper .paper-lines th, .gms-paper .paper-lines td { padding-top: 7px; padding-bottom: 7px; }
    .gms-paper .paper-totals { margin-top: 10px; }
    .gms-paper .paper-footer { margin-top: 14px; padding-top: 10px; }
    .gms-paper .paper-signature { margin-top: 18px; }
  }
  @media screen and (max-width: 500px) {
    .gms-paper { padding: 12px; }
  }
`;

export function purchaseFileName(record: PurchaseDocument) {
  return (record.title + '-' + record.reference).replace(/[^a-zA-Z0-9-]+/g, '-') + '.pdf';
}

const MAKER = `<p class="paper-maker">${MAKER_LINE} ${OAKDUO_LOGO} <span>${MAKER_CONTACT}</span></p>`;

function paperMarkup(record: PurchaseDocument, company: CompanyHeader, maker = MAKER) {
  const { title, reference, date, supplier, details, breakdown, total, account, note, signature, partyLabel = 'Supplier', itemLabel = 'Material' } = record;
  const columns = record.columns ?? [itemLabel, 'Quantity', 'Unit price', 'Amount'];
  const lines = 'lines' in record ? record.lines : [record.line];
  return `<article class="gms-paper">
    <header class="paper-head">
      <div><h2>${escape(company.name)}</h2><p class="paper-muted">${escape(company.address)}</p></div>
      <div><h1>${escape(title)}</h1><p><strong>${escape(reference)}</strong></p><p class="paper-muted">${escape(date)}</p></div>
    </header>
    <section class="paper-party">
      <p class="paper-label">${escape(partyLabel)}</p><strong>${escape(supplier?.name ?? '—')}</strong>
      ${supplier ? `<p class="paper-muted">${escape([supplier.code, supplier.city].filter(Boolean).join(' · '))}</p>` : ''}
    </section>
    <dl class="paper-meta">${details.map(({ label, value }) =>
      `<div><dt class="paper-label">${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    <table class="paper-lines">
      <thead><tr>${columns.map(column => `<th scope="col" class="paper-label">${escape(column)}</th>`).join('')}</tr></thead>
      <tbody>${lines.map(line => `<tr><td><strong>${escape(line.material)}</strong>${line.sku ? `<small class="paper-muted">${escape(line.sku)}</small>` : ''}${line.detail ? `<small class="paper-muted">${escape(line.detail)}</small>` : ''}</td>
        <td>${escape(line.quantity)}</td><td>${escape(line.rate)}</td><td>${escape(line.amount)}</td></tr>`).join('')}</tbody>
    </table>
    <dl class="paper-totals">${(breakdown ?? []).map(({ label, value }) =>
      `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}
      <div class="paper-total"><dt>${escape(total.label)}</dt><dd>${escape(total.value)}</dd></div>
    </dl>
    ${account ? `<dl class="paper-account">${account.map(({ label, value }) =>
      `<div><dt class="paper-label">${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>` : ''}
    ${note || signature ? `<footer class="paper-footer">
      ${note ? `<p class="paper-label">${escape(note.label)}</p><p class="paper-note">${escape(note.value)}</p>` : ''}
      ${signature ? `<p class="paper-label paper-signature">${escape(signature)}</p>` : ''}
    </footer>` : ''}
    ${maker}
  </article>`;
}

export function purchasePaperHtml(record: PurchaseDocument, company: CompanyHeader) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escape(purchaseFileName(record).slice(0, -4))}</title><style>body { margin: 0; background: #fff; }${sheetStyles}${previewStyles}</style></head>
    <body>${paperMarkup(record, company)}</body></html>`;
}

/** Leaves room at the foot of each page for the credit. */
const PDF_MARGIN = [7, 6, 15, 6];
const PDF_WIDTH = 198;
const PDF_WINDOW = 720;

const WHOLE = '.paper-head, .paper-party, .paper-meta > div, .paper-lines tr, .paper-totals, .paper-account, .paper-footer';

/**
 * Moves every row and block that a page break would cut to the top of the next page. Left to itself the PDF library
 * moves only the cut line of text, and with it everything drawn later, so names and codes end up on top of each other.
 * Measured in a frame as wide as the PDF, because a phone's own width would lay the document out differently.
 */
async function keepWhole(paper: HTMLElement, pageHeight: number) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${PDF_WINDOW}px;height:1000px;border:0;visibility:hidden`;
  const loaded = new Promise(done => { frame.onload = done; });
  frame.srcdoc = '<!doctype html><html><body style="margin:0">' + paper.innerHTML + '</body></html>';
  document.body.append(frame);
  try {
    await loaded;
    const measured = [...frame.contentDocument!.querySelectorAll<HTMLElement>(WHOLE)];
    const page = pageHeight * PDF_WINDOW / PDF_WIDTH;
    let moved = 0;
    for (const [index, block] of [...paper.querySelectorAll<HTMLElement>(WHOLE)].entries()) {
      const box = measured[index].getBoundingClientRect();
      const top = box.top + moved;
      // A block taller than a page has to break somewhere.
      if (box.height > page - 2 || Math.floor((top + 1) / page) === Math.floor((top + box.height + 1) / page)) continue;
      const gap = Math.ceil(page - top % page) + 1;
      const spacer = document.createElement(block.tagName === 'TR' ? 'tr' : 'div');
      spacer.innerHTML = block.tagName === 'TR' ? `<td colspan="4" style="height:${gap}px;padding:0;border:0"></td>` : '';
      spacer.style.height = gap + 'px';
      block.before(spacer);
      moved += gap;
    }
  } finally {
    frame.remove();
  }
}

/** Draws "Developed by OaKDuO" and its phone numbers at the foot of every page. */
async function creditPages(pdf: import('jspdf').jsPDF) {
  const height = 4.8;
  const width = oakduoWidth(height);
  const canvas = document.createElement('canvas');
  canvas.height = 168;
  canvas.width = Math.round(oakduoWidth(canvas.height));
  const image = new Image();
  await new Promise<void>((done, fail) => {
    image.onload = () => done();
    image.onerror = () => fail(new Error('The page foot could not be drawn.'));
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(OAKDUO_LOGO.replace('<svg ', `<svg width="${canvas.width}" height="${canvas.height}" `));
  });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const logo = canvas.toDataURL('image/png');
  const right = pdf.internal.pageSize.getWidth() - 14;
  const top = pdf.internal.pageSize.getHeight() - 11;
  for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
    pdf.setPage(page);
    pdf.setDrawColor('#dedee3').setLineWidth(0.25).line(14, top - 2, right, top - 2);
    pdf.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor('#52525b');
    const logoRight = right - pdf.getTextWidth(MAKER_CONTACT) - 2.5;
    pdf.text(MAKER_CONTACT, right, top + height / 2, { align: 'right', baseline: 'middle' });
    pdf.text(MAKER_LINE, logoRight - width - 2, top + height / 2, { align: 'right', baseline: 'middle' });
    pdf.addImage(logo, 'PNG', logoRight - width, top, width, height, 'oakduo', 'FAST');
  }
}

/** The document as an A4 PDF. Several documents go into one file, each starting on its own page. */
export async function purchasePdfFile(record: PurchaseDocument | PurchaseDocument[], company: CompanyHeader, name?: string) {
  const { jsPDF } = await import('jspdf');
  const records = Array.isArray(record) ? record : [record];
  const filename = name ?? purchaseFileName(records[0]);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: records.map(entry => entry.title + ' ' + entry.reference).join(', '), author: company.name });
  const pageHeight = pdf.internal.pageSize.getHeight() - PDF_MARGIN[0] - PDF_MARGIN[2];
  for (const [index, entry] of records.entries()) {
    const paper = document.createElement('div');
    // Without the space below the document, which could start a last page with nothing on it.
    paper.innerHTML = '<style>' + sheetStyles + '.gms-paper { padding-bottom: 0; }</style>' + paperMarkup(entry, company, '');
    await keepWhole(paper, pageHeight);
    // The library measures down from the first page, so a later document starts whole pages further down.
    const pagesBefore = index ? pdf.getNumberOfPages() : 0;
    await pdf.html(paper, {
      margin: PDF_MARGIN,
      y: pagesBefore * pageHeight,
      width: PDF_WIDTH,
      windowWidth: PDF_WINDOW,
      autoPaging: 'text',
      html2canvas: { windowWidth: PDF_WINDOW, logging: false },
    });
  }
  // On later pages the library closes drawing states it never opened, which strict PDF readers report as damage.
  for (const page of (pdf.internal as unknown as { pages: (string[] | undefined)[] }).pages) {
    let depth = 0;
    let missing = 0;
    for (const line of page ?? []) {
      if (line === 'q') depth++;
      else if (line === 'Q' && --depth < -missing) missing = -depth;
    }
    page?.unshift(...Array.from({ length: missing }, () => 'q'));
  }
  await creditPages(pdf);
  return new File([pdf.output('blob')], filename, { type: 'application/pdf' });
}
