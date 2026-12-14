import { cleanEmail, cleanName, cleanPassword, cleanRole, createStaffUser, failure, requireOwner } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

/** Owner adds a staff member: a confirmed login with the password they choose, and a role. */
export async function POST(request: Request) {
  try {
    const { admin } = await requireOwner(request);
    const body = await request.json().catch(() => ({}));
    const userId = await createStaffUser(admin, {
      email: cleanEmail(body.email), fullName: cleanName(body.fullName),
      password: cleanPassword(body.password), role: cleanRole(body.role),
    });
    return Response.json({ userId });
  } catch (error) {
    return failure(error);
  }
}
