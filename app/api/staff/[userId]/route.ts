import { cleanName, cleanPassword, cleanRole, failure, HttpError, requireOwner, setLoginBlocked } from '@/lib/supabase-server';
import type { TablesUpdate } from '@/lib/database.types';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ userId: string }> };

/** Owner changes a staff member's name, role, access or password. */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const { admin, userId: callerId } = await requireOwner(request);
    const { userId } = await params;
    const body = await request.json().catch(() => ({}));
    const changes: TablesUpdate<'staff'> = {};
    if (body.fullName !== undefined) changes.full_name = cleanName(body.fullName);
    if (body.role !== undefined) changes.role = cleanRole(body.role);
    if (body.active !== undefined) changes.active = Boolean(body.active);
    if (userId === callerId && (changes.role && changes.role !== 'owner_admin' || changes.active === false)) {
      throw new HttpError(400, 'You cannot remove your own owner access.');
    }
    if (Object.keys(changes).length) {
      const { error } = await admin.from('staff').update(changes).eq('user_id', userId);
      if (error) throw new HttpError(400, /owner is required/.test(error.message) ? 'Keep at least one active owner.' : error.message);
    }
    if (changes.active !== undefined) await setLoginBlocked(admin, userId, !changes.active);
    if (body.password !== undefined) {
      const { error } = await admin.auth.admin.updateUserById(userId, { password: cleanPassword(body.password) });
      if (error) throw new HttpError(400, error.message);
    }
    return Response.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}

/** Owner removes a staff member's login entirely. */
export async function DELETE(request: Request, { params }: Context) {
  try {
    const { admin, userId: callerId } = await requireOwner(request);
    const { userId } = await params;
    if (userId === callerId) throw new HttpError(400, 'You cannot remove your own account.');
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new HttpError(400, /owner is required/.test(error.message) ? 'Keep at least one active owner.' : error.message);
    return Response.json({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
