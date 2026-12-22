'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ArrowRight, Factory, Fan, Layers, Receipt } from '@/components/ui/icons';
import { GlassActionButton, GlassBadge, GlassButton, GlassCard } from '@/components/liquid-glass';

const workflows = [
  { name: 'Materials', detail: 'Purchase and receive copper wire and fan components.', icon: Layers },
  { name: 'Production', detail: 'Track motor winding and fan assembly by batch.', icon: Factory },
  { name: 'Sales and finance', detail: 'Follow shipments, stock costs, invoices, and payments.', icon: Receipt },
];

/** Settles once the welcome page has gone, so the page turns behind the wave and not before it. */
const welcomeGone = () => new Promise<void>(resolve => {
  const end = Date.now() + 4000;
  const check = () => document.getElementById('welcome') && Date.now() < end ? window.setTimeout(check, 16) : resolve();
  check();
});

export default function WelcomePage() {
  const router = useRouter();
  useEffect(() => { router.prefetch('/'); }, [router]);
  const open = () => { router.push('/'); return welcomeGone(); };

  return <div id="welcome" className="relative isolate min-h-dvh overflow-hidden bg-surface-2 text-fg">
    <div aria-hidden="true" className="absolute inset-y-0 inset-x-0 -z-10 bg-[linear-gradient(120deg,transparent_52%,#c9c9fb_52%_64%,#8f8ff0_64%_76%,#5b5bd6_76%_88%,#3a3aa8_88%)] opacity-40 md:opacity-100" />
    <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-12">
      <span className="flex items-center gap-3 text-lg font-semibold tracking-tight">
        <span className="grid size-10 place-items-center rounded-xl bg-accent text-white"><Fan className="size-5" aria-hidden="true" /></span>
        GMS Fans <GlassBadge className="bg-accent">ERP</GlassBadge>
      </span>
      <GlassButton asChild icon={<ArrowRight aria-hidden="true" />}><Link href="/">Open ERP</Link></GlassButton>
    </header>
    <main className="mx-auto grid max-w-7xl items-center gap-10 px-6 pb-16 pt-10 md:grid-cols-2 lg:gap-20 lg:px-12 lg:pt-20">
      <div>
        <h1 className="text-5xl font-semibold leading-[.98] tracking-[-.04em] sm:text-6xl lg:text-7xl">From copper wire to finished fans.</h1>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-fg-2">GMS Fans ERP brings purchasing, motor winding, assembly, sales, and accounts into one factory workspace.</p>
        <div className="mt-7">
          <GlassActionButton material="tinted" size="lg" className="glass-button bg-accent text-white" onAction={() => router.prefetch('/')} sweep={{ from: 'left', change: open, colors: ['#3a3aa8', '#5b5bd6', '#a5a5f5', '#e4e4ff'] }}>
            Open factory workspace
          </GlassActionButton>
        </div>
      </div>
      <GlassCard role="group" aria-labelledby="workflow-title" className="p-6 sm:p-8">
        <h2 id="workflow-title" className="mb-3 text-lg font-semibold">Factory workflow</h2>
        <ol className="divide-y divide-current/10">
          {workflows.map(({ name, detail, icon: Icon }) => <li key={name} className="flex items-start gap-4 py-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-ink"><Icon className="size-5" aria-hidden="true" /></span>
            <div><h3 className="font-semibold">{name}</h3><p className="text-sm leading-relaxed opacity-80">{detail}</p></div>
          </li>)}
        </ol>
      </GlassCard>
    </main>
  </div>;
}
