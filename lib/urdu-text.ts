import { TERM_LIBRARY, fillEnglish, fillUrdu, libraryUrdu } from './term-library';

/**
 * English to Urdu for price lists. Product words come from a glossary; other words are spelt in Urdu
 * letters by sound; model codes, sizes and abbreviations (AC, PCB) stay in English letters. Sentences
 * are only converted when they are in the term library (lib/term-library.ts), whose Urdu is written out in full.
 */

const GLOSSARY: Record<string, string> = {
  gms: 'جی ایم ایس', gm: 'جی ایم', cm: 'سی ایم', sp: 'ایس پی', sm: 'ایس ایم', ad: 'اے ڈی',
  ceiling: 'سیلنگ', fan: 'فین', fans: 'فین', pedestal: 'پیڈسٹل', bracket: 'بریکٹ', exhaust: 'ایگزاسٹ',
  plastic: 'پلاسٹک', metal: 'میٹل', steel: 'اسٹیل', body: 'باڈی', washing: 'واشنگ', machine: 'مشین', dryer: 'ڈرائر',
  madhani: 'مدھانی', electric: 'برقی', heavy: 'ہیوی', duty: 'ڈیوٹی', motor: 'موٹر', model: 'ماڈل', mega: 'میگا',
  smile: 'سمائل', horizone: 'ہورائزن', horizon: 'ہورائزن', icon: 'آئیکون', magnum: 'میگنم', prince: 'پرنس',
  golden: 'گولڈن', gold: 'گولڈ', silver: 'سلور', supreme: 'سپریم', deluxe: 'ڈیلکس', tulip: 'ٹیولپ',
  inverter: 'انورٹر', solar: 'سولر', window: 'ونڈو', wall: 'وال', room: 'روم', cooler: 'کولر', heater: 'ہیٹر',
  remote: 'ریموٹ', copper: 'کاپر', standard: 'اسٹینڈرڈ', simple: 'سادہ', plain: 'سادہ', design: 'ڈیزائن',
  new: 'نیا', black: 'بلیک', white: 'وائٹ', brown: 'براؤن', red: 'ریڈ', blue: 'بلیو', wood: 'ووڈ', wooden: 'ووڈن',
  light: 'لائٹ', speed: 'اسپیڈ', high: 'ہائی', low: 'لو', energy: 'انرجی', saver: 'سیور', table: 'ٹیبل', stand: 'اسٹینڈ',
  size: 'سائز', kitchen: 'کچن', bathroom: 'باتھ روم', glass: 'گلاس', louver: 'لوور', fancy: 'فینسی', super: 'سپر',
  classic: 'کلاسک', royal: 'رائل', crown: 'کراؤن', star: 'اسٹار', plus: 'پلس', pro: 'پرو', max: 'میکس', mini: 'منی',
  jumbo: 'جمبو', and: 'اور', with: 'مع', without: 'بغیر', only: 'صرف', price: 'قیمت', set: 'سیٹ', piece: 'پیس',
  blade: 'بلیڈ', blades: 'بلیڈ', net: 'نیٹ', grill: 'گرل', dimmer: 'ڈمر', rod: 'راڈ', capacitor: 'کپیسٹر',
  automatic: 'آٹومیٹک', semi: 'سیمی', twin: 'ٹوئن', tub: 'ٹب', single: 'سنگل', double: 'ڈبل', iron: 'استری',
  geyser: 'گیزر', oven: 'اوون', juicer: 'جوسر', blender: 'بلینڈر', chopper: 'چوپر', mixer: 'مکسر',
  continued: 'جاری', smart: 'اسمارٹ', wifi: 'وائی فائی', bldc: 'BLDC', dc: 'DC', ac: 'AC', led: 'LED', pcb: 'PCB',
};

const DIGRAPHS: [string, string][] = [
  ['sh', 'ش'], ['ch', 'چ'], ['th', 'تھ'], ['kh', 'خ'], ['gh', 'غ'], ['ph', 'ف'], ['ck', 'ک'], ['qu', 'کو'],
  ['ee', 'ی'], ['ea', 'ی'], ['oo', 'و'], ['ou', 'او'], ['ai', 'ے'], ['ay', 'ے'], ['oa', 'و'], ['ie', 'ی'], ['ey', 'ی'],
];
const CONSONANTS: Record<string, string> = {
  b: 'ب', d: 'ڈ', f: 'ف', g: 'گ', h: 'ہ', j: 'ج', k: 'ک', l: 'ل', m: 'م', n: 'ن', p: 'پ', q: 'ک', r: 'ر',
  s: 'س', t: 'ٹ', v: 'و', w: 'و', x: 'کس', z: 'ز',
};
const VOWELS = 'aeiou';

/** Spells an English word in Urdu letters by sound. Rough for unusual words; the Urdu box can correct it. */
export function transliterate(word: string): string {
  const w = word.toLowerCase();
  let out = '';
  let i = 0;
  while (i < w.length) {
    const first = i === 0;
    const pair = DIGRAPHS.find(([key]) => w.startsWith(key, i));
    if (pair) {
      const vowel = VOWELS.includes(pair[0][0]);
      out += (first && vowel ? 'ا' : '') + (first && pair[1] === 'ی' ? 'ی' : pair[1]);
      i += 2;
      continue;
    }
    const c = w[i];
    const last = i === w.length - 1;
    if (c === w[i + 1] && !VOWELS.includes(c)) { i++; continue; }
    if (VOWELS.includes(c)) {
      if (first) out += { a: 'ا', e: 'ای', i: 'ا', o: 'او', u: 'ا' }[c]!;
      else if (last) out += c === 'e' && w.length > 2 ? '' : { a: 'ا', e: 'ی', i: 'ی', o: 'و', u: 'و' }[c]!;
      else if (c === 'e' && w.slice(i + 1) === 'r') out += '';
      else out += { a: 'ا', e: 'ی', i: 'ی', o: 'و', u: 'و' }[c]!;
    } else if (c === 'c') out += 'eiy'.includes(w[i + 1] ?? '') ? 'س' : 'ک';
    else if (c === 'y') out += first ? 'ی' : 'ی';
    else if (c === 'h' && last) out += 'ہ';
    else out += CONSONANTS[c] ?? c;
    i++;
  }
  return out;
}

const PUNCTUATION: Record<string, string> = { '.': '۔', ',': '،', '?': '؟', ';': '؛' };

/** Converts a short English phrase (a heading or product description) to Urdu. */
export function toUrdu(text: string): string {
  if (!text.trim()) return '';
  if (/[\u0600-\u06FF]/.test(text)) return text;
  const sentence = libraryUrdu(text);
  if (sentence) return sentence;
  const word = (part: string) => {
    const known = GLOSSARY[part.toLowerCase()];
    if (known) return known;
    if (/^[A-Z]{2,5}$/.test(part)) return part;
    return /^[A-Za-z']+$/.test(part) ? transliterate(part.replace(/'/g, '')) : part;
  };
  // Codes and sizes with digits (GM-1600, 56", 10.5) stay as written; other words are converted part by part.
  return text.replace(/[A-Za-z0-9][A-Za-z0-9/"'-]*(?:\.\d+)?|[.,?;]/g, token => {
    if (PUNCTUATION[token]) return PUNCTUATION[token];
    if (/\d/.test(token)) return token;
    return token.split(/([-/])/).map(part => part === '-' || part === '/' ? part : word(part)).join('');
  });
}

/** Whether `toUrdu` has a full translation of this sentence: it is a term from the term library. */
export const hasStandardUrdu = (text: string) => Boolean(libraryUrdu(text));

/** The 12 terms a new price list starts with, in printing order. */
const STANDARD_ORDER = ['copper-winding', 'pcb-void', 'after-warranty', 'exhaust-motor', 'send-motor', 'misuse', 'company-rod', 'remote', 'no-dimmer', 'no-ad-discount', 'mosques', 'supersede'];
export const STANDARD_TERMS: { en: string; ur: string }[] = STANDARD_ORDER.map(id => {
  const term = TERM_LIBRARY.find(entry => entry.id === id)!;
  return { en: fillEnglish(term), ur: fillUrdu(term) };
});
