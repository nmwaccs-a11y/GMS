import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { TranslationError, forgetFreeModels, pickFreeModels, translateToUrdu } from './openrouter';
import { cleanUrdu, readUrduReply, readUrduRequest, urduKey } from './urdu';
import { fillPriceListUrdu, knownPriceListUrdu, normalizePriceList, priceListTemplate, priceListUrduGaps } from './price-lists';
import { missingUrdu } from './price-list-paper';

const UR: Record<string, string> = { 'Royal Breeze': 'رائل بریز', 'Turbo': 'ٹربو', '100% copper': '100% کاپر' };
const TEXTS = Object.keys(UR);
const say = (texts: string[], urdu = (en: string) => UR[en]) => JSON.stringify({ translations: texts.map((en, index) => ({ n: index + 1, urdu: urdu(en) })) });

type Sent = { model?: string; models?: string[]; response_format?: unknown; texts: string[] };
type Answer = { status?: number; body: unknown } | Error;
/** A stand-in for OpenRouter: serves a model list and one answer after another. */
function openRouter(answers: ((sent: Sent) => Answer)[], models: unknown = Array.from({ length: 12 }, (_, n) => ({ id: 'lab/m' + (n + 1) + ':free' }))) {
  const sent: Sent[] = [];
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const ask = async (url: string, init: RequestInit) => {
    assert.ok(url.startsWith('https://openrouter.ai/api/v1/'));
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer test');
    if (url.includes('/models?')) return models === null ? reply(500, {}) : reply(200, { data: models });
    const body = JSON.parse(String(init.body));
    const request = { ...body, texts: JSON.parse(body.messages[1].content).texts.map((row: { text: string }) => row.text) } as Sent;
    sent.push(request);
    const answer = (answers[sent.length - 1] ?? answers.at(-1)!)(request);
    if (answer instanceof Error) throw answer;
    return reply(answer.status ?? 200, answer.body);
  };
  return { sent, ask };
}
const good = (sent: Sent): Answer => ({ body: { model: 'x', choices: [{ message: { content: say(sent.texts) } }] } });
const content = (text: string | ((sent: Sent) => string)) => (sent: Sent): Answer => ({ body: { choices: [{ message: { content: typeof text === 'string' ? text : text(sent) } }] } });
const fails = (code: number, message = 'no') => (): Answer => ({ status: code, body: { error: { code, message } } });
const translate = (fake: ReturnType<typeof openRouter>, timeLimit?: number) => translateToUrdu('test', { texts: TEXTS, known: [] }, { fetch: fake.ask, timeLimit });

beforeEach(forgetFreeModels);
console.error = () => {};

test('only free models that write text are used, in the order given', () => {
  const now = Date.parse('2026-12-24');
  assert.deepEqual(pickFreeModels([
    { id: 'a/best:free', architecture: { output_modalities: ['text'] }, context_length: 100_000, expiration_date: null },
    { id: 'a/paid' }, { id: 'openrouter/free' }, { id: 'a/coder:free' }, { id: 'a/guard-2:free' },
    { id: 'a/draws:free', architecture: { output_modalities: ['image', 'text'] } }, { id: 'a/tiny:free', context_length: 4_000 },
    { id: 'a/gone:free', expiration_date: '2026-12-01' }, { id: 'a/leaving:free', expiration_date: '2027-01-10' }, null, 'x',
  ], now), ['a/best:free', 'a/leaving:free']);
  assert.deepEqual(pickFreeModels('nonsense'), []);
});

test('a good first answer is used and nothing paid is ever asked for', async () => {
  const fake = openRouter([good]);
  assert.deepEqual(await translate(fake), TEXTS.map(en => ({ en, ur: UR[en] })));
  assert.equal(fake.sent.length, 1);
  assert.deepEqual(fake.sent[0].models, ['lab/m1:free', 'lab/m2:free', 'lab/m3:free']);
});

test('it moves to other free models on busy, broken, empty, refused or unreachable answers', async () => {
  for (const bad of [fails(429, 'Provider returned error'), fails(503), fails(404, 'No endpoints found'), content(''), content('Sorry, I cannot.'), () => new TypeError('network'),
    () => ({ body: { error: { code: 502, message: 'upstream' } } }), () => ({ body: { choices: [{ error: { code: 502, message: 'x' }, message: { content: '' } }] } }),
    content(sent => say(sent.texts, () => 'शाही हवा')), content(sent => say(sent.texts, en => en))] as ((sent: Sent) => Answer)[]) {
    forgetFreeModels();
    const fake = openRouter([bad, bad, good]);
    assert.equal((await translate(fake)).length, TEXTS.length);
    const asked = fake.sent.flatMap(sent => sent.models ?? [sent.model!]);
    assert.equal(new Set(asked).size, 9);
    assert.ok(asked.every(id => id.endsWith(':free')));
  }
});

test('good lines are kept and only the rest is asked again', async () => {
  const fake = openRouter([content(sent => say(sent.texts, en => en === 'Turbo' ? UR[en] : 'hello')), good]);
  assert.equal((await translate(fake)).length, 3);
  assert.deepEqual(fake.sent[1].texts, ['Royal Breeze', '100% copper']);
  // What no model could write is simply missing, so the person can type it.
  forgetFreeModels();
  assert.deepEqual(await translate(openRouter([content(sent => say(sent.texts, en => en === 'Turbo' ? UR[en] : ''))])), [{ en: 'Turbo', ur: UR.Turbo }]);
});

test('the free router is the last try, and the only one when the list cannot be read', async () => {
  const last = openRouter([fails(503), fails(503), fails(503), good]);
  assert.equal((await translate(last)).length, 3);
  assert.equal(last.sent[3].model, 'openrouter/free');
  assert.equal(last.sent[3].response_format, undefined);
  forgetFreeModels();
  const unlisted = openRouter([good], null);
  assert.equal((await translate(unlisted)).length, 3);
  assert.deepEqual(unlisted.sent.map(sent => sent.model), ['openrouter/free']);
});

test('a problem with the account stops at once and says what to do', async () => {
  for (const [status, message, tries, says] of [
    [401, 'User not found', 1, /OPENROUTER_API_KEY/], [402, 'Insufficient credits', 1, /negative balance/],
    [429, 'Rate limit exceeded: free-models-per-day', 1, /used up/], [429, 'Rate limit exceeded: free-models-per-min', 1, /Wait a minute/],
    [429, 'Provider returned error', 4, /busy/], [404, 'No endpoints found matching your data policy', 4, /privacy/], [500, 'oops', 4, /None of the free models/],
  ] as const) {
    forgetFreeModels();
    const fake = openRouter([fails(status, message)]);
    await assert.rejects(translate(fake), (error: TranslationError) => error instanceof TranslationError && says.test(error.message));
    assert.equal(fake.sent.length, tries, message);
  }
});

test('slow models are cut off so the whole answer stays inside the time limit', async () => {
  const slow = async (url: string, init: RequestInit) => url.includes('/models?') ? new Response('{}')
    : new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)));
  const start = Date.now();
  await assert.rejects(translateToUrdu('test', { texts: TEXTS, known: [] }, { fetch: slow, timeLimit: 1_200 }), /took too long/);
  assert.ok(Date.now() - start < 2_000);
});

test('an answer is made ready to print or turned down', () => {
  assert.equal(cleanUrdu('Royal', ' "رائل  بریز" '), 'رائل بریز');
  assert.equal(cleanUrdu('AC 220v', 'اے سی ۲۲۰ وولٹ'), 'اے سی 220 وولٹ');
  assert.equal(cleanUrdu('Fan', 'فين كي'), 'فین کی');
  assert.equal(cleanUrdu('100% copper winding', 'کاپر وائنڈنگ'), null);
  assert.equal(cleanUrdu('100% copper winding', '10% کاپر وائنڈنگ'), null);
  assert.equal(cleanUrdu('SP 4 Blade', 'ایس پی فور بلیڈ'), 'ایس پی فور بلیڈ');
  for (const bad of ['', 'Royal', 'शाही', 'fan Royal Breeze فین', 'فین '.repeat(40), null, 5]) assert.equal(cleanUrdu('Royal', bad), null);
});

test('JSON is found inside thinking, words or a code block', () => {
  const json = say(['Turbo']);
  for (const reply of [json, '```json\n' + json + '\n```', '<think>{"translations": no}</think>Here: ' + json, 'I will use {n} as asked. ' + json]) {
    assert.deepEqual(readUrduReply(['Turbo'], reply), [{ en: 'Turbo', ur: UR.Turbo }]);
  }
  assert.deepEqual(readUrduReply(['Turbo'], '{"translations":[{"n":7,"urdu":"ٹربو"},{"urdu":"ٹربو"},null]}'), []);
});

test('a request keeps only short text in the expected shape', () => {
  assert.deepEqual(readUrduRequest(null), { texts: [], known: [] });
  const request = readUrduRequest({ texts: [' A  b ', 'A b', '', ...Array(50).fill(0).map((_, n) => 'x' + n), 'y'.repeat(900)], known: [{ en: 'a', ur: '' }, null, { en: 'a', ur: 'اے' }] });
  assert.ok(request.texts.length <= 20 && request.texts[0] === 'A b');
  assert.deepEqual(request.known, [{ en: 'a', ur: 'اے' }]);
});

test('the list fills only its gaps, reuses known spellings and never changes typed Urdu', () => {
  const list = priceListTemplate('2026-12-24');
  assert.deepEqual(priceListUrduGaps(list), []);
  list.sections[0].rows[0] = { ...list.sections[0].rows[0], description: 'Royal Breeze', descriptionUr: '' };
  list.sections[0].rows[1] = { ...list.sections[0].rows[1], description: 'royal  breeze', descriptionUr: undefined };
  list.sections[1].title = 'Turbo';
  delete list.sections[1].titleUr;
  list.terms.push({ id: 't', text: '100% copper' });
  assert.deepEqual(priceListUrduGaps(list).map(gap => [gap.kind, gap.en]), [['Product', 'Royal Breeze'], ['Heading', 'Turbo'], ['Term', '100% copper']]);
  const before = structuredClone(list);
  const filled = normalizePriceList(fillPriceListUrdu(list, [...TEXTS.map(en => ({ en, ur: UR[en] })), { en: 'Prince', ur: 'غلط' }]));
  assert.deepEqual(list, before);
  assert.equal(missingUrdu(filled), 0);
  assert.equal(filled.sections[0].rows[1].descriptionUr, UR['Royal Breeze']);
  assert.equal(filled.sections[0].rows.find(row => row.description === 'Prince')!.descriptionUr, 'پرنس');
  assert.equal(filled.terms.at(-1)!.textUr, UR['100% copper']);
  // A spelling saved in this list wins over other lists and the standard one.
  const other = priceListTemplate('2026-12-24');
  other.sections[0].rows[1].descriptionUr = 'ڈی لکس';
  const own = priceListTemplate('2026-12-24');
  assert.equal(knownPriceListUrdu({ sections: [], terms: [] }, [other]).get(urduKey('DELUXE'))!.ur, 'ڈی لکس');
  assert.equal(knownPriceListUrdu(own, [other]).get('deluxe')!.ur, 'ڈیلکس');
});
