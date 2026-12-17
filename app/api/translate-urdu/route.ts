import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { HttpError, failure, requireRole } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const MAX_TEXTS = 16;
const MAX_LENGTH = 180;

const SYSTEM = `You translate the terms and conditions printed on the price list of G.M.S Industries, a fan maker in Gujranwala, Pakistan, from English into Urdu.
Write natural, formal Urdu as Pakistani dealers and shopkeepers would read it on a printed price list, in the style of these examples:
- "All GMS fan motors carry a guarantee of pure copper winding." → "کمپنی اپنے تمام پنکھوں کی موٹر میں خالص تانبے کی وائنڈنگ کی گارنٹی دیتی ہے۔"
- "Fan prices do not include a dimmer." → "پنکھے کی قیمت میں ڈمر شامل نہیں ہے۔"
Keep model numbers, sizes, amounts, phone numbers and abbreviations such as GMS, PCB or Wi-Fi exactly as written. Keep words that Pakistanis usually say in English (warranty, motor, remote, dealer) in Urdu letters. End each sentence with ۔
Translate every text on its own and return the translations in the same order, one per text.`;

const Output = z.object({ translations: z.array(z.string()) });

/** Translates the English terms of a price list into Urdu, for the owner and accounts officers who edit price lists. */
export async function POST(request: Request) {
  try {
    await requireRole(request, ['owner_admin', 'accounts_officer'], 'Only the owner or an accounts officer can edit price lists.');
    if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'Urdu translation is not set up yet: add ANTHROPIC_API_KEY in Vercel and redeploy.');
    const body = await request.json().catch(() => ({}));
    const texts: unknown[] = Array.isArray(body.texts) ? body.texts : [];
    const clean = texts.map(text => String(text ?? '').trim());
    if (!clean.length || clean.length > MAX_TEXTS || clean.some(text => !text || text.length > MAX_LENGTH)) {
      throw new HttpError(400, `Send 1 to ${MAX_TEXTS} terms of up to ${MAX_LENGTH} characters.`);
    }

    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Output) },
      system: SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify({ texts: clean }) }],
    });
    const translations = response.parsed_output?.translations.map(text => text.trim().slice(0, MAX_LENGTH));
    if (response.stop_reason === 'refusal' || !translations || translations.length !== clean.length || translations.some(text => !text)) {
      throw new HttpError(502, 'The Urdu translation did not come back. Try again.');
    }
    return Response.json({ translations });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return failure(new HttpError(503, 'The ANTHROPIC_API_KEY in Vercel was not accepted. Check the key and redeploy.'));
    if (error instanceof Anthropic.RateLimitError) return failure(new HttpError(429, 'Too many translations at once. Wait a minute and try again.'));
    if (error instanceof Anthropic.APIError) return failure(new HttpError(502, 'The translation service is unavailable right now. Try again.'));
    return failure(error);
  }
}
