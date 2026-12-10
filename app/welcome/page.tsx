import Link from 'next/link';
import { ArrowRight, Factory, Fan, Layers, Receipt } from '@/components/ui/icons';

const workflows = [
  { name: 'Materials', detail: 'Purchase and receive copper wire and fan components.', icon: Layers },
  { name: 'Production', detail: 'Track motor winding and fan assembly by batch.', icon: Factory },
  { name: 'Sales and finance', detail: 'Follow shipments, stock costs, invoices, and payments.', icon: Receipt },
];

export default function WelcomePage() {
  return <div className="min-h-dvh bg-surface-2 text-fg">
    <header className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-6 lg:px-12">
      <span className="flex items-center gap-3 text-lg font-semibold tracking-tight">
        <span className="grid size-10 place-items-center rounded-xl bg-accent text-white"><Fan className="size-5" aria-hidden="true" /></span>
        GMS Fans
      </span>
      <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong px-4 font-semibold hover:bg-accent-soft">
        Open ERP <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </header>
    <main className="mx-auto max-w-7xl px-6 pb-16 lg:px-12">
      <section className="grid items-center gap-10 border-y border-line py-12 md:grid-cols-2 lg:gap-20 lg:py-24">
        <div>
          <h1 className="text-5xl font-semibold leading-[.96] tracking-[-.06em] sm:text-6xl lg:text-7xl">From copper wire to finished fans.</h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-fg-3">GMS Fans ERP brings purchasing, motor winding, assembly, sales, and accounts into one factory workspace.</p>
          <Link href="/" className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-white hover:bg-accent-hover">
            Open factory workspace <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <section aria-labelledby="workflow-title" className="rounded-[2rem] border border-line bg-surface-2 p-5 sm:p-8">
          <h2 id="workflow-title" className="mb-3 text-lg font-semibold">Factory workflow</h2>
          <ol className="divide-y divide-line">
            {workflows.map(({ name, detail, icon: Icon }) => <li key={name} className="flex items-start gap-4 py-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-accent-ink"><Icon className="size-5" aria-hidden="true" /></span>
              <div><h3 className="font-semibold">{name}</h3><p className="text-sm leading-relaxed text-fg-3">{detail}</p></div>
            </li>)}
          </ol>
        </section>
      </section>
    </main>
  </div>;
}
