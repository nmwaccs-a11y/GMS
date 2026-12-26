import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger } from './erp-seed';
import { diffLedger, buildLedger, type RowIndex } from './erp-sync';
import {
  GMS_WEBSITE, PRICE_LIST_GEOMETRY, copyPriceListInput, deletePriceListRecord, layoutPriceList, normalizePriceList, priceListColumnHeight, priceListColumnUsed,
  priceListDateLabel, priceListMissingPrices, priceListTemplate, savePriceListRecord, type PriceListInput, type PriceListPage, type PriceListRow, type PriceListSection,
} from './price-lists';

const NOW = '2026-12-17T10:00:00.000Z';
const section = (rows: number, title = 'GMS Ceiling Fan'): PriceListSection => ({ id: '', title, subtitle: 'AC 220v',
  rows: Array.from({ length: rows }, (_, i): PriceListRow => ({ id: '', description: 'ماڈل', model: 'GM ' + (1000 + i), size: '56" (1400 MM)', price: 9000 + i })) });

test('the template is the GMS rate list: every model at its rate, the GMS address and the Urdu terms', () => {
  const draft = priceListTemplate('2026-12-17');
  assert.equal(draft.dateLabel, 'Dec-2026');
  assert.equal(draft.heading, 'RATE LIST');
  assert.equal(draft.company.name, 'G.M.S INDUSTRIES');
  assert.equal(draft.company.links, GMS_WEBSITE);
  assert.equal(draft.terms.length, 9);
  assert.deepEqual(draft.sections.map(s => s.title), ['Ceiling Fans', 'Ceiling Fans AC / DC', 'Ceiling Fans 30 Watt', 'Pedestal Fans', 'Bracket Fans (Special Steel)',
    'Exhaust Fans (Metal Body)', 'Exhaust Fans (Plastic Body)', 'Washing & Dryer Machines', 'Other Products']);
  assert.deepEqual(draft.sections.map(s => s.rows.length), [26, 30, 29, 3, 4, 6, 3, 2, 2]);
  const rate = (section: number, description: string, size = '') => draft.sections[section].rows.find(r => r.description === description && r.size.startsWith(size))?.price;
  assert.equal(rate(0, 'GM Special', '36"'), 7495);
  assert.equal(rate(0, 'GM Special', '56"'), 11500);
  assert.equal(rate(0, 'GM Waterproof'), 13500);
  assert.equal(rate(1, 'Magnum (V.I.P)'), 9550);
  assert.equal(rate(3, 'Pedestal Fan', '26"'), 15500);
  assert.equal(rate(4, 'Air Master', '20"'), 11300);
  assert.equal(rate(5, 'Exhaust', '16"'), 7070);
  assert.equal(rate(8, 'Madhani'), 6600);
  // Every ceiling fan is in all three types, except the few that are not made in one of them. No rate is borrowed from another type.
  const names = draft.sections.slice(0, 3).map(s => s.rows.map(r => r.description + ' ' + r.model));
  const missing = (type: number) => [...new Set(names.flat())].filter(name => !names[type].includes(name));
  assert.deepEqual([missing(0), missing(1), missing(2)], [['Smile 1016', 'Smile 1017', 'AD 1018', 'Crystal '], [], ['Crystal ']]);
  assert.deepEqual(draft.sections[1].rows.filter(r => r.description === 'SP').map(r => r.price), [9750, 9750, 9750]);
  assert.ok(draft.sections[2].rows.every(r => r.price === null));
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

/** How far down each column of a page ends, in millimetres. */
const ends = (page: PriceListPage) => page.columns.map((column, index) => priceListColumnUsed(page.spec, column, page.rows[index]));

test('the GMS rate list prints AC 220v and AC / DC on page one and starts 30 watt on page two, every column level', () => {
  const pages = layoutPriceList(priceListTemplate('2026-12-24'));
  assert.deepEqual(pages.map(page => page.kind), ['products', 'products', 'back']);
  assert.deepEqual(pages.slice(0, 2).map(page => page.columns.map(column => column.map(placed => placed.section))), [[[0], [0, 1], [1]], [[2], [2, 3, 4], [5, 6, 7, 8]]]);
  for (const page of pages.slice(0, 2)) for (const end of ends(page)) assert.ok(Math.abs(end - priceListColumnHeight()) < 1e-6);
});

test('the page adjusts itself when products or sections are added or removed', () => {
  // The priced part of the rate list: short enough for two columns, so that there is room to grow.
  const change = (edit: (sections: PriceListSection[]) => void) => { const list = priceListTemplate('2026-12-24');
    list.sections = list.sections.map((s, i) => ({ ...s, rows: s.rows.filter(r => r.price !== null).slice(0, i ? 6 : 14) })).filter(s => s.rows.length); edit(list.sections); return layoutPriceList(list)[0]; };
  const original = change(() => {});
  const full = (page: PriceListPage) => ends(page).forEach(end => assert.ok(Math.abs(end - priceListColumnHeight()) < 1e-6));
  const more = change(sections => sections[2].rows.push(...section(3).rows));
  full(more);
  assert.notDeepEqual([more.spec, more.rows], [original.spec, original.rows]);
  const wide = change(sections => sections.push(section(6), section(6), section(6), section(6)));
  full(wide);
  assert.ok(wide.spec.columns > original.spec.columns);
  full(change(sections => sections.splice(3)));
  // With very few products the rows stop growing at a sensible size, and the columns still end level.
  const few = change(sections => sections.splice(2));
  full(few);
  const small = change(sections => { sections.splice(0, 2); sections.splice(2); });
  assert.ok(Math.max(...small.rows) <= PRICE_LIST_GEOMETRY.rowMax * 1.35 + 1e-9);
  assert.ok(Math.abs(ends(small)[0] - ends(small)[1]) < 1e-6);
});

test('a section that fits in one piece is not divided for a slightly bigger print', () => {
  const [page] = layoutPriceList({ sections: [section(14)] });
  assert.deepEqual(page.columns, [[{ section: 0, from: 0, to: 14, continued: false }]]);
});

test('any list places every row once, in order, inside its columns, with no stranded heading', () => {
  let seed = 7;
  const random = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % max; };
  for (let run = 0; run < 400; run++) {
    const sections = Array.from({ length: 1 + random(12) }, () => section(random(run % 5 ? 14 : 70)));
    const pages = layoutPriceList({ sections });
    assert.equal(pages.at(-1)!.kind, 'back');
    const seen: string[] = [];
    for (const page of pages.slice(0, -1)) {
      assert.ok((page.columns.length || !sections.some(s => s.rows.length)) && page.columns.length <= page.spec.columns);
      assert.equal(page.rows.length, page.columns.length);
      page.columns.forEach((column, index) => {
        const used = priceListColumnUsed(page.spec, column, page.rows[index]);
        assert.ok(page.rows[index] >= PRICE_LIST_GEOMETRY.rowMin - 1e-6);
        assert.ok(used <= priceListColumnHeight() + 1e-6, 'a column runs over the footer');
        for (const placed of column) {
          assert.equal(placed.continued, placed.from > 0);
          assert.ok(placed.to - placed.from >= Math.min(2, sections[placed.section].rows.length - placed.from));
          for (let r = placed.from; r < placed.to; r++) seen.push(placed.section + ':' + r);
        }
      });
    }
    assert.deepEqual(seen, sections.flatMap((s, index) => s.rows.map((_, r) => index + ':' + r)));
  }
});

test('a long list prints smaller before it takes another page', () => {
  const rows = (count: number) => layoutPriceList({ sections: Array.from({ length: count }, () => section(9)) });
  assert.equal(rows(8).length, 2);
  assert.ok(rows(8)[0].spec.row < rows(3)[0].spec.row);
  assert.ok(rows(20).length > 2);
});

test('the website, email and phone numbers print as links; other text does not', async () => {
  const { priceListLink, priceListPagesMarkup } = await import('./price-list-paper');
  assert.deepEqual(priceListLink(GMS_WEBSITE), { text: 'gmsfans-landingpage.vercel.app', href: GMS_WEBSITE });
  assert.deepEqual(priceListLink('www.gmsfans.example/shop'), { text: 'www.gmsfans.example/shop', href: 'https://www.gmsfans.example/shop' });
  assert.deepEqual(priceListLink('sales@gmsfans.example'), { text: 'sales@gmsfans.example', href: 'mailto:sales@gmsfans.example' });
  for (const text of ['Instagram: @gmsfans', 'javascript:alert(1)', 'data:text/html,x', 'https://x.example" onclick="a']) assert.equal(priceListLink(text).href, '', text);
  for (const lang of ['en', 'ur'] as const) {
    const pages = priceListPagesMarkup(priceListTemplate('2026-12-24'), lang).split('class="pl-page"').slice(1);
    assert.equal(pages.length, 3);
    for (const page of pages) assert.ok(page.includes(`href="${GMS_WEBSITE}"`) && page.includes('href="tel:03007439216"'));
  }
  const none = priceListPagesMarkup({ ...priceListTemplate('2026-12-24'), company: { name: 'GMS', address: '', contact: '', links: '' } }, 'en');
  assert.ok(!none.includes('<a ') && !none.includes('class="pl-strip') && !none.includes('pl-address"'));
});

test('the product pages hold only products; the last page is the terms beside one company panel', async () => {
  const { priceListPagesMarkup } = await import('./price-list-paper');
  for (const lang of ['en', 'ur'] as const) {
    const [front, second, back] = priceListPagesMarkup(priceListTemplate('2026-12-24'), lang).split('class="pl-page"').slice(1);
    const boxes = (page: string) => [...page.matchAll(/class="pl-box ([a-z-]+)/g)].map(match => match[1]);
    assert.deepEqual(boxes(front), Array(4).fill('pl-sec'));
    assert.deepEqual(boxes(second), Array(8).fill('pl-sec'));
    assert.deepEqual(boxes(back), ['pl-terms', 'pl-company']);
    const panel = back.slice(back.indexOf('pl-company'));
    for (const text of ['GMS Fans and Home Appliances', 'RATE LIST', '(Dec-2026)', '<b>99.9%</b> COPPER WIRE', '0300-7439216', 'G.M.S INDUSTRIES', 'G.T Road, Near Punjab University, Gujranwala', GMS_WEBSITE])
      assert.ok(panel.includes(text), text);
  }
  // The selling line can be changed or left out.
  const list = priceListTemplate('2026-12-24');
  assert.equal(normalizePriceList({ ...list, company: { ...list.company, claim: '  Two  year guarantee ' } }).company.claim, 'Two year guarantee');
  assert.ok(!priceListPagesMarkup({ ...list, company: { ...list.company, claim: '' } }, 'en').includes('pl-claim"'));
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
  assert.ok(english.includes('class="pl-banner"') && english.includes('aria-label="GMS"') && english.includes('GMS Fans and Home Appliances'));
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
  assert.ok(!priceListPagesMarkup({ ...list, terms: [] }, 'en').includes('Terms &amp; Conditions'));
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
