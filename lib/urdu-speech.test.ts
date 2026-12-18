import assert from 'node:assert/strict';
import test from 'node:test';
import { azureSpeechSsml, overdueCustomerSpeech, overdueSummarySpeech, urduNumber, urduRupees } from './urdu-speech';

test('numbers read in Urdu words with lakh and crore', () => {
  assert.equal(urduNumber(0), 'صفر');
  assert.equal(urduNumber(10), 'دس');
  assert.equal(urduNumber(99), 'ننانوے');
  assert.equal(urduNumber(100), 'ایک سو');
  assert.equal(urduNumber(17_900), 'سترہ ہزار نو سو');
  assert.equal(urduNumber(406_500), 'چار لاکھ چھ ہزار پانچ سو');
  assert.equal(urduNumber(12_345_678), 'ایک کروڑ تئیس لاکھ پینتالیس ہزار چھ سو اٹھہتر');
  assert.equal(urduNumber(1_250_000_000), 'ایک سو پچیس کروڑ');
});

test('amounts round to the nearest hundred and templates fill in', () => {
  assert.equal(urduRupees(106_049), 'ایک لاکھ چھ ہزار روپے');
  assert.equal(urduRupees(40), 'چالیس روپے');
  assert.equal(overdueCustomerSpeech('انڈس فینز', 500_000, 10), 'انڈس فینز کے ذمے پانچ لاکھ روپے کی ادائیگی دس دن سے واجب الادا ہے۔');
  assert.equal(overdueCustomerSpeech('Indus Fans', 400_000, 1), 'Indus Fans کے ذمے چار لاکھ روپے کی ادائیگی ایک دن سے واجب الادا ہے۔');
  assert.equal(overdueSummarySpeech(3, 624_000), 'توجہ فرمائیں۔ تین کمپنیوں کی ادائیگیاں واجب الادا ہیں۔ کل رقم چھ لاکھ چوبیس ہزار روپے ہے۔');
  assert.equal(overdueSummarySpeech(1, 500_000), 'توجہ فرمائیں۔ ایک کمپنی کی ادائیگی واجب الادا ہے۔ کل رقم پانچ لاکھ روپے ہے۔');
});

test('Azure speech requests name the voice and escape the text', () => {
  const ssml = azureSpeechSsml('A & B <کمپنی>');
  assert.match(ssml, /xml:lang="ur-PK"/);
  assert.match(ssml, /<voice name="ur-PK-UzmaNeural">/);
  assert.match(ssml, /A &amp; B &lt;کمپنی&gt;/);
  assert.match(azureSpeechSsml('x', 'ur-PK-AsadNeural'), /ur-PK-AsadNeural/);
});
