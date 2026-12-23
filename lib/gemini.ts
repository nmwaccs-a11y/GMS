import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { HttpError } from './supabase-server';
import { ASSISTANT_INSTRUCTIONS, ASSISTANT_SCHEMA, assistantRequest, type AssistantCatalog } from './item-assistant';

/** The Gemini key, from Vercel's environment settings. Server only. */
export const geminiKey = () => process.env.GEMINI_API_KEY?.trim() || '';

const MODEL = 'gemini-helium';
const TIMEOUT_MS = 50_000;

/** Asks Gemini for the parts and recipe of one product. The answer is raw: the app checks it before showing it. */
export async function draftProduct(description: string, catalog: AssistantCatalog): Promise<unknown> {
  const ai = new GoogleGenAI({ apiKey: geminiKey() });
  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL?.trim() || MODEL,
      system_instruction: ASSISTANT_INSTRUCTIONS,
      input: assistantRequest(description, catalog),
      response_format: { type: 'text', mime_type: 'application/json', schema: ASSISTANT_SCHEMA },
      generation_config: { thinking_level: 'low' },
      store: false,
    }, { timeout: TIMEOUT_MS, maxRetries: 0 });
  } catch (error) {
    throw geminiError(error);
  }
  try {
    return JSON.parse(interaction.output_text ?? '');
  } catch {
    console.error('Gemini returned no usable draft:', interaction.status);
    throw new HttpError(502, 'The assistant did not finish its answer. Try again, or describe the product more briefly.');
  }
}

function geminiError(error: unknown) {
  const details = error as { status?: number; statusCode?: number; name?: string; message?: string; body?: unknown };
  const status = details?.status ?? details?.statusCode;
  // Google's own reason is often only in the body.
  const message = String(details?.message ?? '') + ' ' + (typeof details?.body === 'string' ? details.body : '');
  console.error('Gemini request failed:', status ?? details?.name, message.slice(0, 500));
  if (status === 401 || status === 403 || /api key/i.test(message)) {
    return new HttpError(502, 'Google did not accept the Gemini key. Check GEMINI_API_KEY in Vercel, then redeploy.');
  }
  if (status === 429) return new HttpError(429, 'The Gemini limit is used up for now. Wait a minute and try again.');
  if (/timeout|timed out|abort/i.test((details?.name ?? '') + ' ' + message)) {
    return new HttpError(504, 'The assistant took too long. Try again, or describe the product more briefly.');
  }
  if (status === 404) return new HttpError(502, 'The Gemini model is not available for this key. Set GEMINI_MODEL in Vercel to one that is.');
  return new HttpError(502, 'The assistant is not available right now. Try again in a minute.');
}
