'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, ChevronDown, CircleHelp, Fan, Info, Map, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import { ERP_NAVIGATION } from './nav-config';
import type { NavSectionId, SubPageId, UserRole } from '@/lib/erp-types';
import { formatPKR, formatQty, getRolePermissions } from '@/lib/erp-engine';
import { cn } from '@/lib/utils';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';

const ROLE_META: Record<UserRole, { name: string; title: string; initials: string }> = {
  owner_admin: { name: 'Tariq Mahmood', title: 'Owner / Admin', initials: 'TM' },
  production_supervisor: { name: 'Rana Kamran', title: 'Production Supervisor', initials: 'RK' },
  accounts_officer: { name: 'Faisal Nawaz', title: 'Accounts Officer', initials: 'FN' },
  dispatch_clerk: { name: 'Waqas Safdar', title: 'Dispatch & Store', initials: 'WS' },
};

const iconButtonClass = 'relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-xl bg-[#F4F4F6] text-[#52525B] hover:bg-[#EAEAEF] dark:bg-[#171820] dark:text-[#D4D4DC] dark:hover:bg-[#222430]';
const panelClass = 'rounded-2xl border border-[#EBEBF0] bg-white shadow-lg dark:border-[#262833] dark:bg-[#14151A]';

const searchScopes = { all: 'All', pages: 'Pages', items: 'Items', batches: 'Batches', customers: 'Customers' } as const;
const sectionHeadings: Partial<Record<NavSectionId, string>> = { catalog: 'Factory', sales: 'Business', settings: 'Administration' };
const navigation = [...ERP_NAVIGATION].sort((a, b) => {
  const order: NavSectionId[] = ['dashboard', 'catalog', 'purchasing', 'inventory', 'production', 'sales', 'hr_payroll', 'finance', 'settings'];
  return order.indexOf(a.id) - order.indexOf(b.id);
});
const salesTabs = new Set<SubPageId>(['sales_orders', 'sales_invoices', 'sales_returns', 'finished_goods_to_customers']);

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data, liveThekaLines, route, navigate, role, setRole, darkMode, toggleDarkMode, setWalkthroughOpen, setSitemapOpen, toast, dismissToast } = useErp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [collapsedGroup, setCollapsedGroup] = useState<NavSectionId | null>(null);
  const reduceMotion = useReducedMotion();
  const searchInput = useRef<HTMLInputElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const [searchScope, setSearchScope] = useState<keyof typeof searchScopes>('all');
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [panel, setPanel] = useState<'alerts' | null>(null);
  const currentUser = ROLE_META[role];
  const permissions = getRolePermissions(role);
  const currentGroup = ERP_NAVIGATION.find((group) => group.id === route.section);
  const previousRoute = useRef<typeof route | null>(null);

  useEffect(() => {
    const previous = previousRoute.current;
    previousRoute.current = route;
    const switchingPurchaseTabs = previous?.section === 'purchasing' && route.section === 'purchasing'
      && previous.subpage !== 'suppliers' && route.subpage !== 'suppliers';
    const switchingSalesTabs = previous?.section === 'sales' && route.section === 'sales'
      && salesTabs.has(previous.subpage) && salesTabs.has(route.subpage);
    const switchingInventoryTabs = previous?.section === 'inventory' && route.section === 'inventory'
      && previous.subpage !== 'scrap_adjustments' && route.subpage !== 'scrap_adjustments';
    if (!switchingPurchaseTabs && !switchingSalesTabs && !switchingInventoryTabs) window.scrollTo(0, 0);
  }, [route]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  function closeNavigation() {
    setMobileMenu(false);
    menuTrigger.current?.focus();
  }

  function openPage(section: NavSectionId, subpage: SubPageId, options?: { selectedId?: string; filter?: string }) {
    setMobileMenu(false);
    setCollapsedGroup(null);
    setPanel(null);
    navigate(section, subpage, options);
  }

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    const matches = (terms: string) => terms.toLowerCase().includes(query);

    return [
      ...(matches('Dashboard Factory overview') ? [{
        kind: 'pages', key: 'page-overview', label: 'Dashboard', detail: 'Factory overview',
        section: 'dashboard' as const, subpage: 'overview' as const, selectedId: undefined,
      }] : []),
      ...ERP_NAVIGATION.flatMap((group) => group.children
        .filter((child) => matches(`${child.label} ${child.description}`))
        .map((child) => ({
          kind: 'pages', key: `page-${child.id}`, label: child.label, detail: group.label,
          section: group.id, subpage: child.id, selectedId: undefined,
        }))),
      ...data.items.filter((item) => matches(`${item.sku} ${item.name}`)).map((item) => ({
        kind: 'items', key: item.id, label: item.name, detail: `${item.sku} · ${formatQty(item.onHand, item.baseUnit)} in stock`,
        section: 'catalog' as const, subpage: 'items' as const, selectedId: item.id,
      })),
      ...data.productionRuns.filter((run) => matches(`${run.batchNumber} ${run.crewName}`)).map((run) => ({
        kind: 'batches', key: run.id, label: run.batchNumber, detail: run.crewName,
        section: 'production' as const, subpage: 'production_runs' as const, selectedId: run.id,
      })),
      ...data.dealers.filter((dealer) => matches(`${dealer.name} ${dealer.city}`)).map((dealer) => ({
        kind: 'customers', key: dealer.id, label: dealer.name, detail: dealer.city,
        section: 'sales' as const, subpage: 'customers_dealers' as const, selectedId: dealer.id,
      })),
    ].filter(result => searchScope === 'all' || searchScope === result.kind)
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(query)) - Number(a.label.toLowerCase().startsWith(query)))
      .slice(0, 8);
  }, [data.dealers, data.items, data.productionRuns, searchQuery, searchScope]);

  function selectSearch(result: (typeof searchResults)[number]) {
    openPage(result.section, result.subpage, { selectedId: result.selectedId });
    setSearchQuery('');
    setSearchFocused(false);
    workspace.current?.focus({ preventScroll: true });
  }

  const pendingBatches = data.productionRuns.filter((run) => run.status === 'pending_approval').length;
  const lowStock = data.items.filter((item) => item.reorderLevel > 0 && item.onHand <= item.reorderLevel).length;
  const overdue = data.dealers.filter((dealer) => dealer.overdueAmount > 0).length;
  const unpaid = liveThekaLines.filter((line) => line.paymentStatus === 'unpaid')
    .reduce((sum, line) => sum + line.netPay, 0);

  const alerts = [
    ...(pendingBatches ? [{
      label: 'Production waiting for approval', detail: `${pendingBatches} ${pendingBatches === 1 ? 'batch' : 'batches'}`,
      action: () => openPage('production', 'production_runs', { filter: 'pending_approval' }),
    }] : []),
    ...(lowStock ? [{
      label: 'Items low in stock', detail: `${lowStock} ${lowStock === 1 ? 'item' : 'items'}`,
      action: () => openPage('inventory', 'stock', { filter: 'low_stock' }),
    }] : []),
    ...(permissions.canViewAccountsCogs && overdue ? [{
      label: 'Overdue dealer payments', detail: `${overdue} ${overdue === 1 ? 'dealer' : 'dealers'}`,
      action: () => openPage('finance', 'receivables_payables'),
    }] : []),
    ...(permissions.canViewPayrollTotals && unpaid > 0 ? [{
      label: 'Unpaid Thursday piecework', detail: formatPKR(unpaid),
      action: () => openPage('hr_payroll', 'thursday_theka'),
    }] : []),
  ];

  return (
    <div className="min-h-dvh md:flex" onKeyDown={(event) => {
      if (event.key === 'Escape') {
        if (mobileMenu) closeNavigation();
        setPanel(null);
        setSearchFocused(false);
      }
    }}>
      <a href="#workspace" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3 focus:text-[#111114]">
        Skip to page content
      </a>
      {mobileMenu && (
        <button type="button" aria-label="Close menu" className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={closeNavigation} />
      )}
      <aside
        id="factory-menu"
        className={cn(
          'fixed inset-y-0 left-0 z-50 h-dvh w-64 shrink-0 flex-col border-r border-[var(--erp-card-border)] bg-[var(--erp-navigation)] md:sticky md:top-0 md:z-30 md:flex',
          mobileMenu ? 'flex' : 'hidden',
          collapsed && 'md:w-[76px]'
        )}
      >
        <div className="sidebar-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
          <div className="mb-4 flex items-center gap-2 rounded-xl px-1.5 py-2">
            <button type="button" onClick={() => openPage('dashboard', 'overview')} aria-label="GMS Fans dashboard" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--accent-fill)] text-white">
                <Fan className="size-5" aria-hidden="true" />
              </span>
              <span className={cn('min-w-0', collapsed && 'md:hidden')}>
                <span className="block text-sm font-semibold">GMS Fans</span>
                <span className="block text-xs text-[#52525B] dark:text-[#A1A1AA]">Factory workspace</span>
              </span>
            </button>
            <button type="button" onClick={closeNavigation} aria-label="Close navigation" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-[#F4F4F6] dark:hover:bg-[#232531] md:hidden">
              <X className="size-4" aria-hidden="true" />
            </button>
            {!collapsed && (
              <button type="button" onClick={() => setCollapsed(true)} aria-label="Collapse sidebar" className="hidden size-7 shrink-0 place-items-center rounded-lg hover:bg-[#F4F4F6] dark:hover:bg-[#232531] md:grid">
                <PanelLeftClose className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {collapsed && (
            <button type="button" onClick={() => setCollapsed(false)} aria-label="Expand sidebar" className="mb-3 hidden w-full place-items-center rounded-lg p-2 hover:bg-white dark:hover:bg-[#1D1F28] md:grid">
              <PanelLeftOpen className="size-4" aria-hidden="true" />
            </button>
          )}

          <nav aria-label="Primary navigation" className="space-y-1"><LayoutGroup id="factory-sidebar">
            {navigation.map((group) => {
              const Icon = group.icon;
              const active = route.section === group.id;
              const expandable = group.children.length > 0;
              const expanded = expandable && active && collapsedGroup !== group.id;
              return (
                <div key={group.id}>
                  {sectionHeadings[group.id] && <p className={cn('mb-1 mt-5 px-2.5 text-[11px] font-semibold tracking-wide text-[var(--erp-chart-caption)]', collapsed && 'md:sr-only')}>
                    {sectionHeadings[group.id]}
                  </p>}
                  <button
                    type="button"
                    aria-label={group.label}
                    aria-current={active && !expandable ? 'page' : undefined}
                    aria-expanded={expandable ? expanded && (!collapsed || mobileMenu) : undefined}
                    aria-controls={expandable ? `menu-${group.id}` : undefined}
                    title={collapsed ? group.label : undefined}
                    onClick={() => {
                      if (collapsed && !mobileMenu) {
                        setCollapsed(false);
                        openPage(group.id, group.defaultSubpage);
                      } else if (active && expandable) {
                        setCollapsedGroup(expanded ? group.id : null);
                      } else if (mobileMenu && expandable) {
                        setCollapsedGroup(null);
                        navigate(group.id, group.defaultSubpage);
                      } else {
                        openPage(group.id, group.defaultSubpage);
                      }
                    }}
                    className={cn('relative isolate flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-[background-color,color,box-shadow]',
                      active ? 'font-semibold text-[var(--accent-ink)]' : 'font-medium text-[#52525B] hover:bg-[#FAFAFA] hover:text-[#111114] hover:shadow-(--erp-card-shadow) dark:text-[#A1A1AA] dark:hover:bg-[#1C1E28] dark:hover:text-white',
                      collapsed && 'md:justify-center')}
                  >
                    {active && (reduceMotion ? <span className="absolute inset-0 -z-10 rounded-xl bg-[var(--accent-soft)]" aria-hidden="true" />
                      : <motion.span layoutId="selected-section" transition={{ type: 'spring', stiffness: 440, damping: 42 }}
                        className="absolute inset-0 -z-10 rounded-xl bg-[var(--accent-soft)]" aria-hidden="true" />)}
                    <Icon className="size-[17px] shrink-0" aria-hidden="true" />
                    <span className={cn('min-w-0 flex-1', collapsed && 'md:hidden')}>{group.label}</span>
                    {expandable && <ChevronDown className={cn('size-4 shrink-0 transition-transform', expanded && 'rotate-180', collapsed && 'md:hidden')} aria-hidden="true" />}
                  </button>
                  {expandable && (
                    <div id={`menu-${group.id}`} hidden={!expanded} className={cn('ml-4 mt-1 space-y-0.5 border-l border-[#DEDEDE] pl-2 dark:border-[#262834]', collapsed && 'md:hidden')}>
                      {group.children.map((child) => {
                        const selected = active && route.subpage === child.id;
                        return (
                          <button key={child.id} type="button" aria-current={selected ? 'page' : undefined} onClick={() => openPage(group.id, child.id)}
                            className={cn('w-full cursor-pointer rounded-lg px-2.5 py-2 text-left text-sm leading-snug transition-colors',
                              selected ? 'bg-[#E4E4E4] font-semibold text-[var(--accent-ink)] dark:bg-[var(--accent-soft)]' : 'text-[#52525B] hover:bg-[#FAFAFA] hover:text-[#111114] dark:text-[#A1A1AA] dark:hover:bg-[#1C1E28] dark:hover:text-white')}>
                            {child.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </LayoutGroup></nav>
        </div>

        <div className="space-y-0.5 border-t border-[#DEDEDE] p-3 dark:border-[#20222C]">
          {[
            { label: 'Getting started', icon: CircleHelp, action: () => setWalkthroughOpen(true) },
            { label: 'Find a page', icon: Map, action: () => setSitemapOpen(true) },
            { label: darkMode ? 'Use light mode' : 'Use dark mode', icon: Moon, action: toggleDarkMode },
          ].map(({ label, icon: Icon, action }) => (
            <button key={label} type="button" title={collapsed ? label : undefined} aria-label={label} onClick={() => {
              setMobileMenu(false);
              action();
            }} className={cn('flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-[#52525B] transition-colors hover:bg-[#FAFAFA] hover:text-[#111114] dark:text-[#A1A1AA] dark:hover:bg-[#1C1E28] dark:hover:text-white', collapsed && 'md:justify-center')}>
              <Icon className="size-4 shrink-0" aria-hidden="true" /><span className={cn(collapsed && 'md:hidden')}>{label}</span>
            </button>
          ))}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-[#EBEBF0] bg-white px-3 dark:border-[#20222C] dark:bg-[#0D0E12] sm:gap-3 sm:px-6">
          <button type="button" ref={menuTrigger} aria-label="Open navigation" aria-expanded={mobileMenu} aria-controls="factory-menu" onClick={() => setMobileMenu(true)} className={cn(iconButtonClass, 'md:hidden')}>
            <Menu className="size-5" aria-hidden="true" />
          </button>
          <span className="mr-auto hidden truncate text-sm font-medium text-[#52525B] dark:text-[#A1A1AA] lg:block">{currentGroup?.children.find(child => child.id === route.subpage)?.label ?? currentGroup?.label}</span>
          <div className="relative min-w-0 flex-1 lg:max-w-xs" onFocus={() => setSearchFocused(true)} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setSearchFocused(false);
          }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 z-[1] size-4 -translate-y-1/2 text-[#62626B]" aria-hidden="true" />
            <input ref={searchInput} type="search" role="combobox" aria-autocomplete="list" aria-expanded={searchFocused}
              aria-controls={searchFocused ? 'workspace-search-results' : undefined} aria-activedescendant={searchFocused && searchResults[activeSearchIndex] ? 'workspace-result-' + activeSearchIndex : undefined}
              aria-label="Search items, batches, customers, or pages" placeholder="Search workspace" value={searchQuery}
              onChange={(event) => { setSearchQuery(event.target.value); setActiveSearchIndex(0); setSearchFocused(true); }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setSearchFocused(true);
                  const offset = event.key === 'ArrowDown' ? 1 : -1;
                  const nextIndex = searchFocused ? Math.max(0, Math.min(searchResults.length - 1, activeSearchIndex + offset)) : 0;
                  setActiveSearchIndex(nextIndex);
                  document.getElementById('workspace-result-' + nextIndex)?.scrollIntoView({ block: 'nearest' });
                }
                if (event.key === 'Enter' && searchFocused && searchResults[activeSearchIndex]) selectSearch(searchResults[activeSearchIndex]);
              }}
              className="h-11 w-full rounded-full border border-[var(--erp-card-border)] bg-[var(--erp-workspace)] pl-9 pr-10 text-sm placeholder:text-[var(--erp-chart-caption)]" />
            {!searchQuery && <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 text-xs text-[var(--erp-chart-caption)] sm:block" aria-hidden="true">⌘/Ctrl K</kbd>}
            {searchFocused && (
              <div className={cn(panelClass, 'erp-search-popover absolute inset-x-0 top-full mt-2 max-h-[60dvh] overflow-auto p-2 sm:right-0 sm:left-auto sm:min-w-96')}>
                <div aria-label="Search filters" className="mb-1 flex flex-wrap gap-1 border-b border-[var(--erp-card-border)] pb-2">
                  {Object.entries(searchScopes).map(([scope, label]) => <button key={scope} type="button"
                    aria-pressed={scope === searchScope} onClick={() => { setSearchScope(scope as keyof typeof searchScopes); setActiveSearchIndex(0); searchInput.current?.focus(); }}
                    className={cn('min-h-9 rounded-full px-2.5 text-xs font-medium', scope === searchScope ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'hover:bg-[var(--erp-workspace)]')}>
                    {label}
                  </button>)}
                </div>
                <div id="workspace-search-results" role="listbox" aria-label="Search results">
                  {searchResults.map((result, index) => (
                    <button id={'workspace-result-' + index} role="option" aria-selected={index === activeSearchIndex} tabIndex={-1} key={result.key}
                      type="button" onPointerMove={() => setActiveSearchIndex(index)} onClick={() => selectSearch(result)}
                      className={cn('block min-h-11 w-full rounded-lg p-2 text-left', index === activeSearchIndex && 'bg-[var(--accent-soft)]')}>
                      <span className="block text-sm font-medium">{result.label}</span>
                      <span className="block text-xs text-[var(--erp-chart-caption)]">{result.detail}</span>
                    </button>
                  ))}
                </div>
                <p role="status" className="px-2 py-1 text-xs text-[var(--erp-chart-caption)]">
                  {searchQuery.trim() ? searchResults.length ? `${searchResults.length} shown · ↑ ↓ to browse · Enter to open` : 'No matches. Try another term or filter.' : 'Search by page, SKU, item name, batch, or customer.'}
                </p>
              </div>
            )}          </div>

          <div className="relative">
            <button type="button" aria-label={`Factory alerts (${alerts.length})`} aria-expanded={panel === 'alerts'} className={iconButtonClass} onClick={() => setPanel(panel === 'alerts' ? null : 'alerts')}>
              <Bell className="size-4" aria-hidden="true" />
              {alerts.length > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-[#111114] text-[10px] text-white dark:bg-[var(--accent-fill)]">{alerts.length}</span>}
            </button>
            {panel === 'alerts' && (
              <div className={cn(panelClass, 'fixed inset-x-3 top-[4.25rem] p-3 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72')}>
                <h2 className="px-2 pb-1 text-sm font-semibold">Factory alerts</h2>
                {alerts.length ? alerts.map((alert) => (
                  <button key={alert.label} type="button" onClick={alert.action} className="block w-full rounded-lg p-2 text-left hover:bg-[#F7F7F9] dark:hover:bg-[#1D1F28]">
                    <span className="block text-sm font-medium">{alert.label}</span>
                    <span className="block text-xs text-[#52525B] dark:text-[#A1A1AA]">{alert.detail}</span>
                  </button>
                )) : <p className="px-2 py-1 text-sm text-[#52525B] dark:text-[#A1A1AA]">Nothing needs your attention.</p>}
              </div>
            )}
          </div>
          <div className="shrink-0" onClickCapture={() => setPanel(null)}>
            <SearchableDropdown aria-label="Switch demo role" placeholder="Choose a demo role" value={role}
              onChange={value => setRole(value as UserRole)}
              options={Object.entries(ROLE_META).map(([value, user]) => ({ value, label: user.title, detail: user.name }))}
              triggerClassName="h-10 rounded-xl border-transparent px-1 py-0 hover:bg-[#F4F4F6] dark:border-transparent dark:hover:bg-[#171820] sm:px-2 [&>svg]:hidden sm:[&>svg]:block"
              triggerContent={<div className="flex items-center gap-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#111114] text-xs font-semibold text-white dark:bg-[var(--accent-fill)]">{currentUser.initials}</span>
                <span className="hidden whitespace-nowrap text-sm font-medium xl:block">{currentUser.name}</span>
              </div>} />
          </div>
        </header>

        <main ref={workspace} id="workspace" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1440px] p-4 outline-none sm:p-6">
          {children}
        </main>
      </div>

      {toast && (
        <div role={toast.tone === 'warning' ? 'alert' : 'status'} className="fixed inset-x-4 bottom-4 z-50 flex items-start gap-3 rounded-2xl bg-[#111114] p-4 text-white shadow-lg dark:bg-white dark:text-[#111114] sm:left-auto sm:max-w-sm">
          {toast.tone === 'warning' ? <AlertCircle className="size-4 shrink-0 text-amber-400 dark:text-amber-700" aria-hidden="true" />
            : toast.tone === 'info' ? <Info className="size-4 shrink-0" aria-hidden="true" />
              : <CheckCircle2 className="size-4 shrink-0 text-green-400 dark:text-green-700" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">{toast.title}</div>
            {toast.detail && <div className="mt-1 text-sm opacity-85">{toast.detail}</div>}
          </div>
          <button type="button" onClick={dismissToast} aria-label="Dismiss message" className="shrink-0 rounded p-0.5"><X className="size-4" aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
