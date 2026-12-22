'use client';

import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { ErpProvider, useErp } from '@/lib/erp-store';
import { AuthGate } from '@/lib/auth';
import { AppShell } from '@/components/shell/AppShell';
import { DashboardView } from '@/components/views/DashboardView';
import { PAGE_VIEW } from '@/components/shell/nav-config';

const pages = {
  catalog: page(() => import('@/components/views/CatalogView').then(view => view.CatalogView)),
  purchasing: page(() => import('@/components/views/PurchasingView').then(view => view.PurchasingView)),
  inventory: page(() => import('@/components/views/InventoryView').then(view => view.InventoryView)),
  production: page(() => import('@/components/views/ProductionView').then(view => view.ProductionView)),
  sales: page(() => import('@/components/views/SalesView').then(view => view.SalesView)),
  hr_payroll: page(() => import('@/components/views/HrPayrollView').then(view => view.HrPayrollView)),
  finance: page(() => import('@/components/views/FinanceView').then(view => view.FinanceView)),
  settings: page(() => import('@/components/views/SettingsView').then(view => view.SettingsView)),
  reports: page(() => import('@/components/views/ReportsView').then(view => view.ReportsView)),
};

type Loaded = { default: ComponentType };

/** A page fetched on its own. Once `load` has finished, it opens in the same frame, without its placeholder. */
function page(fetchView: () => Promise<ComponentType>) {
  let ready: Loaded | undefined;
  const load = () => fetchView().then(view => (ready = { default: view }));
  // `lazy` only calls `then`. Answering it at once is what lets React skip the placeholder.
  const now = { then: (done: (view: Loaded) => void) => { done(ready!); } } as unknown as Promise<Loaded>;
  return { load, View: lazy(() => ready ? now : load()) };
}

/** Fetches the other pages one at a time while the browser has nothing else to do. */
function useOtherPages() {
  useEffect(() => {
    let stopped = false;
    const queue = Object.values(pages);
    // Safari has no requestIdleCallback.
    const whenIdle = (run: () => void) => { if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 2000 }); else setTimeout(run, 200); };
    const next = () => {
      const view = queue.shift();
      if (view && !stopped) view.load().catch(() => {}).finally(() => whenIdle(next)); // a page that fails here is tried again when it is opened
    };
    whenIdle(next);
    return () => { stopped = true; };
  }, []);
}

const Walkthrough = lazy(() => import('@/components/views/SitemapWalkthroughModal').then((view) => ({ default: view.SitemapWalkthroughModals })));

/** The guide is fetched when it is first opened, and stays so it can close with its own motion. */
function LazyWalkthrough() {
  const { walkthroughOpen } = useErp();
  const [wanted, setWanted] = useState(false);
  if (walkthroughOpen && !wanted) setWanted(true);
  return wanted ? <Suspense><Walkthrough /></Suspense> : null;
}

function ErpRouter() {
  const { route } = useErp();
  useOtherPages();

  if (route.section === 'dashboard') return <DashboardView />;

  // Master data and Reports collect pages that are drawn by their original module screens.
  const owner = PAGE_VIEW[route.subpage] ?? route.section;
  if (owner === 'master_data') return null;
  const ModuleView = pages[owner].View;
  const viewKey = route.section === 'production'
    ? route.selectedId ?? route.filter
    : owner === 'reports' ? route.subpage + '/' + (route.selectedId ?? '') : undefined;
  return (
    <Suspense fallback={<div role="status" className="erp-page-placeholder space-y-5">
      <span className="sr-only">Opening page…</span>
      <div aria-hidden="true" className="erp-skeleton h-9 w-48 rounded-lg" />
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => <div key={index} className="erp-skeleton h-24 rounded-xl" />)}
      </div>
      <div aria-hidden="true" className="erp-skeleton h-52 rounded-xl" />
    </div>}>
      <ModuleView key={viewKey} />
    </Suspense>
  );
}

export default function HomePage() {
  return (
    <AuthGate>
      <ErpProvider>
        <AppShell>
          <ErpRouter />
        </AppShell>
        <LazyWalkthrough />
      </ErpProvider>
    </AuthGate>
  );
}
