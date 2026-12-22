'use client';

import { lazy, Suspense, useState } from 'react';
import { ErpProvider, useErp } from '@/lib/erp-store';
import { AuthGate } from '@/lib/auth';
import { AppShell } from '@/components/shell/AppShell';
import { DashboardView } from '@/components/views/DashboardView';
import { PAGE_VIEW } from '@/components/shell/nav-config';

const modules = {
  catalog: lazy(() => import('@/components/views/CatalogView').then((view) => ({ default: view.CatalogView }))),
  purchasing: lazy(() => import('@/components/views/PurchasingView').then((view) => ({ default: view.PurchasingView }))),
  inventory: lazy(() => import('@/components/views/InventoryView').then((view) => ({ default: view.InventoryView }))),
  production: lazy(() => import('@/components/views/ProductionView').then((view) => ({ default: view.ProductionView }))),
  sales: lazy(() => import('@/components/views/SalesView').then((view) => ({ default: view.SalesView }))),
  hr_payroll: lazy(() => import('@/components/views/HrPayrollView').then((view) => ({ default: view.HrPayrollView }))),
  finance: lazy(() => import('@/components/views/FinanceView').then((view) => ({ default: view.FinanceView }))),
  settings: lazy(() => import('@/components/views/SettingsView').then((view) => ({ default: view.SettingsView }))),
  reports: lazy(() => import('@/components/views/ReportsView').then((view) => ({ default: view.ReportsView }))),
};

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

  if (route.section === 'dashboard') return <DashboardView />;

  // Master data and Reports collect pages that are drawn by their original module screens.
  const owner = PAGE_VIEW[route.subpage] ?? route.section;
  if (owner === 'master_data') return null;
  const ModuleView = modules[owner];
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
