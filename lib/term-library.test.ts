import assert from 'node:assert/strict';
import test from 'node:test';
import { TERM_GROUPS, TERM_LIBRARY, fillEnglish, fillUrdu, libraryUrdu, matchTerm, type LibraryTerm, type TermSlot } from './term-library';
import { STANDARD_TERMS, toUrdu } from './urdu-text';

const slotsOf = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
const VALUES: Record<TermSlot, string[]> = {
  days: ['1', '2', '3', '7', '10', '14', '15', '30', '45', '60', '90'],
  years: ['1', '2', '3', '5', '10'],
  months: ['1', '3', '6', '12', '18', '24'],
  percent: ['1', '2', '2.5', '3', '5', '7.5', '10', '15'],
  amount: ['500', '1000', '1,000', '1,500', '2500', '10,000', '125,000'],
  count: ['1', '5', '10', '25', '50', '100', '1,000'],
};
/** Every number combination for a term (all values of its first slot, paired with each value of a second). */
function combinations(term: LibraryTerm): Partial<Record<TermSlot, string>>[] {
  const slots = [...new Set(slotsOf(term.en))] as TermSlot[];
  if (!slots.length) return [{}];
  return slots.reduce<Partial<Record<TermSlot, string>>[]>((all, slot) =>
    all.flatMap(partial => VALUES[slot].map(value => ({ ...partial, [slot]: value }))), [{}]);
}
/** How people may type the same term: other case, spacing, no full stop, curly quote, Rs with a full stop. */
const variants = (en: string) => [
  en, en.toLowerCase(), en.toUpperCase(), en.replace(/\.$/, ''), '  ' + en.replace(/ /g, '  ') + '  ',
  en.replace(/'/g, '’'), en.replace(/Rs /g, 'Rs. '), en.replace(/\.$/, ' .'),
];

test('term library: every entry is well formed', () => {
  assert.ok(TERM_LIBRARY.length >= 60);
  assert.equal(new Set(TERM_LIBRARY.map(term => term.id)).size, TERM_LIBRARY.length, 'ids are unique');
  assert.equal(new Set(TERM_LIBRARY.map(term => fillEnglish(term).toLowerCase())).size, TERM_LIBRARY.length, 'English is unique');
  for (const term of TERM_LIBRARY) {
    assert.ok(TERM_GROUPS.includes(term.group), term.id);
    assert.deepEqual(slotsOf(term.en), slotsOf(term.ur), term.id + ': the same numbers in English and Urdu');
    for (const slot of slotsOf(term.en)) assert.ok(term.defaults?.[slot as TermSlot], term.id + ': default for ' + slot);
    const ur = fillUrdu(term);
    assert.ok(ur.endsWith('۔'), term.id + ': Urdu ends with ۔');
    assert.ok(!/[{}[\]]/.test(ur) && !/[{}[\]]/.test(fillEnglish(term)), term.id + ': nothing left unfilled');
    // Urdu letters, digits and punctuation only; the Latin words allowed are abbreviations printed as is.
    assert.deepEqual(ur.match(/[A-Za-z]+/g)?.filter(word => !['PCB', 'UPS'].includes(word)) ?? [], [], term.id + ': no stray English in the Urdu');
    assert.ok((ur.match(/[\u0600-\u06FF]/g)?.length ?? 0) > ur.length / 2, term.id + ': mostly Urdu script');
  }
});

test('term library: every term and number round-trips to the right Urdu', () => {
  let cases = 0;
  for (const term of TERM_LIBRARY) {
    for (const values of combinations(term)) {
      const en = fillEnglish(term, values);
      for (const typed of variants(en)) {
        cases++;
        const match = matchTerm(typed);
        assert.equal(match?.term.id, term.id, JSON.stringify(typed));
        assert.deepEqual(match!.values, values, JSON.stringify(typed));
        const ur = libraryUrdu(typed);
        assert.equal(ur, fillUrdu(term, values));
        for (const value of Object.values(values)) assert.ok(ur.includes(value!), typed + ' keeps ' + value);
      }
    }
  }
  assert.ok(cases > 1500, 'checked ' + cases + ' typed terms');
});

test('term library: plurals, number words and one fan', () => {
  const delivery = TERM_LIBRARY.find(term => term.id === 'delivery-days')!;
  assert.equal(fillEnglish(delivery, { days: '1' }), 'Delivery within 1 day of order.');
  assert.equal(fillEnglish(delivery, { days: '5' }), 'Delivery within 5 days of order.');
  assert.equal(libraryUrdu('Delivery within three days of order.'), 'آرڈر کے 3 دن کے اندر ڈیلیوری کی جائے گی۔');
  assert.equal(libraryUrdu('2 % discount on cash payment'), 'نقد ادائیگی پر 2 فیصد رعایت۔');
  assert.equal(libraryUrdu('Minimum order is 1 fan.'), 'کم از کم آرڈر 1 پنکھے کا ہوگا۔');
  assert.equal(libraryUrdu('Minimum order is 12 fans.'), 'کم از کم آرڈر 12 پنکھوں کا ہوگا۔');
  assert.equal(libraryUrdu('Free delivery on orders of 1 fan or more.'), '1 یا اس سے زیادہ پنکھوں کے آرڈر پر مفت ڈیلیوری۔');
});

// Sentences that are NOT in the library: changed meaning, near misses and other common terms.
// None may get Urdu, because borrowed Urdu from a similar term would print the wrong condition.
const NOT_IN_LIBRARY = [
  'Ceiling fan motors carry no warranty.', 'Ceiling fan motors carry a warranty of 2 years on the PCB.', 'Exhaust fans carry a warranty on the body only.',
  'The warranty does not cover damage from fire.', 'The warranty does not cover damage from misuse.', 'The warranty starts from the date of delivery.',
  'Delivery within 3 weeks of order.', 'Delivery within 3 days of payment.', 'Delivery after 3 days of order.', 'Free delivery within Lahore city.',
  'Free delivery on orders of 50 fans or less.', 'Transport charges are paid by the company.', 'Payment is due within 30 days of delivery.',
  'Payment in cash only.', 'Payment by cheque is not accepted.', 'Make payments only in cash.', '2% discount on cheque payment.',
  '2% extra charge on card payment.', '5% discount on orders of 100 fans or less.', 'Dealers may sell below the prices in this list.',
  'Prices may change with prior notice.', 'Prices include sales tax.', 'Prices do not include all taxes.', 'Fan prices include a dimmer.',
  'Fan prices do not include the rod.', 'A smart remote is available for Rs 1,000 extra per fan.', 'Goods once sold will be taken back.',
  'A faulty fan will be repaired within 7 days of purchase.', 'Claims must be reported within 3 hours of delivery.', 'Install the fan with any rod.',
  'Do not run inverter fans on solar power.', 'Inverter fans cannot run on solar power.', 'Minimum order is 10 boxes.', 'All disputes are subject to Lahore courts only.',
  'The company may not change these terms.', 'For complaints, visit the factory.', 'Repairs under warranty are charged.', 'Repaired motors will be returned within 7 weeks.',
  'Spare parts are not available.', 'No fan will be returned or replaced before the warranty period ends.', 'Delivery within 3 days of order and free installation.',
  'Warranty 2 years.', 'Delivery in 3 days.', 'Cash discount 2%.', 'Ceiling fans have 2 years warranty.', 'Prices are subject to change.',
  'Payment within 30 days.', 'Goods are not returnable.', 'Delivery within -3 days of order.', 'Delivery within days of order.', '',
];

test('term library: sentences outside the library get no Urdu', () => {
  for (const text of NOT_IN_LIBRARY) {
    assert.equal(matchTerm(text), null, JSON.stringify(text));
    assert.equal(libraryUrdu(text), '');
  }
});

test('term library: the 12 standard terms are unchanged', () => {
  assert.equal(STANDARD_TERMS.length, 12);
  for (const term of STANDARD_TERMS) assert.equal(toUrdu(term.en), term.ur);
  assert.ok(STANDARD_TERMS[7].ur.includes('1,000 روپے'));
});
