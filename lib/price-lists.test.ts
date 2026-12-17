import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger } from './erp-seed';
import { diffLedger, buildLedger, type RowIndex } from './erp-sync';
import {
  PRICE_LIST_GEOMETRY, copyPriceListInput, deletePriceListRecord, layoutPriceList, normalizePriceList, priceListColumnHeight,
  priceListDateLabel, priceListMissingPrices, priceListTemplate, savePriceListRecord, type PriceListInput, type PriceListRow,
} from './price-lists';

const NOW = '2026-12-17T10:00:00.000Z';
const section = (rows: number, title = 'جی ایم ایس سیلنگ فین') => ({ id: '', title, subtitle: 'AC 220v',
  rows: Array.from({ length: rows }, (_, i): PriceListRow => ({ id: '', description: 'ماڈل', model: 'GM ' + (1000 + i), size: '56" (1400 MM)', price: 9000 + i })) });

test('the template holds every catalogue product with no prices, the GMS address and the Urdu terms', () => {
  const draft = priceListTemplate('2026-12-17');
  assert.equal(draft.dateLabel, 'Dec-2026');
  assert.equal(draft.company.name, 'G.M.S INDUSTRIES');
  assert.equal(draft.terms.length, 12);
  const models = draft.sections.flatMap(s => s.rows.map(r => r.model));
  for (const model of ['GM 1010', 'CM 1015', 'SUPREME 1020', 'TULIP 1022', 'DELUXE 1021', 'GM-1600', 'GM-1610']) assert.ok(models.includes(model), model);
  assert.equal(priceListMissingPrices(draft), draft.sections.reduce((n, s) => n + s.rows.length, 0));
  assert.equal(new Set(draft.sections.flatMap(s => s.rows.map(r => r.id))).size, models.length);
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
  base.sections[0].rows[0].description = '  سپریم   ماڈل ';
  const clean = normalizePriceList(base);
  assert.equal(clean.sections[0].rows.length, 2);
  assert.equal(clean.sections[0].rows[0].description, 'سپریم ماڈل');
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
  bad(d => { d.terms = Array(17).fill('شرط'); }, /at most 16 terms/);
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
  const perColumn = Math.floor((priceListColumnHeight() - g.header - g.tableHead) / g.row);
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
    const used = column.reduce((h, s, i) => h + (i ? g.sectionGap : 0) + g.header + g.tableHead + (s.to - s.from) * g.row, 0);
    assert.ok(used <= priceListColumnHeight() + 1e-9);
  }
});

test('a fifth column goes on the back page; more adds product pages', () => {
  const g = PRICE_LIST_GEOMETRY;
  const perColumn = Math.floor((priceListColumnHeight() - g.header - g.tableHead) / g.row);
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

test('the printed sheet escapes text, shows a dash for missing prices and prints the terms box', async () => {
  const { priceListPagesMarkup, priceListPaperHtml, priceListFileName } = await import('./price-list-paper');
  const list = { ...priceListTemplate('2026-04-01'), sections: [section(2)] };
  list.sections[0].rows[0].description = '<b>x</b>';
  list.sections[0].rows[1].price = null;
  const html = priceListPagesMarkup(list);
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;') && !html.includes('<b>x</b>'));
  assert.ok(html.includes('>—</td>'));
  assert.ok(html.includes('شرائط و ضوابط'));
  assert.ok(html.includes('Apr-2026'));
  assert.equal((html.match(/class="pl-page"/g) ?? []).length, 2);
  assert.ok(priceListPaperHtml(list).startsWith('<!doctype html><html lang="ur" dir="rtl">'));
  assert.equal(priceListFileName(list), 'GMS-price-list-Apr-2026.pdf');
  assert.ok(!priceListPagesMarkup({ ...list, terms: [] }).includes('شرائط و ضوابط'));
});
