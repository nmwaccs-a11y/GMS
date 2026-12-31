'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Fan, Lock } from '@/components/ui/icons';
import { inputClass } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { supabase } from '@/lib/supabase-browser';
import { cn } from '@/lib/utils';
import { MakerCredit } from '@/components/ui/MakerCredit';
import { Bone, BusyLabel } from '@/components/ui/Loading';

type SetupStatus = { ready: boolean; needsSetup: boolean; error?: string };

function AuthFrame({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-surface-2 px-4 py-10 text-fg">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(120deg,transparent_46%,#c9c9fb_46%_60%,#8f8ff0_60%_74%,#5b5bd6_74%_88%,#3a3aa8_88%)] opacity-60" />
      <div className="w-full max-w-[380px]">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-accent text-white"><Fan className="size-5" aria-hidden="true" /></span>
          <span className="text-[15px] font-semibold tracking-[-0.01em]">GMS Fans ERP</span>
        </div>
        <GlassCard role="group" aria-label={title} tint={0.86} className="p-5 sm:p-6">
          <h1 className="text-lg font-semibold tracking-[-0.01em]">{title}</h1>
          <p className="mt-1 text-[13px] leading-5 text-fg-3">{subtitle}</p>
          <div className="mt-5">{children}</div>
          <MakerCredit className="mt-5 justify-center border-t border-line pt-4" />
        </GlassCard>
      </div>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[12.5px] font-medium text-fg-2">{label}</span>
      {children}
    </label>
  );
}

function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] leading-5 text-danger">
      <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> <span>{message}</span>
    </p>
  );
}

/** A fresh sign-in always opens on the dashboard, not on whatever page the address still names. */
function openDashboard() {
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

const signInMessage = (message: string) =>
  /invalid login credentials/i.test(message) ? 'The email or password is wrong.'
    : /banned/i.test(message) ? 'This account has been turned off. Ask the owner to turn it back on.'
      : message;

export function LoginScreen() {
  const [setup, setSetup] = useState<SetupStatus | null>(null);
  const [mode, setMode] = useState<'sign_in' | 'setup'>('sign_in');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    fetch('/api/setup').then(response => response.json() as Promise<SetupStatus>)
      .then(status => {
        if (!current) return;
        setSetup(status);
        if (status.needsSetup) setMode('setup');
      })
      .catch(() => { if (current) setSetup({ ready: false, needsSetup: false }); });
    return () => { current = false; };
  }, []);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { error: signInError } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) { setBusy(false); setError(signInMessage(signInError.message)); return; }
    openDashboard();
  }

  async function createOwner(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email: email.trim(), password }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'The owner account could not be created.');
      const { error: signInError } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw new Error(signInMessage(signInError.message));
      openDashboard();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The owner account could not be created.');
      setBusy(false);
    }
  }

  if (!setup) {
    return (
      <AuthFrame title="Sign in" subtitle="Use the email and password the owner gave you.">
        <div role="status" className="space-y-3.5">
          <span className="sr-only">Opening sign-in…</span>
          {[0, 1].map(index => <div key={index} className="space-y-1.5"><Bone className="h-3.5 w-16" /><Bone className="h-9 w-full rounded-lg" /></div>)}
          <Bone className="h-9 w-full rounded-lg" />
        </div>
      </AuthFrame>
    );
  }

  if (mode === 'setup') {
    return (
      <AuthFrame title="Create the owner account" subtitle="This is a one-time step. Use the owner email set up for this ERP. You can add the rest of the team from Settings once you are in.">
        <form onSubmit={createOwner} className="space-y-3.5">
          <Field label="Full name">
            <input className={inputClass} value={fullName} onChange={event => setFullName(event.target.value)} autoComplete="name" required />
          </Field>
          <Field label="Email">
            <input className={inputClass} type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required />
          </Field>
          <Field label="Password">
            <input className={inputClass} type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
            <span className="block text-xs text-fg-3">At least 8 characters.</span>
          </Field>
          <ErrorNote message={error} />
          <PrimaryButton type="submit" disabled={busy} className="w-full"><BusyLabel busy={busy} idle="Create owner account" working="Creating account…" /></PrimaryButton>
          <SecondaryButton type="button" onClick={() => { setMode('sign_in'); setError(''); }} className="w-full">I already have an account</SecondaryButton>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Sign in" subtitle="Use the email and password the owner gave you.">
      <form onSubmit={signIn} className="space-y-3.5">
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Password">
          <input className={inputClass} type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required />
        </Field>
        <ErrorNote message={error} />
        {setup && !setup.ready && setup.error && <p className="text-xs leading-5 text-fg-3">{setup.error}</p>}
        <PrimaryButton type="submit" disabled={busy} className="w-full"><BusyLabel busy={busy} idle="Sign in" working="Signing in…" /></PrimaryButton>
        <p className="flex items-center gap-1.5 text-xs text-fg-3"><Lock className="size-3.5" aria-hidden="true" /> Forgot your password? Ask the owner to reset it.</p>
      </form>
    </AuthFrame>
  );
}

export function NoAccessScreen({ email, message, onSignOut, onRetry }: { email: string; message?: string; onSignOut: () => unknown; onRetry?: () => unknown }) {
  const [busy, setBusy] = useState<'' | 'retry' | 'out'>('');
  return (
    <AuthFrame title={message ? 'Could not open the ERP' : 'No access yet'}
      subtitle={message ?? `${email || 'This account'} is not an active team member. Ask the owner to add you or turn your account back on.`}>
      <div className="flex gap-2">
        {onRetry && <PrimaryButton type="button" onClick={() => { setBusy('retry'); Promise.resolve(onRetry()).finally(() => setBusy('')); }} disabled={!!busy}>
          <BusyLabel busy={busy === 'retry'} idle="Try again" working="Trying again…" /></PrimaryButton>}
        <SecondaryButton type="button" onClick={() => { setBusy('out'); Promise.resolve(onSignOut()).finally(() => setBusy('')); }} disabled={!!busy}>
          <BusyLabel busy={busy === 'out'} idle="Sign out" working="Signing out…" /></SecondaryButton>
      </div>
    </AuthFrame>
  );
}
