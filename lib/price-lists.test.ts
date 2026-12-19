import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger } from './erp-seed';
import { diffLedger, buildLedger, type RowIndex } from './erp-sync';
import {
  PRICE_LIST_GEOMETRY, copyPriceListInput, deletePriceListRecord, layoutPriceList, normalizePriceList, priceListColumnHeight,
  priceListDateLabel, priceListMissingPrices, priceListTemplate, savePriceListRecord, type PriceListInput, type PriceListRow, type PriceListSection,
} from './price-lists';

const NOW = '2026-12-17T10:00:00.000Z';
const section = (rows: number, title = 'GMS Ceiling Fan'): PriceListSection => ({ id: '', title, subtitle: 'AC 220v',
  rows: Array.from({ length: rows }, (_, i): PriceListRow => ({ id: '', description: 'ماڈل', model: 'GM ' + (1000 + i), size: '56" (1400 MM)', price: 9000 + i })) });

test('the template is the GMS rate list: every model at its rate, the GMS address and the Urdu terms', () => {
  const draft = priceListTemplate('2026-12-17');
  assert.equal(draft.dateLabel, 'Dec-2026');
  assert.equal(draft.heading, 'RATE LIST');
  assert.equal(draft.company.name, 'G.M.S INDUSTRIES');
  assert.equal(draft.terms.length, 9);
  assert.deepEqual(draft.sections.map(s => s.title), ['Ceiling Fans', 'Ceiling Fans AC / DC', 'Pedestal Fans', 'Bracket Fans (Special Steel)', 'Exhaust Fans (Metal Body)', 'Other Products']);
  assert.deepEqual(draft.sections.map(s => s.rows.length), [14, 5, 3, 3, 6, 2]);
  const rate = (section: number, description: string, size = '') => draft.sections[section].rows.find(r => r.description === description && r.size.startsWith(size))?.price;
  assert.equal(rate(0, 'GM Special', '36"'), 7495);
  assert.equal(rate(0, 'GM Special', '56"'), 11500);
  assert.equal(rate(0, 'GM Waterproof'), 13500);
  assert.equal(rate(1, 'Magnum (V.I.P)'), 9550);
  assert.equal(rate(2, 'Pedestal Fan', '26"'), 15500);
  assert.equal(rate(3, 'Air Master', '20"'), 11300);
  assert.equal(rate(4, 'Exhaust', '16"'), 7070);
  assert.equal(rate(5, 'Madhani'), 6600);
  assert.equal(priceListMissingPrices(draft), 0);
  const rows = draft.sections.flatMap(s => s.rows);
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
});

test('date labels read like the printed list', () => {
  assert.equal(priceListDateLabel('2026-04-01'), 'Apr-2026');
  assert.equal(priceListDateLabel('bad'), '');
});

test('saving numbers lists, keeps the number on edit, and refuses duplicate names and other roles', () => {
  const data = createBlankLedger();
  const input = priceListTemplate('2026-12-17');
  const first = savePriceListRecord(data, input, 'a', 'owner_admin', NOW);
  assert.equal(first[0].number, 'PL-0001');
  const second = savePriceListRecord({ ...data, priceLists: first }, { ...input, name: 'Dealer list' }, 'b', 'accounts_officer', NOW);
  assert.deepEqual(second.map(l => l.number), ['PL-0002', 'PL-0001']);
  const edited = savePriceListRecord({ ...data, priceLists: second }, { ...input, name: 'Retail Dec' }, 'a', 'owner_admin', '2026-12-18');
  assert.equal(edited.find(l => l.id === 'a')!.number, 'PL-0001');
  assert.equal(edited.find(l => l.id === 'a')!.createdAt, NOW);
  assert.throws(() => savePriceListRecord({ ...data, priceLists: second }, { ...input, name: 'dealer LIST' }, 'c', 'owner_admin', NOW), /already called/);
  assert.throws(() => savePriceListRecord(data, input, 'x', 'dispatch_clerk', NOW), /owner or an accounts officer/);
  assert.throws(() => deletePriceListRecord({ ...data, priceLists: second }, 'a', 'production_supervisor'), /owner or an accounts officer/);
  assert.deepEqual(deletePriceListRecord({ ...data, priceLists: second }, 'a', 'owner_admin').map(l => l.id), ['b']);
});

test('normalising trims text, drops blank rows and checks prices', () => {
  const base: PriceListInput = { ...priceListTemplate('2026-12-17'), sections: [section(2)] };
  base.sections[0].rows.push({ id: '', description: '  ', model: '', size: '', price: null });
  base.sections[0].rows[0].description = '  Supreme   Model ';
  const clean = normalizePriceList(base);
  assert.equal(clean.sections[0].rows.length, 2);
  assert.equal(clean.sections[0].rows[0].description, 'Supreme Model');
  assert.ok(clean.sections[0].id && clean.sections[0].rows[0].id);

  const bad = (mutate: (draft: PriceListInput) => void, message: RegExp) => {
    const draft = structuredClone(base);
    mutate(draft);
    assert.throws(() => normalizePriceList(draft), message);
  };
  bad(d => { d.sections[0].rows[0].price = 10.5; }, /whole rupees/);
  bad(d => { d.sections[0].rows[0].price = -1; }, /whole rupees/);
  bad(d => { d.sections[0].rows[0].description = ''; d.sections[0].rows[0].model = ''; }, /description or a model/);
  bad(d => { d.sections[0].title = ''; }, /heading/);
  bad(d => { d.sections = []; }, /at least one product/);
  bad(d => { d.name = ''; }, /name/);
  bad(d => { d.dateLabel = ''; }, /date to print/);
  bad(d => { d.terms = Array.from({ length: 17 }, (_, i) => ({ id: 't' + i, text: 'Term' })); }, /at most 16 terms/);
  bad(d => { d.sections[0].rows[0].model = 'X'.repeat(21); }, /model number can be at most 20/);
});

test('a copy has new ids, the new date and the same prices', () => {
  const saved = savePriceListRecord(createBlankLedger(), { ...priceListTemplate('2026-04-01'), sections: [section(3)] }, 'a', 'owner_admin', NOW)[0];
  const copy = copyPriceListInput(saved, '2026-12-17');
  assert.equal(copy.dateLabel, 'Dec-2026');
  assert.deepEqual(copy.sections[0].rows.map(r => r.price), saved.sections[0].rows.map(r => r.price));
  assert.notEqual(copy.sections[0].rows[0].id, saved.sections[0].rows[0].id);
});

test('layout fills columns right to left, never strands a heading and splits long sections', () => {
  const g = PRICE_LIST_GEOMETRY;
  const perColumn = Math.floor((priceListColumnHeight() - g.frame - g.header - g.tableHead) / g.row);
  const pages = layoutPriceList({ sections: [section(perColumn + 3), section(4), section(2)] });
  assert.equal(pages.length, 2);
  assert.equal(pages[0].kind, 'products');
  assert.equal(pages[1].kind, 'back');
  const [c1, c2] = pages[0].columns;
  assert.deepEqual(c1, [{ section: 0, from: 0, to: perColumn, continued: false }]);
  assert.deepEqual(c2[0], { section: 0, from: perColumn, to: perColumn + 3, continued: true });
  assert.equal(c2.length, 3);
  // Every row is placed exactly once.
  const placed = pages.flatMap(p => p.columns.flat()).reduce((n, s) => n + s.to - s.from, 0);
  assert.equal(placed, perColumn + 9);
  // Each column fits its height.
  for (const column of pages.flatMap(p => p.columns)) {
    const used = column.reduce((h, s, i) => h + (i ? g.sectionGap : 0) + g.frame + g.header + g.tableHead + (s.to - s.from) * g.row, 0);
    assert.ok(used <= priceListColumnHeight() + 1e-9);
  }
});

test('a fifth column goes on the back page; more adds product pages', () => {
  const g = PRICE_LIST_GEOMETRY;
  const perColumn = Math.floor((priceListColumnHeight() - g.frame - g.header - g.tableHead) / g.row);
  const five = layoutPriceList({ sections: Array.from({ length: 5 }, () => section(perColumn)) });
  assert.deepEqual(five.map(p => p.kind), ['products', 'back']);
  assert.equal(five[1].columns[0][0].section, 4);
  const seven = layoutPriceList({ sections: Array.from({ length: 7 }, () => section(perColumn)) });
  assert.deepEqual(seven.map(p => p.kind), ['products', 'products', 'back']);
  assert.equal(seven[2].columns[0].length, 0);
  assert.equal(seven[1].columns.filter(c => c.length).length, 3);
  // The full template fits on one product page.
  assert.deepEqual(layoutPriceList(priceListTemplate('2026-12-17')).map(p => p.kind), ['products', 'back']);
});

test('price lists sync record by record like every other list', () => {
  const before = createBlankLedger();
  const lists = savePriceListRecord(before, priceListTemplate('2026-12-17'), 'pl-1', 'owner_admin', NOW);
  const after = { ...before, priceLists: lists };
  const index: RowIndex = new Map();
  diffLedger(createBlankLedger(), before, index);
  const changes = diffLedger(before, after, index);
  assert.deepEqual(changes.map(c => [c.c, c.k]), [['priceLists', 'pl-1']]);
  assert.deepEqual(buildLedger(index).priceLists, lists);
});

test('the printed sheet escapes text, shows a dash for missing prices and prints the terms box in either language', async () => {
  const { priceListPagesMarkup, priceListPaperHtml, priceListFileName, termsWithoutUrdu } = await import('./price-list-paper');
  const list = { ...priceListTemplate('2026-04-01'), sections: [section(2, 'GMS Ceiling Fan')] };
  list.sections[0].rows[0].description = '<b>x</b>';
  list.sections[0].rows[1].price = null;
  list.sections[0].rows[1].description = 'Supreme Model';
  list.sections[0].rows[1].descriptionUr = 'سپریم ماڈل';
  list.sections[0].titleUr = 'جی ایم ایس سیلنگ فین';
  const english = priceListPagesMarkup(list, 'en');
  assert.ok(english.includes('&lt;b&gt;x&lt;/b&gt;') && !english.includes('<b>x</b>'));
  assert.ok(english.includes('>—</td>'));
  assert.ok(english.includes('Terms &amp; Conditions') && english.includes('GMS Ceiling Fan') && english.includes('Supreme Model'));
  assert.ok(english.includes('class="pl-banner"') && english.includes('/price-list/gms-logo.png'));
  assert.ok(english.includes('Apr-2026'));
  assert.equal((english.match(/class="pl-page"/g) ?? []).length, 2);

  const urdu = priceListPagesMarkup(list, 'ur');
  assert.ok(urdu.includes('شرائط و ضوابط') && urdu.includes('جی ایم ایس سیلنگ فین') && urdu.includes('سپریم ماڈل'));
  assert.ok(urdu.includes('پلاسٹک ایگزاسٹ کی صرف موٹر کی گارنٹی ہے۔'));
  // A section without model numbers prints without that column.
  assert.ok(english.includes('Model No.'));
  const plain = priceListPagesMarkup({ ...list, sections: [{ ...list.sections[0], rows: list.sections[0].rows.map(r => ({ ...r, model: '' })) }] }, 'en');
  assert.ok(!plain.includes('Model No.') && plain.includes('pl-no-model'));
  list.sections[0].titleUr = 'ہاتھ سے لکھا';
  list.terms = [{ id: 'a', text: 'Delivery within 3 days.' }, { id: 'b', text: 'Prices are net.', textUr: 'قیمتیں نیٹ ہیں۔' }];
  const custom = priceListPagesMarkup(list, 'ur');
  assert.ok(custom.includes('ہاتھ سے لکھا') && custom.includes('Delivery within 3 days.') && custom.includes('قیمتیں نیٹ ہیں۔'));
  assert.equal(termsWithoutUrdu(list), 1);

  assert.ok(priceListPaperHtml(list, 'ur').startsWith('<!doctype html><html lang="ur" dir="rtl">'));
  assert.ok(priceListPaperHtml(list, 'en').startsWith('<!doctype html><html lang="en" dir="ltr">'));
  assert.equal(priceListFileName(list, 'en'), 'GMS-price-list-Apr-2026-English.pdf');
  assert.equal(priceListFileName(list, 'ur'), 'GMS-price-list-Apr-2026-Urdu.pdf');
  assert.ok(!priceListPagesMarkup({ ...list, terms: [] }, 'en').includes('TERMS'));
});

test('Urdu is typed by hand: the template starts filled in, and missing Urdu prints in English', async () => {
  const { sectionTitle, rowDescription, termText, termsWithoutUrdu, missingUrdu } = await import('./price-list-paper');
  const { STANDARD_TERMS } = await import('./price-lists');
  const template = priceListTemplate('2026-12-17');
  // Every heading, description and term of a new list has Urdu, so its Urdu PDF holds no English words there.
  for (const section of template.sections) {
    assert.match(section.titleUr ?? '', /^[\u0600-\u06FF ()/-]+$/, section.title);
    for (const row of section.rows) assert.match(row.descriptionUr ?? '', /^[\u0600-\u06FF ()/-]+$/, row.description);
  }
  assert.equal(template.terms.length, 9);
  template.terms.forEach((term, index) => { assert.equal(term.text, STANDARD_TERMS[index].en); assert.equal(term.textUr, STANDARD_TERMS[index].ur); });
  assert.equal(termsWithoutUrdu(template), 0);
  // What was typed is printed as typed; nothing is converted.
  const typed = { id: 'r', description: 'Royal Breeze Model', descriptionUr: 'رائل بریز', model: 'RB 1030', size: '', price: 1 };
  assert.equal(rowDescription(typed, 'ur'), 'رائل بریز');
  assert.equal(rowDescription(typed, 'en'), 'Royal Breeze Model');
  assert.equal(rowDescription({ ...typed, descriptionUr: undefined }, 'ur'), 'Royal Breeze Model');
  assert.equal(sectionTitle({ id: 's', title: 'GMS Room Heater', subtitle: '', rows: [] }, 'ur'), 'GMS Room Heater');
  assert.equal(termText({ id: 't', text: 'Delivery within 3 days of order.' }, 'ur'), 'Delivery within 3 days of order.');
  assert.equal(termText({ id: 't', text: '', textUr: 'تین دن میں ڈیلیوری۔' }, 'en'), 'تین دن میں ڈیلیوری۔');
  assert.equal(termsWithoutUrdu({ terms: [{ id: 't', text: 'Delivery within 3 days of order.' }] }), 1);
  // Missing Urdu counts printed headings, described products and terms; an empty section does not print.
  assert.equal(missingUrdu(template), 0);
  const gaps = structuredClone(template);
  gaps.sections[0].rows.push({ ...typed, descriptionUr: undefined });
  gaps.sections.push({ id: 'e', title: 'GMS Room Heater', subtitle: '', rows: [] });
  gaps.terms.push({ id: 't', text: 'Delivery within 3 days of order.' });
  assert.equal(missingUrdu(gaps), 2);
  // A term may be written in Urdu only; it is kept, and the English stays empty rather than copying the Urdu.
  const saved = normalizePriceList({ ...template, terms: [{ id: 'u', text: '', textUr: 'نقد ادائیگی پر 2 فیصد رعایت۔' }] });
  assert.deepEqual(saved.terms, [{ id: 'u', text: '', textUr: 'نقد ادائیگی پر 2 فیصد رعایت۔' }]);
});
