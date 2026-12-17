'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

// NEXT_PUBLIC_ values are inlined at build time, so they must be read by their literal names.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** False in local development without the Supabase variables: the ERP then runs on browser storage only. */
export const supabaseConfigured = Boolean(url && key);

let client: SupabaseClient<Database> | null = null;

export function supabase() {
  if (!url || !key) throw new Error('Supabase is not configured.');
  client ??= createClient<Database>(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

/** Calls one of the ERP's server routes with the signed-in user's access token. */
export async function callStaffApi<T = unknown>(path: string, init: { method: string; body?: unknown }) {
  // Without Supabase (local demo) the request goes unsigned and the route answers "Sign in again".
  const session = url && key ? (await supabase().auth.getSession()).data.session : null;
  const response = await fetch(path, {
    method: init.method,
    headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'The request failed. Try again.');
  return payload;
}
