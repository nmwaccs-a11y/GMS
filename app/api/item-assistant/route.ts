import { HttpError, failure, requireStaff } from '@/lib/supabase-server';
import { MAX_DESCRIPTION, readCatalog } from '@/lib/item-assistant';
import { draftProduct, geminiKey } from '@/lib/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Tells the app whether the assistant is set up. Reveals nothing else. */
export async function GET() {
  return Response.json({ available: geminiKey() !== '' });
}

/** Drafts a product's parts and recipe for staff who manage recipes. Saves nothing. */
export async function POST(request: Request) {
  try {
    if (!geminiKey()) throw new HttpError(503, 'The AI assistant is not set up yet: add GEMINI_API_KEY in Vercel and redeploy.');
    const { role } = await requireStaff(request);
    if (role !== 'owner_admin' && role !== 'production_supervisor') throw new HttpError(403, 'Only the owner or a production supervisor can add products with AI.');
    const body = await request.json().catch(() => ({}));
    const description = String(body?.description ?? '').trim();
    if (!description || description.length > MAX_DESCRIPTION) throw new HttpError(400, 'Describe the product in up to ' + MAX_DESCRIPTION + ' characters.');
    return Response.json({ draft: await draftProduct(description, readCatalog(body.catalog)) });
  } catch (error) {
    return failure(error);
  }
}
