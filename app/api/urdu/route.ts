import { HttpError, failure, requireStaff } from '@/lib/supabase-server';
import { canEditPriceLists } from '@/lib/price-lists';
import { TranslationError, translateToUrdu } from '@/lib/openrouter';
import { readUrduRequest } from '@/lib/urdu';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** The OpenRouter key, from Vercel's environment settings. Server only. */
const openRouterKey = () => process.env.OPENROUTER_API_KEY?.trim() || '';

/** Tells the app whether translation is set up. Reveals nothing else. */
export async function GET() {
  return Response.json({ available: openRouterKey() !== '' });
}

/** Writes the Urdu for price list text, for staff who manage price lists. Saves nothing. */
export async function POST(request: Request) {
  try {
    if (!openRouterKey()) throw new HttpError(503, 'Urdu translation is not set up yet: add OPENROUTER_API_KEY in Vercel and redeploy.');
    const { role } = await requireStaff(request);
    if (!canEditPriceLists(role)) throw new HttpError(403, 'Only the owner or an accounts officer can translate price lists.');
    const wanted = readUrduRequest(await request.json().catch(() => null));
    if (!wanted.texts.length) throw new HttpError(400, 'Write the English first.');
    return Response.json({ translations: await translateToUrdu(openRouterKey(), wanted) });
  } catch (error) {
    return failure(error instanceof TranslationError ? new HttpError(error.status, error.message) : error);
  }
}
