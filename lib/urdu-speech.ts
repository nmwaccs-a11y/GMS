/** Urdu wording for spoken reminders: numbers as words (lakh and crore), and the overdue templates. */

const UNDER_100 = [
  'صفر', 'ایک', 'دو', 'تین', 'چار', 'پانچ', 'چھ', 'سات', 'آٹھ', 'نو',
  'دس', 'گیارہ', 'بارہ', 'تیرہ', 'چودہ', 'پندرہ', 'سولہ', 'سترہ', 'اٹھارہ', 'انیس',
  'بیس', 'اکیس', 'بائیس', 'تئیس', 'چوبیس', 'پچیس', 'چھبیس', 'ستائیس', 'اٹھائیس', 'انتیس',
  'تیس', 'اکتیس', 'بتیس', 'تینتیس', 'چونتیس', 'پینتیس', 'چھتیس', 'سینتیس', 'اڑتیس', 'انتالیس',
  'چالیس', 'اکتالیس', 'بیالیس', 'تینتالیس', 'چوالیس', 'پینتالیس', 'چھیالیس', 'سینتالیس', 'اڑتالیس', 'انچاس',
  'پچاس', 'اکیاون', 'باون', 'تریپن', 'چون', 'پچپن', 'چھپن', 'ستاون', 'اٹھاون', 'انسٹھ',
  'ساٹھ', 'اکسٹھ', 'باسٹھ', 'تریسٹھ', 'چونسٹھ', 'پینسٹھ', 'چھیاسٹھ', 'سڑسٹھ', 'اڑسٹھ', 'انہتر',
  'ستر', 'اکہتر', 'بہتر', 'تہتر', 'چوہتر', 'پچھتر', 'چھہتر', 'ستتر', 'اٹھہتر', 'اناسی',
  'اسی', 'اکیاسی', 'بیاسی', 'تراسی', 'چوراسی', 'پچاسی', 'چھیاسی', 'ستاسی', 'اٹھاسی', 'نواسی',
  'نوے', 'اکانوے', 'بانوے', 'ترانوے', 'چورانوے', 'پچانوے', 'چھیانوے', 'ستانوے', 'اٹھانوے', 'ننانوے',
];

/** A whole number in Urdu words, in the lakh and crore system: 406500 → "چار لاکھ چھ ہزار پانچ سو". */
export function urduNumber(value: number): string {
  let rest = Math.floor(Math.abs(value));
  if (rest < 100) return UNDER_100[rest];
  const parts: string[] = [];
  const crore = Math.floor(rest / 10_000_000); rest %= 10_000_000;
  const lakh = Math.floor(rest / 100_000); rest %= 100_000;
  const thousand = Math.floor(rest / 1000); rest %= 1000;
  const hundred = Math.floor(rest / 100); rest %= 100;
  if (crore) parts.push(urduNumber(crore), 'کروڑ');
  if (lakh) parts.push(UNDER_100[lakh], 'لاکھ');
  if (thousand) parts.push(UNDER_100[thousand], 'ہزار');
  if (hundred) parts.push(UNDER_100[hundred], 'سو');
  if (rest) parts.push(UNDER_100[rest]);
  return parts.join(' ');
}

/** Rupees as spoken: rounded to the nearest hundred, which is how amounts are said aloud. */
export function urduRupees(amount: number) {
  const rounded = Math.round(amount / 100) * 100;
  return (rounded > 0 ? urduNumber(rounded) : urduNumber(Math.round(amount))) + ' روپے';
}

/** "Indus Fans owes 5 lakh rupees, overdue for 10 days." */
export function overdueCustomerSpeech(name: string, amount: number, days: number) {
  const since = days === 1 ? 'ایک دن' : urduNumber(days) + ' دن';
  return `${name} کے ذمے ${urduRupees(amount)} کی ادائیگی ${since} سے واجب الادا ہے۔`;
}

/** "3 companies have overdue payments, PKR 6 lakh 24 thousand in total." */
export function overdueSummarySpeech(customers: number, amount: number) {
  const who = customers === 1 ? 'ایک کمپنی کی ادائیگی واجب الادا ہے۔' : `${urduNumber(customers)} کمپنیوں کی ادائیگیاں واجب الادا ہیں۔`;
  return `توجہ فرمائیں۔ ${who} کل رقم ${urduRupees(amount)} ہے۔`;
}

const escapeXml = (text: string) => text.replace(/[<>&'"]/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char]!);

/** The request Azure Speech reads aloud: Urdu (Pakistan), slightly slower than normal for clarity. */
export function azureSpeechSsml(text: string, voice = 'ur-PK-UzmaNeural') {
  const lang = /^[a-z]{2}-[A-Z]{2}/.exec(voice)?.[0] ?? 'ur-PK';
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">`
    + `<voice name="${escapeXml(voice)}"><prosody rate="-5%">${escapeXml(text)}</prosody></voice></speak>`;
}
