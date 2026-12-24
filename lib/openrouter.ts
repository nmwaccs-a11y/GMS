import { URDU_INSTRUCTIONS, URDU_SCHEMA, readUrduReply, urduPrompt, type UrduPair, type UrduRequest } from './urdu';

/**
 * Translates with OpenRouter's free models, switching by itself between whichever are available.
 * Only models marked ":free" and OpenRouter's own free router are ever asked, so a request never costs money.
 */
const API = 'https://openrouter.ai/api/v1';
/** Picks any free model that is up. Used last, or when the list of free models cannot be read. */
const FREE_ROUTER = 'openrouter/free';
/** OpenRouter moves down a short list of models by itself when one is busy, down or refuses. */
const MODELS_PER_TRY = 3;
const TRIES = 3;
const LIST_LIFETIME_MS = 60 * 60_000;
/** Everything together stays inside the route's 60 seconds. */
export const TIME_LIMIT_MS = 50_000;

export class TranslationError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Options = { fetch?: Fetch; timeLimit?: number };
type ApiModel = { id?: unknown; architecture?: { output_modalities?: unknown }; context_length?: unknown; expiration_date?: unknown };
type Problem = { status?: number; message: string };

let list: { ids: string[]; until: number } | null = null;
export const forgetFreeModels = () => { list = null; };

/** The free models that write text, the ones best at languages other than English first. */
export function pickFreeModels(models: unknown, now = Date.now()): string[] {
  return (Array.isArray(models) ? models as ApiModel[] : []).filter(model => {
    if (typeof model?.id !== 'string' || !model.id.endsWith(':free') || model.id.startsWith('openrouter/')) return false;
    const writes = model.architecture?.output_modalities;
    if (Array.isArray(writes) && !(writes.length === 1 && writes[0] === 'text')) return false;
    if (typeof model.context_length === 'number' && model.context_length < 16_000) return false;
    const leaves = typeof model.expiration_date === 'string' ? Date.parse(model.expiration_date) : NaN;
    // Models for code, safety checks and the like do not translate well.
    return !(leaves <= now) && !/cod(e|er|ing)\b|guard|safety|moderation|embed|rerank/i.test(model.id);
  }).map(model => model.id as string);
}

async function freeModels(key: string, ask: Fetch): Promise<string[]> {
  if (list && list.until > Date.now()) return list.ids;
  try {
    const response = await ask(API + '/models?max_price=0&output_modalities=text&sort=multilingual-high-to-low', {
      headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return [];
    const ids = pickFreeModels((await response.json() as { data?: unknown }).data);
    if (ids.length) list = { ids, until: Date.now() + LIST_LIFETIME_MS };
    return ids;
  } catch {
    return []; // The free router below does not need the list.
  }
}

/** One request. Returns the usable translations, or what went wrong. */
async function attempt(key: string, models: string[], request: UrduRequest, ask: Fetch, limit: number): Promise<{ pairs: UrduPair[]; problem?: Problem }> {
  const router = models[0] === FREE_ROUTER;
  try {
    const response = await ask(API + '/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(limit),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(models.length > 1 ? { models } : { model: models[0] }),
        messages: [{ role: 'system', content: URDU_INSTRUCTIONS }, { role: 'user', content: urduPrompt(request) }],
        temperature: 0.2,
        reasoning: { effort: 'low', exclude: true },
        // The router only uses models that support what is asked for, so the last try asks for nothing special.
        ...(router ? {} : { response_format: { type: 'json_schema', json_schema: { name: 'urdu', strict: true, schema: URDU_SCHEMA } } }),
      }),
    });
    const body = await response.json().catch(() => null) as {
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
  const ids = await freeModels(key, ask);
  const tries = Array.from({ length: TRIES }, (_, index) => ids.slice(index * MODELS_PER_TRY, (index + 1) * MODELS_PER_TRY)).filter(models => models.length);
  tries.push([FREE_ROUTER]);

  const done: UrduPair[] = [];
  const problems: Problem[] = [];
  let left = request.texts;
  for (const [index, models] of tries.entries()) {
    const time = deadline - Date.now();
    if (!left.length || time < 1_000) break;
    const last = index === tries.length - 1;
    // Never let one slow model use up the time of the next.
    const { pairs, problem } = await attempt(key, models, { ...request, texts: left }, ask, last ? time : Math.max(1_000, Math.min(25_000, time / 2)));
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
