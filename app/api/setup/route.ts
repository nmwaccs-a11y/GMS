import { adminClient, cleanEmail, cleanName, cleanPassword, createStaffUser, failure, HttpError } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

/** Tells the sign-in screen whether the first owner still has to be created. */
export async function GET() {
  try {
    const admin = adminClient();
    const { count, error } = await admin.from('staff').select('user_id', { count: 'exact', head: true });
    if (error) throw error;
    return Response.json({ ready: true, needsSetup: !count });
  } catch (error) {
    if (error instanceof HttpError && error.status === 503) return Response.json({ ready: false, needsSetup: false, error: error.message });
    return failure(error);
  }
}

/**
 * Creates the first owner. Allowed only while no staff exist, and only for the email named in
 * ERP_OWNER_EMAIL, so a stranger who finds the site first cannot claim it.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = cleanEmail(body.email);
    const fullName = cleanName(body.fullName);
    const password = cleanPassword(body.password);
    const ownerEmail = process.env.ERP_OWNER_EMAIL?.trim().toLowerCase();
    if (!ownerEmail) throw new HttpError(503, 'Add ERP_OWNER_EMAIL in Vercel and redeploy to create the owner account.');
    if (email !== ownerEmail) throw new HttpError(403, 'This email is not the one set up as the ERP owner.');
    const admin = adminClient();
    const { count } = await admin.from('staff').select('user_id', { count: 'exact', head: true });
    if (count) throw new HttpError(409, 'The owner account already exists. Sign in instead.');
    await createStaffUser(admin, { email, fullName, password, role: 'owner_admin' });
    return Response.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
