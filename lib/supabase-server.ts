import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import type { UserRole } from './erp-types';

export const ROLES: UserRole[] = ['owner_admin', 'production_supervisor', 'accounts_officer', 'dispatch_clerk'];

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/**
 * Admin client using the secret key. Server-only: it bypasses row-level security, so every route
 * that uses it first checks who is calling.
 */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new HttpError(503, 'User management is not set up yet: add SUPABASE_SECRET_KEY in Vercel and redeploy.');
  return createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Resolves the caller from their access token and requires an active owner. */
export async function requireOwner(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Sign in again.');
  const admin = adminClient();
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) throw new HttpError(401, 'Sign in again.');
  const { data: staff } = await admin.from('staff').select('role, active').eq('user_id', user.id).maybeSingle();
  if (!staff?.active || staff.role !== 'owner_admin') throw new HttpError(403, 'Only the owner can manage users.');
  return { admin, userId: user.id };
}

/**
 * Resolves the caller from their access token and requires any active staff member. It reads their staff row
 * as themselves, which row-level security allows, so it works without the secret key.
 */
export async function requireStaff(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Sign in again.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new HttpError(503, 'The database is not set up yet: add the Supabase address and publishable key in Vercel and redeploy.');
  const caller = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: 'Bearer ' + token } },
  });
  const { data: { user } } = await caller.auth.getUser(token);
  if (!user) throw new HttpError(401, 'Sign in again.');
  const { data: staff, error } = await caller.from('staff').select('role, active').eq('user_id', user.id).maybeSingle();
  if (error) throw new HttpError(503, 'Your staff record could not be checked. Try again.');
  if (!staff?.active) throw new HttpError(403, 'Only active staff can use this.');
  return { userId: user.id, role: staff.role as UserRole };
}

export function cleanEmail(value: unknown) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address.');
  return email;
}

export function cleanName(value: unknown) {
  const name = String(value ?? '').trim();
  if (!name || name.length > 100) throw new HttpError(400, 'Enter the person’s name.');
  return name;
}

export function cleanPassword(value: unknown) {
  const password = String(value ?? '');
  if (password.length < 8 || password.length > 72) throw new HttpError(400, 'Use a password of 8 to 72 characters.');
  return password;
}

export function cleanRole(value: unknown) {
  if (!ROLES.includes(value as UserRole)) throw new HttpError(400, 'Choose a role.');
  return value as UserRole;
}

export function failure(error: unknown) {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  console.error(error);
  return Response.json({ error: 'Something went wrong. Try again.' }, { status: 500 });
}

const NEVER = '876000h'; // ~100 years: how Supabase Auth expresses a permanent ban.

/** Creates a confirmed login and its staff row; removes the login again if the staff row fails. */
export async function createStaffUser(admin: ReturnType<typeof adminClient>, input: { email: string; password: string; fullName: string; role: UserRole }) {
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email, password: input.password, email_confirm: true, user_metadata: { full_name: input.fullName },
  });
  if (error || !data.user) {
    throw new HttpError(error?.status === 422 || /already/i.test(error?.message ?? '') ? 409 : 400,
      /already/i.test(error?.message ?? '') ? 'A user with this email already exists.' : error?.message ?? 'The user could not be created.');
  }
  const { error: staffError } = await admin.from('staff').insert({ user_id: data.user.id, email: input.email, full_name: input.fullName, role: input.role });
  if (staffError) {
    await admin.auth.admin.deleteUser(data.user.id);
    throw new HttpError(400, 'The user could not be added to staff.');
  }
  return data.user.id;
}

export async function setLoginBlocked(admin: ReturnType<typeof adminClient>, userId: string, blocked: boolean) {
  const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: blocked ? NEVER : 'none' });
  if (error) throw new HttpError(400, error.message);
}
