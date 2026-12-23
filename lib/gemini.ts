import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { HttpError } from './supabase-server';
import { ASSISTANT_INSTRUCTIONS, ASSISTANT_SCHEMA, assistantRequest, type AssistantCatalog } from './item-assistant';

/** The Gemini key, from Vercel's environment settings. Server only. */
export const geminiKey = () => process.env.GEMINI_API_KEY?.trim() || '';

const MODEL = 'gemini-helium';
/** All tries together stay inside the route's 60 seconds. */
const TIME_LIMIT_MS = 52_000;
const RETRY_WAITS_MS = [1_000, 3_000];

/** Asks Gemini for the parts and recipe of one product. The answer is raw: the app checks it before showing it. */
export async function draftProduct(description: string, catalog: AssistantCatalog): Promise<unknown> {
  const ai = new GoogleGenAI({ apiKey: geminiKey() });
  const deadline = Date.now() + TIME_LIMIT_MS;
  for (let attempt = 0; ; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: process.env.GEMINI_MODEL?.trim() || MODEL,
        system_instruction: ASSISTANT_INSTRUCTIONS,
        input: assistantRequest(description, catalog),
        response_format: { type: 'text', mime_type: 'application/json', schema: ASSISTANT_SCHEMA },
        generation_config: { thinking_level: 'low' },
        store: false,
      }, { timeout: Math.max(1_000, deadline - Date.now()), maxRetries: 0 });
      return readDraft(interaction.output_text, interaction.status);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const { status, reason } = googleError(error);
      console.error('Gemini request failed:', status, reason);
      // Google being busy usually passes in a moment, so ask again while there is time for an answer.
      const wait = RETRY_WAITS_MS[attempt];
      if (status !== undefined && status >= 500 && wait !== undefined && Date.now() + wait + 15_000 < deadline) {
        await new Promise(resolve => setTimeout(resolve, wait));
        continue;
      }
      throw explain(status, reason);
    }
  }
}

function readDraft(text: string | undefined, status: string) {
  try {
    return JSON.parse(text ?? '') as unknown;
  } catch {
    console.error('Gemini returned no usable draft:', status);
    throw new HttpError(502, 'The assistant did not finish its answer. Try again, or describe the product more briefly.');
  }
}

/** The status and Google's own words. For some errors the library keeps the words only in the raw body. */
function googleError(error: unknown) {
  const details = error as { status?: number; statusCode?: number; name?: string; message?: string; body?: unknown };
  let reason = '';
  try {
    const body = JSON.parse(typeof details?.body === 'string' ? details.body : '');
    reason = String((Array.isArray(body) ? body[0] : body)?.error?.message ?? '');
  } catch { /* Not JSON: use the library's message. */ }
  reason ||= [details?.name, details?.message].filter(Boolean).join(': ');
  return { status: details?.status ?? details?.statusCode, reason: reason.replace(/\s+/g, ' ').trim().slice(0, 300) };
}

function explain(status: number | undefined, reason: string) {
  const said = reason ? ' Google said: ' + reason : '';
  if (status === 401 || status === 403 || /api key/i.test(reason)) {
    return new HttpError(502, 'Google did not accept the Gemini key. Check GEMINI_API_KEY in Vercel, then redeploy.' + said);
  }
  if (status === 429) return new HttpError(429, 'The Gemini limit is used up for now. Wait a minute and try again.' + said);
  if (status === 404) return new HttpError(502, 'The Gemini model is not available for this key. Set GEMINI_MODEL in Vercel to one that is.' + said);
  if (status !== undefined && status >= 500) return new HttpError(503, 'Google Gemini is busy right now. Try again in a few minutes.' + said);
  if (/timeout|timed out|abort/i.test(reason)) {
    return new HttpError(504, 'The assistant took too long. Try again, or describe the product more briefly.');
  }
  return new HttpError(502, 'Google Gemini could not answer.' + said);
}
