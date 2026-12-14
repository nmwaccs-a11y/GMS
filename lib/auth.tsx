'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from './supabase-browser';
import type { UserRole } from './erp-types';
import { LoginScreen, NoAccessScreen } from '@/components/auth/LoginScreen';

export type StaffProfile = { userId: string; email: string; fullName: string; role: UserRole; active: boolean };

type AuthValue = {
  /** True when the ERP signs people in through Supabase; false in local demo mode. */
  enabled: boolean;
  profile: StaffProfile | null;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthValue>({ enabled: false, profile: null, signOut: async () => {}, refreshProfile: async () => {} });

export function useAuth() {
  return useContext(AuthContext);
}

type GateState =
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'no_access'; email: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; profile: StaffProfile };

async function loadProfile(session: Session): Promise<GateState> {
  const { data, error } = await supabase().from('staff')
    .select('user_id, email, full_name, role, active').eq('user_id', session.user.id).maybeSingle();
  if (error) return { status: 'error', message: error.message };
  if (!data || !data.active) return { status: 'no_access', email: session.user.email ?? '' };
  return { status: 'ready', profile: { userId: data.user_id, email: data.email, fullName: data.full_name, role: data.role, active: data.active } };
}

/**
 * Shows the sign-in screen until a staff member is signed in, then renders the ERP with their role.
 * Without the Supabase variables (local development) it renders the ERP straight away in demo mode.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured) return <>{children}</>;
  return <SupabaseGate>{children}</SupabaseGate>;
}

function SupabaseGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>({ status: 'loading' });

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase().auth.getSession();
    setState(data.session ? await loadProfile(data.session) : { status: 'signed_out' });
  }, []);

  useEffect(() => {
    let current = true;
    const client = supabase();
    let lastUser: string | null | undefined;
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      const user = session?.user.id ?? null;
      // Token refreshes keep the same user: only a sign-in or sign-out reloads the profile.
      if (user === lastUser) return;
      lastUser = user;
      if (!session) { setState({ status: 'signed_out' }); return; }
      setState({ status: 'loading' });
      // Supabase asks that no other auth call runs inside this callback, so load the profile after it.
      setTimeout(() => { loadProfile(session).then(next => { if (current) setState(next); }); }, 0);
    });
    return () => { current = false; listener.subscription.unsubscribe(); };
  }, []);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
    setState({ status: 'signed_out' });
  }, []);

  if (state.status === 'loading') {
    return <div role="status" className="grid min-h-dvh place-items-center text-[13px] text-fg-3">Opening GMS Fans ERP…</div>;
  }
  if (state.status === 'signed_out') return <LoginScreen />;
  if (state.status === 'no_access') return <NoAccessScreen email={state.email} onSignOut={signOut} />;
  if (state.status === 'error') return <NoAccessScreen email="" message={state.message} onSignOut={signOut} onRetry={refreshProfile} />;

  return (
    <AuthContext.Provider value={{ enabled: true, profile: state.profile, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}
