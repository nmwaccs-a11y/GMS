/**
 * The price-list term library: English terms with their Urdu written out in full, so the Urdu PDF never
 * depends on machine translation. A term may hold numbers the user changes ({days}, {percent}, ...);
 * the same number is put into the Urdu. "[s]" marks an English plural that is dropped for 1.
 *
 * A typed term is matched to the library ignoring letter case, spacing, a final full stop and the
 * thousands comma; a term that matches nothing has no Urdu and prints in English.
 */

export type TermSlot = 'days' | 'years' | 'months' | 'percent' | 'amount' | 'count';

export type LibraryTerm = {
  id: string;
  group: TermGroup;
  en: string;
  ur: string;
  /** Numbers filled in when the term is picked from the library. */
  defaults?: Partial<Record<TermSlot, string>>;
  /** One of the 12 terms a new price list starts with. */
  standard?: boolean;
};

export const TERM_GROUPS = ['Warranty', 'Repairs', 'Delivery', 'Payment', 'Discounts and dealers', 'Prices', 'Returns and claims', 'Installation and use', 'Orders and general'] as const;
export type TermGroup = typeof TERM_GROUPS[number];

export const TERM_LIBRARY: LibraryTerm[] = [
  // Warranty
  { id: 'copper-winding', group: 'Warranty', standard: true, en: 'All GMS fan motors carry a guarantee of pure copper winding.', ur: 'کمپنی اپنے تمام پنکھوں کی موٹر میں خالص تانبے کی وائنڈنگ کی گارنٹی دیتی ہے۔' },
  { id: 'pcb-void', group: 'Warranty', standard: true, en: 'The PCB warranty of inverter fans is void if it is damaged by a wrong connection or faulty voltage.', ur: 'غلط کنکشن یا وولٹیج کی خرابی سے انورٹر پنکھے کا PCB خراب ہونے پر وارنٹی ختم ہو جائے گی۔' },
  { id: 'after-warranty', group: 'Warranty', standard: true, en: 'No fan will be returned or replaced after the warranty period ends.', ur: 'وارنٹی کی مدت ختم ہونے کے بعد کوئی پنکھا واپس یا تبدیل نہیں کیا جائے گا۔' },
  { id: 'exhaust-motor', group: 'Warranty', standard: true, en: 'Exhaust fans carry a warranty on the motor only.', ur: 'ایگزاسٹ فین پر صرف موٹر کی وارنٹی ہے۔' },
  { id: 'misuse', group: 'Warranty', standard: true, en: 'The warranty does not cover damage from misuse, water or breakage.', ur: 'غلط استعمال، پانی یا ٹوٹ پھوٹ سے ہونے والے نقصان پر وارنٹی لاگو نہیں ہوگی۔' },
  { id: 'ceiling-years', group: 'Warranty', en: 'Ceiling fan motors carry a warranty of {years} year[s].', ur: 'سیلنگ فین کی موٹر پر {years} سال کی وارنٹی ہے۔', defaults: { years: '2' } },
  { id: 'pedestal-years', group: 'Warranty', en: 'Pedestal and bracket fan motors carry a warranty of {years} year[s].', ur: 'پیڈسٹل اور بریکٹ فین کی موٹر پر {years} سال کی وارنٹی ہے۔', defaults: { years: '1' } },
  { id: 'pcb-months', group: 'Warranty', en: 'Inverter fan PCBs carry a warranty of {months} month[s].', ur: 'انورٹر پنکھوں کے PCB پر {months} ماہ کی وارنٹی ہے۔', defaults: { months: '6' } },
  { id: 'washer-years', group: 'Warranty', en: 'Washing machine motors carry a warranty of {years} year[s].', ur: 'واشنگ مشین کی موٹر پر {years} سال کی وارنٹی ہے۔', defaults: { years: '1' } },
  { id: 'from-bill', group: 'Warranty', en: 'The warranty starts from the date of the bill.', ur: 'وارنٹی بل کی تاریخ سے شروع ہوگی۔' },
  { id: 'card-bill', group: 'Warranty', en: 'The warranty is valid only with the warranty card and the original bill.', ur: 'وارنٹی صرف وارنٹی کارڈ اور اصل بل کے ساتھ ہی مانی جائے گی۔' },
  { id: 'parts-excluded', group: 'Warranty', en: 'Capacitors, blades, switches and body parts are not covered by the warranty.', ur: 'کپیسٹر، بلیڈ، سوئچ اور باڈی کے پرزے وارنٹی میں شامل نہیں ہیں۔' },
  { id: 'opened-elsewhere', group: 'Warranty', en: 'The warranty is void if the fan is opened or repaired by anyone other than the company.', ur: 'کمپنی کے علاوہ کسی اور سے پنکھا کھلوانے یا مرمت کروانے پر وارنٹی ختم ہو جائے گی۔' },
  { id: 'voltage', group: 'Warranty', en: 'The warranty does not cover damage from low or high voltage.', ur: 'کم یا زیادہ وولٹیج سے ہونے والے نقصان پر وارنٹی لاگو نہیں ہوگی۔' },
  { id: 'burnt-motor', group: 'Warranty', en: 'The warranty does not cover motors burnt by a faulty capacitor or wiring.', ur: 'خراب کپیسٹر یا وائرنگ کی وجہ سے جلی ہوئی موٹر پر وارنٹی لاگو نہیں ہوگی۔' },

  // Repairs
  { id: 'send-motor', group: 'Repairs', standard: true, en: 'For repair, send only the motor. There is no need to send the complete fan.', ur: 'مرمت کے لیے صرف موٹر بھیجیں، مکمل پنکھا بھیجنے کی ضرورت نہیں۔' },
  { id: 'free-repair', group: 'Repairs', en: 'Repairs under warranty are free of charge.', ur: 'وارنٹی کے دوران مرمت مفت کی جائے گی۔' },
  { id: 'repair-days', group: 'Repairs', en: 'Repaired motors will be returned within {days} day[s].', ur: 'مرمت شدہ موٹر {days} دن کے اندر واپس کی جائے گی۔', defaults: { days: '7' } },
  { id: 'repair-freight', group: 'Repairs', en: 'The dealer pays the transport cost of sending motors for repair.', ur: 'مرمت کے لیے موٹر بھیجنے کا کرایہ ڈیلر کے ذمے ہوگا۔' },
  { id: 'paid-repair', group: 'Repairs', en: 'Repairs after the warranty period will be charged.', ur: 'وارنٹی کی مدت ختم ہونے کے بعد مرمت کی فیس وصول کی جائے گی۔' },
  { id: 'spare-parts', group: 'Repairs', en: 'Spare parts are available from the company at fixed prices.', ur: 'اسپیئر پارٹس کمپنی سے مقررہ قیمت پر دستیاب ہیں۔' },

  // Delivery
  { id: 'delivery-days', group: 'Delivery', en: 'Delivery within {days} day[s] of order.', ur: 'آرڈر کے {days} دن کے اندر ڈیلیوری کی جائے گی۔', defaults: { days: '3' } },
  { id: 'delivery-after-payment', group: 'Delivery', en: 'Goods will be delivered within {days} day[s] of receiving payment.', ur: 'ادائیگی موصول ہونے کے {days} دن کے اندر مال پہنچا دیا جائے گا۔', defaults: { days: '3' } },
  { id: 'freight-dealer', group: 'Delivery', en: 'Transport charges are paid by the dealer.', ur: 'مال برداری کا کرایہ ڈیلر کے ذمے ہوگا۔' },
  { id: 'free-city', group: 'Delivery', en: 'Free delivery within Gujranwala city.', ur: 'گوجرانوالہ شہر کے اندر مفت ڈیلیوری۔' },
  { id: 'free-over', group: 'Delivery', en: 'Free delivery on orders of {count} fan[s] or more.', ur: '{count} یا اس سے زیادہ پنکھوں کے آرڈر پر مفت ڈیلیوری۔', defaults: { count: '50' } },
  { id: 'transit', group: 'Delivery', en: 'The company is not responsible for damage or loss in transit.', ur: 'راستے میں مال کے نقصان یا گمشدگی کی ذمہ داری کمپنی پر نہیں ہوگی۔' },
  { id: 'check-on-delivery', group: 'Delivery', en: 'Check the goods at the time of delivery. No claim will be accepted later.', ur: 'ڈیلیوری کے وقت مال چیک کر لیں، بعد میں کوئی کلیم قبول نہیں کیا جائے گا۔' },
  { id: 'after-dispatch', group: 'Delivery', en: "Once dispatched, the goods are the dealer's responsibility.", ur: 'روانگی کے بعد مال کی ذمہ داری ڈیلر پر ہوگی۔' },

  // Payment
  { id: 'advance', group: 'Payment', en: 'Payment in advance with the order.', ur: 'ادائیگی آرڈر کے ساتھ پیشگی ہوگی۔' },
  { id: 'due-days', group: 'Payment', en: 'Payment is due within {days} day[s] of the bill date.', ur: 'ادائیگی بل کی تاریخ سے {days} دن کے اندر کرنا ہوگی۔', defaults: { days: '30' } },
  { id: 'cheque-clears', group: 'Payment', en: 'Payment by cheque is accepted only after the cheque clears.', ur: 'چیک کے ذریعے ادائیگی چیک کیش ہونے کے بعد ہی قابلِ قبول ہوگی۔' },
  { id: 'bank-only', group: 'Payment', en: "Make payments only to the company's bank account.", ur: 'ادائیگی صرف کمپنی کے بینک اکاؤنٹ میں کریں۔' },
  { id: 'receipt', group: 'Payment', en: "Do not pay cash to any salesman without the company's receipt.", ur: 'کمپنی کی رسید کے بغیر کسی سیلزمین کو نقد ادائیگی نہ کریں۔' },
  { id: 'bounced', group: 'Payment', en: 'A bounced cheque will be fined Rs {amount}.', ur: 'باؤنس ہونے والے چیک پر {amount} روپے جرمانہ ہوگا۔', defaults: { amount: '1,000' } },
  { id: 'late-no-discount', group: 'Payment', en: 'Late payments will not receive any discount.', ur: 'تاخیر سے ادائیگی کی صورت میں کوئی رعایت نہیں دی جائے گی۔' },
  { id: 'clear-dues', group: 'Payment', en: 'Previous dues must be cleared before a new order.', ur: 'نئے آرڈر سے پہلے سابقہ واجبات ادا کرنا ضروری ہے۔' },

  // Discounts and dealers
  { id: 'no-ad-discount', group: 'Discounts and dealers', standard: true, en: 'No extra discount will be given to any dealer for advertising.', ur: 'اشتہار بازی کی بنیاد پر کسی ڈیلر کو اضافی رعایت نہیں دی جائے گی۔' },
  { id: 'mosques', group: 'Discounts and dealers', standard: true, en: "No discount may be given to mosques or religious institutions without the company's written permission.", ur: 'مساجد اور مذہبی اداروں کو کمپنی کی تحریری اجازت کے بغیر رعایت نہ دی جائے۔' },
  { id: 'cash-discount', group: 'Discounts and dealers', en: '{percent}% discount on cash payment.', ur: 'نقد ادائیگی پر {percent} فیصد رعایت۔', defaults: { percent: '2' } },
  { id: 'volume-discount', group: 'Discounts and dealers', en: '{percent}% discount on orders of {count} fan[s] or more.', ur: '{count} یا اس سے زیادہ پنکھوں کے آرڈر پر {percent} فیصد رعایت۔', defaults: { percent: '3', count: '100' } },
  { id: 'no-undercut', group: 'Discounts and dealers', en: 'Dealers may not sell below the prices in this list.', ur: 'ڈیلر اس لسٹ میں دی گئی قیمتوں سے کم پر فروخت نہیں کر سکتے۔' },
  { id: 'retail-price', group: 'Discounts and dealers', en: 'Dealers must sell at the retail prices printed in this list.', ur: 'ڈیلر اس لسٹ میں درج پرچون قیمتوں پر ہی فروخت کرنے کے پابند ہیں۔' },
  { id: 'discount-on-bill', group: 'Discounts and dealers', en: 'Discount is given only on the bill and not afterwards.', ur: 'رعایت صرف بل پر دی جائے گی، بعد میں نہیں۔' },

  // Prices
  { id: 'no-dimmer', group: 'Prices', standard: true, en: 'Fan prices do not include a dimmer.', ur: 'پنکھے کی قیمت میں ڈمر شامل نہیں ہے۔' },
  { id: 'supersede', group: 'Prices', standard: true, en: 'These prices take effect immediately and cancel all previous price lists.', ur: 'یہ قیمتیں فوری طور پر نافذ العمل ہیں اور سابقہ تمام پرائس لسٹیں منسوخ تصور ہوں گی۔' },
  { id: 'remote', group: 'Prices', standard: true, en: 'A smart / Wi-Fi remote is available for Rs {amount} extra per fan.', ur: 'اسمارٹ / وائی فائی ریموٹ کی سہولت {amount} روپے فی پنکھا اضافی قیمت پر دستیاب ہے۔', defaults: { amount: '1,000' } },
  { id: 'may-change', group: 'Prices', en: 'Prices may change without prior notice.', ur: 'قیمتیں بغیر پیشگی اطلاع کے تبدیل ہو سکتی ہیں۔' },
  { id: 'tax-included', group: 'Prices', en: 'Prices include all taxes.', ur: 'قیمتوں میں تمام ٹیکس شامل ہیں۔' },
  { id: 'tax-excluded', group: 'Prices', en: 'Prices do not include sales tax.', ur: 'قیمتوں میں سیلز ٹیکس شامل نہیں ہے۔' },
  { id: 'ex-factory', group: 'Prices', en: 'Prices are for collection from the factory in Gujranwala.', ur: 'یہ قیمتیں گوجرانوالہ فیکٹری سے وصولی کی بنیاد پر ہیں۔' },
  { id: 'price-on-delivery', group: 'Prices', en: 'The price on the date of delivery will apply.', ur: 'ڈیلیوری کی تاریخ والی قیمت لاگو ہوگی۔' },
  { id: 'rod-capacitor', group: 'Prices', en: 'Fan prices include the rod and the capacitor.', ur: 'پنکھے کی قیمت میں راڈ اور کپیسٹر شامل ہیں۔' },

  // Returns and claims
  { id: 'no-return', group: 'Returns and claims', en: 'Goods once sold will not be taken back or exchanged.', ur: 'فروخت شدہ مال واپس یا تبدیل نہیں ہوگا۔' },
  { id: 'replace-days', group: 'Returns and claims', en: 'A faulty fan will be replaced within {days} day[s] of purchase.', ur: 'خریداری کے {days} دن کے اندر خراب پنکھا تبدیل کر دیا جائے گا۔', defaults: { days: '7' } },
  { id: 'claim-days', group: 'Returns and claims', en: 'Claims must be reported within {days} day[s] of delivery.', ur: 'ڈیلیوری کے {days} دن کے اندر کلیم کی اطلاع دینا ضروری ہے۔', defaults: { days: '3' } },
  { id: 'original-packing', group: 'Returns and claims', en: 'Returned fans must be in their original packing.', ur: 'واپس کیے جانے والے پنکھے اصل پیکنگ میں ہونے چاہئیں۔' },

  // Installation and use
  { id: 'company-rod', group: 'Installation and use', standard: true, en: 'Install the fan only with the rod supplied by the company.', ur: 'پنکھا لگاتے وقت کمپنی کا دیا ہوا راڈ ہی استعمال کریں۔' },
  { id: 'electrician', group: 'Installation and use', en: 'Have the fan installed by a qualified electrician.', ur: 'پنکھا کسی ماہر الیکٹریشن سے لگوائیں۔' },
  { id: 'earth-wire', group: 'Installation and use', en: 'Use a separate earth wire for washing machines.', ur: 'واشنگ مشین کے لیے علیحدہ ارتھ وائر استعمال کریں۔' },
  { id: 'stabilizer', group: 'Installation and use', en: 'Use a voltage stabilizer where the voltage is low.', ur: 'جہاں وولٹیج کم ہو وہاں اسٹیبلائزر استعمال کریں۔' },
  { id: 'square-wave', group: 'Installation and use', en: 'Do not run inverter fans on a UPS with a square wave output.', ur: 'انورٹر پنکھوں کو اسکوائر ویو والے UPS پر نہ چلائیں۔' },
  { id: 'solar', group: 'Installation and use', en: 'Inverter fans can run on solar power.', ur: 'انورٹر پنکھے سولر پر چل سکتے ہیں۔' },

  // Orders and general
  { id: 'approval', group: 'Orders and general', en: "Orders are confirmed only after the company's approval.", ur: 'آرڈر کمپنی کی منظوری کے بعد ہی کنفرم ہوگا۔' },
  { id: 'minimum-order', group: 'Orders and general', en: 'Minimum order is {count} fan[s].', ur: 'کم از کم آرڈر {count} پنکھوں کا ہوگا۔', defaults: { count: '10' } },
  { id: 'colours', group: 'Orders and general', en: 'Colours may differ slightly from the pictures.', ur: 'رنگ تصویروں سے تھوڑے مختلف ہو سکتے ہیں۔' },
  { id: 'courts', group: 'Orders and general', en: 'All disputes are subject to Gujranwala courts only.', ur: 'تمام تنازعات صرف گوجرانوالہ کی عدالتوں کے دائرہ اختیار میں ہوں گے۔' },
  { id: 'change-terms', group: 'Orders and general', en: 'The company may change these terms at any time.', ur: 'کمپنی کسی بھی وقت ان شرائط میں تبدیلی کر سکتی ہے۔' },
  { id: 'helpline', group: 'Orders and general', en: "For complaints, call the company's helpline.", ur: 'شکایت کے لیے کمپنی کی ہیلپ لائن پر کال کریں۔' },
];

const SLOT = /\{(days|years|months|percent|amount|count)\}/g;
// A number as people type it: 7, 30, 1000, 1,000, 2.5
const NUMBER = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';
const WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', fifteen: '15', twenty: '20', thirty: '30', forty: '40', fifty: '50', sixty: '60', ninety: '90', hundred: '100',
};
// "three days" is read as 3 days; the Urdu always shows the digits.
const NUMBER_SOURCE = '(' + NUMBER + '|' + Object.keys(WORDS).join('|') + ')';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Letter case, spacing, curly quotes and a final full stop do not matter when matching. */
const normalise = (text: string) => text.normalize('NFC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/\s+/g, ' ').trim().replace(/\s*[.!]+$/, '').toLowerCase();

type Compiled = { term: LibraryTerm; pattern: RegExp; slots: TermSlot[] };

const COMPILED: Compiled[] = TERM_LIBRARY.map(term => {
  const slots: TermSlot[] = [];
  let source = '';
  let last = 0;
  const text = normalise(term.en);
  for (const match of text.matchAll(SLOT)) {
    source += literal(text.slice(last, match.index));
    source += NUMBER_SOURCE;
    slots.push(match[1] as TermSlot);
    last = match.index! + match[0].length;
  }
  source += literal(text.slice(last));
  return { term, pattern: new RegExp('^' + source + '$'), slots };
});

/** Turns a piece of template text into a pattern: "[s]" is an optional plural, "Rs" may carry a full stop. */
function literal(text: string) {
  return text.split('[s]').map(part => escape(part)
    .replace(/\brs /g, 'rs\\.?\u0000')   // "Rs 1,000", "Rs. 1,000", "Rs1000"
    .replace(/ /g, '\\s+')
    .replace(/\u0000/g, '\\s*')
    .replace(/%/g, '\\s*%'))           // "2%" or "2 %"
    .join('s?');
}

export type TermMatch = { term: LibraryTerm; values: Partial<Record<TermSlot, string>> };

/** Finds the library term a typed English term is, with the numbers it carries. */
export function matchTerm(text: string): TermMatch | null {
  const typed = normalise(text);
  if (!typed) return null;
  for (const { term, pattern, slots } of COMPILED) {
    const found = pattern.exec(typed);
    if (!found) continue;
    const values: Partial<Record<TermSlot, string>> = {};
    let consistent = true;
    slots.forEach((slot, index) => {
      const value = WORDS[found[index + 1]] ?? found[index + 1];
      if (values[slot] !== undefined && values[slot] !== value) consistent = false;
      values[slot] = value;
    });
    if (consistent) return { term, values };
  }
  return null;
}

/** English of a library term with its numbers filled in ("[s]" dropped for 1). */
export function fillEnglish(term: LibraryTerm, values: Partial<Record<TermSlot, string>> = term.defaults ?? {}) {
  let lastValue = '';
  return term.en.replace(/\{(\w+)\}|\[s\]/g, (token, slot?: TermSlot) => {
    if (slot) { lastValue = values[slot] ?? term.defaults?.[slot] ?? ''; return lastValue; }
    return lastValue.replace(/,/g, '') === '1' ? '' : 's';
  });
}

/** Urdu of a library term with the same numbers. */
export function fillUrdu(term: LibraryTerm, values: Partial<Record<TermSlot, string>> = term.defaults ?? {}) {
  return term.ur.replace(SLOT, (_, slot: TermSlot) => values[slot] ?? term.defaults?.[slot] ?? '')
    // "1 پنکھوں کا" is plural; one fan is "1 پنکھے کا". ("1 یا اس سے زیادہ پنکھوں" stays plural.)
    .replace(/(^|\s)1 پنکھوں/g, '$11 پنکھے');
}

/** The Urdu for a typed term, or '' when it is not in the library. */
export function libraryUrdu(text: string) {
  const match = matchTerm(text);
  return match ? fillUrdu(match.term, match.values) : '';
}

