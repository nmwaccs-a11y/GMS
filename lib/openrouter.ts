import { URDU_INSTRUCTIONS, readUrduReply, urduPrompt, type UrduPair, type UrduRequest } from './urdu';

/**
 * Translates with OpenRouter's free models, switching by itself between whichever are available.
 * Only models marked ":free" and OpenRouter's own free router are ever asked, so a request never costs money.
 */
const API = 'https://openrouter.ai/api/v1';
/** Picks any free model at random, weak ones too. Used only when the list of free models cannot be read. */
const FREE_ROUTER = 'openrouter/free';
/** OpenRouter moves down a short list of models by itself when one is busy, down or refuses. */
const MODELS_PER_TRY = 3;
/** Failed requests may count towards the daily free limit, so there is a stop to them. */
const TRIES = 5;
const LIST_LIFETIME_MS = 60 * 60_000;
/** Everything together stays inside the route's 60 seconds. */
export const TIME_LIMIT_MS = 50_000;

export class TranslationError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Options = { fetch?: Fetch; timeLimit?: number; pause?: number };
type ApiModel = { id?: unknown; architecture?: { output_modalities?: unknown }; context_length?: unknown; expiration_date?: unknown; reasoning?: { mandatory?: unknown } | null };
/** `thinks`: the model cannot answer without thinking first, which is slow. */
export type FreeModel = { id: string; thinks: boolean };
type Problem = { status?: number; message: string };

let list: { models: FreeModel[]; until: number } | null = null;
export const forgetFreeModels = () => { list = null; };

/** General models trained on many languages, best at Urdu first. OpenRouter has no language score for its free models. */
const FAMILIES = [/gemma|gemini/i, /qwen|glm|gpt|llama|mistral|deepseek|command|aya|claude|kimi/i];
/** Made for code, tools or safety checks, or too small to write good Urdu. */
const UNSUITABLE = /cod(e|er|ing)\b|tool|guard|safety|moderation|embed|rerank|nano|tiny|lightning|[-_](\d\.\d+|[0-4])b\b/i;

/** The free models that can write Urdu: the most suitable families first, otherwise in the order given. */
export function pickFreeModels(models: unknown, now = Date.now()): FreeModel[] {
  const rank = (id: string) => { const found = FAMILIES.findIndex(family => family.test(id)); return found < 0 ? FAMILIES.length : found; };
  return (Array.isArray(models) ? models as ApiModel[] : []).filter(model => {
    // A name that starts with "~" is a second name for a model that is listed anyway.
    if (typeof model?.id !== 'string' || !model.id.endsWith(':free') || /^(openrouter\/|~)/.test(model.id)) return false;
    const writes = model.architecture?.output_modalities;
    if (Array.isArray(writes) && !(writes.length === 1 && writes[0] === 'text')) return false;
    if (typeof model.context_length === 'number' && model.context_length < 16_000) return false;
    const leaves = typeof model.expiration_date === 'string' ? Date.parse(model.expiration_date) : NaN;
    return !(leaves <= now) && !UNSUITABLE.test(model.id);
  }).map(model => ({ id: model.id as string, thinks: model.reasoning?.mandatory === true })).sort((a, b) => rank(a.id) - rank(b.id));
}

async function freeModels(key: string, ask: Fetch): Promise<FreeModel[]> {
  if (list && list.until > Date.now()) return list.models;
  try {
    const response = await ask(API + '/models?max_price=0&output_modalities=text&sort=top-weekly', {
      headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return [];
    const models = pickFreeModels((await response.json() as { data?: unknown }).data);
    if (models.length) list = { models, until: Date.now() + LIST_LIFETIME_MS };
    return models;
  } catch {
    return []; // The free router below does not need the list.
  }
}

/** One request. Returns the usable translations, or what went wrong. */
async function attempt(key: string, models: string[], thinks: boolean, request: UrduRequest, ask: Fetch, limit: number): Promise<{ pairs: UrduPair[]; problem?: Problem }> {
  try {
    const response = await ask(API + '/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(limit),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(models.length > 1 ? { models } : { model: models[0] }),
        messages: [{ role: 'system', content: URDU_INSTRUCTIONS }, { role: 'user', content: urduPrompt(request) }],
        temperature: 0.2,
        // Without thinking a good model answers in about 5 seconds, with it in 25 or more.
        reasoning: thinks ? { effort: 'low', exclude: true } : { enabled: false },
        // No response_format: many free models lack it, and the reply is read and checked either way.
      }),
    });
    const body = await response.json().catch(error => { if (error instanceof SyntaxError) return null; throw error; }) as {
      model?: string; error?: { code?: unknown; message?: unknown };
      choices?: { message?: { content?: unknown }; error?: { code?: unknown; message?: unknown } }[];
    } | null;
    // A model that fails part-way is reported inside a normal answer.
    const error = body?.error ?? body?.choices?.[0]?.error;
    if (!response.ok || error) return { pairs: [], problem: { status: Number(error?.code) || response.status, message: String(error?.message ?? '') } };
    const content = body?.choices?.[0]?.message?.content;
    const reply = Array.isArray(content) ? content.map(part => String(part?.text ?? '')).join('') : String(content ?? '');
    const pairs = readUrduReply(request.texts, reply);
    return { pairs, ...(pairs.length < request.texts.length ? { problem: { message: (body?.model ?? 'model') + ' gave ' + pairs.length + ' of ' + request.texts.length } } : {}) };
  } catch (error) {
    const timedOut = (error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError';
    return { pairs: [], problem: { status: timedOut ? 504 : 503, message: timedOut ? 'timed out' : 'could not be reached' } };
  }
}

/**
 * Urdu for each text. Each try keeps the good answers and asks different models for the rest.
 * Texts no model could write are left out of the result; when there are none at all it says why.
 */
export async function translateToUrdu(key: string, request: UrduRequest, options: Options = {}): Promise<UrduPair[]> {
  const ask: Fetch = options.fetch ?? ((url, init) => fetch(url, init));
  const deadline = Date.now() + (options.timeLimit ?? TIME_LIMIT_MS);
  const free = await freeModels(key, ask);
  const split = (thinks: boolean) => {
    const ids = free.filter(model => model.thinks === thinks).map(model => model.id);
    return Array.from({ length: Math.ceil(ids.length / MODELS_PER_TRY) }, (_, index) => ({ thinks, models: ids.slice(index * MODELS_PER_TRY, (index + 1) * MODELS_PER_TRY) }));
  };
  // A busy model is often free a moment later, so the quick ones get a second turn before the slow ones get a first.
  const quick = split(false);
  const groups = [...quick, ...quick, ...split(true)];
  if (!groups.length) groups.push({ thinks: false, models: [FREE_ROUTER] });

  const done: UrduPair[] = [];
  const problems: Problem[] = [];
  let left = request.texts;
  for (let index = 0; index < TRIES && left.length; index++) {
    if (index && index % (quick.length || groups.length) === 0) await new Promise(resolve => setTimeout(resolve, options.pause ?? 2_000));
    const time = deadline - Date.now();
    if (time < 1_000) break;
    const { models, thinks } = groups[index % groups.length];
    // Never let one slow model use up the time of the next.
    const { pairs, problem } = await attempt(key, models, thinks, { ...request, texts: left }, ask, Math.max(1_000, Math.min(25_000, time * 0.6)));
    done.push(...pairs);
    const found = new Set(pairs.map(pair => pair.en));
    left = left.filter(text => !found.has(text));
    if (problem) {
      problems.push(problem);
      console.error('OpenRouter:', models.join(', '), problem.status ?? '', problem.message.slice(0, 300));
      if (accountProblem(problem)) break; // Another model cannot fix the key or the daily limit.
    }
  }
  if (!done.length && request.texts.length) throw explain(problems);
  return done;
}

const dailyLimit = (problem: Problem) => /free-models-per-day/i.test(problem.message);
const accountProblem = (problem: Problem) => problem.status === 401 || problem.status === 402 || /free-models-per-(day|min)/i.test(problem.message);

function explain(problems: Problem[]) {
  const has = (test: (problem: Problem) => boolean) => problems.some(test);
  if (has(problem => problem.status === 401)) return new TranslationError(502, 'OpenRouter did not accept the key. Check OPENROUTER_API_KEY in Vercel, then redeploy.');
  if (has(problem => problem.status === 402)) return new TranslationError(502, 'The OpenRouter account has a negative balance, which blocks the free models too. Check it at openrouter.ai/credits.');
  if (has(dailyLimit)) return new TranslationError(429, 'Today’s free translations are used up. They start again at 5 in the morning, Pakistan time.');
  if (has(problem => problem.status === 404 && /data policy|privacy|guardrail/i.test(problem.message))) {
    return new TranslationError(502, 'Your OpenRouter privacy settings block the free models. Allow free model training at openrouter.ai/settings/privacy, then try again.');
  }
  if (has(problem => problem.status === 429)) return new TranslationError(429, 'The free models are busy right now. Wait a minute and try again.');
  if (problems.every(problem => problem.status === 504)) return new TranslationError(504, 'The free models took too long to answer. Try again.');
  return new TranslationError(503, 'None of the free models gave usable Urdu just now. Try again in a minute.');
}
