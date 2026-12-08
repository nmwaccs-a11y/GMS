'use client';

import { lazy, Suspense } from 'react';
import { ErpProvider, useErp } from '@/lib/erp-store';
import { AppShell } from '@/components/shell/AppShell';
import { DashboardView } from '@/components/views/DashboardView';
import { SitemapWalkthroughModals } from '@/components/views/SitemapWalkthroughModal';

const modules = {
  catalog: lazy(() => import('@/components/views/CatalogView').then((view) => ({ default: view.CatalogView }))),
  purchasing: lazy(() => import('@/components/views/PurchasingView').then((view) => ({ default: view.PurchasingView }))),
  inventory: lazy(() => import('@/components/views/InventoryView').then((view) => ({ default: view.InventoryView }))),
  production: lazy(() => import('@/components/views/ProductionView').then((view) => ({ default: view.ProductionView }))),
  sales: lazy(() => import('@/components/views/SalesView').then((view) => ({ default: view.SalesView }))),
  hr_payroll: lazy(() => import('@/components/views/HrPayrollView').then((view) => ({ default: view.HrPayrollView }))),
  finance: lazy(() => import('@/components/views/FinanceView').then((view) => ({ default: view.FinanceView }))),
  settings: lazy(() => import('@/components/views/SettingsView').then((view) => ({ default: view.SettingsView }))),
};

function ErpRouter() {
  const { route } = useErp();

  if (route.section === 'dashboard') return <DashboardView />;

  const ModuleView = modules[route.section];
  const viewKey = route.section === 'production'
    ? route.selectedId ?? route.filter
    : undefined;
  return (
    <Suspense fallback={<p role="status" className="text-sm text-[#52525B] dark:text-[#A1A1AA]">Opening page…</p>}>
      <ModuleView key={viewKey} />
    </Suspense>
  );
}

export default function HomePage() {
  return (
    <ErpProvider>
      <AppShell>
        <ErpRouter />
      </AppShell>
      <SitemapWalkthroughModals />
    </ErpProvider>
  );
}
