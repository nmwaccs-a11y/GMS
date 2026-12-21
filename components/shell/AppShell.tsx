'use client';

import { factoryDate } from '@/lib/procurement';
import { parchiReminders } from '@/lib/parchi';
import { REPORTS, reportById } from '@/lib/reports';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ChevronDown, CircleHelp, Factory, Fan, FileText, Menu, Package, Moon, PanelLeftClose, PanelLeftOpen, LogOut, MenuTree, Users, X } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { ERP_NAVIGATION, NAV_HEADINGS } from './nav-config';
import type { NavSectionId, SubPageId, UserRole } from '@/lib/erp-types';
import { formatPKR, formatQty, getRolePermissions } from '@/lib/erp-engine';
import { FormDraftKeeper } from './FormDraftKeeper';
import { BranchedNav } from './BranchedNav';
import { useNavStyle } from './nav-style';
import { OverdueAlerts } from './OverdueAlerts';
import { cn } from '@/lib/utils';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { setGlassTempo } from '@/components/liquid-glass/engine';
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from '@/components/liquid-glass/glass-dropdown-menu';
import { GlassMenu, GlassMenuContent, GlassMenuGroup, GlassMenuLabel, GlassMenuRadioGroup, GlassMenuRadioItem, GlassMenuTrigger } from '@/components/liquid-glass/glass-menu';
import { GlassPopover, GlassPopoverContent, GlassPopoverTitle, GlassPopoverTrigger } from '@/components/liquid-glass/glass-popover';
import { GlassSearch, type GlassSearchItem, type GlassSearchLayer } from '@/components/liquid-glass/glass-search';
import { GlassToaster, toast as glassToast } from '@/components/liquid-glass/glass-toast';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { useAuth } from '@/lib/auth';
import { Spinner } from '@/components/ui/Loading';

setGlassTempo('quick');

/** The header sits on the page: a short shadow, not the kit's floating one. */
const SEARCH_OPTICS = { shadow: 0.6, shadowSoftness: 0.8, shadowOffset: 0.6 };

const ROLE_META: Record<UserRole, { name: string; title: string; initials: string }> = {
  owner_admin: { name: 'Tariq Mahmood', title: 'Owner / Admin', initials: 'TM' },
  production_supervisor: { name: 'Rana Kamran', title: 'Production Supervisor', initials: 'RK' },
  accounts_officer: { name: 'Faisal Nawaz', title: 'Accounts Officer', initials: 'FN' },
  dispatch_clerk: { name: 'Waqas Safdar', title: 'Dispatch & Store', initials: 'WS' },
};

const iconButtonClass = 'relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-fg-3 transition-[background-color,color,scale] duration-150 hover:bg-surface-3 hover:text-fg active:scale-95 aria-expanded:bg-surface-3 aria-expanded:text-fg';
const navRowClass = 'relative isolate flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-lg px-[9px] text-left text-[13px] transition-colors duration-150';
// Labels fade instead of unmounting so the sidebar width can animate without content jumping.
const fadeLabel = (collapsed: boolean) => collapsed
  ? 'md:opacity-0 md:pointer-events-none transition-opacity duration-100 ease-out'
  : 'opacity-100 transition-opacity duration-200 ease-out md:delay-100';

const navigation = ERP_NAVIGATION;
const salesTabs = new Set<SubPageId>(['sales_orders', 'sales_invoices', 'sales_returns', 'finished_goods_to_customers']);

export function AppShell({ children }: { children: React.ReactNode }) {
  const { data, liveThekaLines, route, navigate, role, setRole, syncStatus, liveStatus, sharedLedger, darkMode, toggleDarkMode, setWalkthroughOpen, toast, dismissToast } = useErp();
  const [collapsed, setCollapsed] = useState(false);
  const [navStyle, setNavStyle] = useNavStyle();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [collapsedGroup, setCollapsedGroup] = useState<NavSectionId | null>(null);
  const reduceMotion = useReducedMotion();
  const searchBox = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const currentUser = auth.profile
    ? { name: auth.profile.fullName, title: ROLE_META[role].title, initials: initialsOf(auth.profile.fullName) }
    : ROLE_META[role];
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
        searchBox.current?.querySelector('input')?.focus();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  // The store holds one message at a time; the toaster stacks them and handles their timing.
  useEffect(() => {
    if (!toast) return;
    glassToast({ id: toast.id, title: toast.title, description: toast.detail, type: toast.tone, duration: 4200,
      onDismiss: ({ reason }) => { if (reason !== 'timeout' && reason !== 'imperative') dismissToast(); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  function closeNavigation() {
    setMobileMenu(false);
    menuTrigger.current?.focus();
  }

  function openPage(section: NavSectionId, subpage: SubPageId, options?: { selectedId?: string; filter?: string }) {
    setMobileMenu(false);
    setCollapsedGroup(null);
    navigate(section, subpage, options);
  }

  const { layers: searchLayers, targets: searchTargets } = useMemo(() => {
    const targets = new Map<string, { section: NavSectionId; subpage: SubPageId; selectedId?: string }>();
    const entry = (value: string, label: string, description: string, keywords: string[], section: NavSectionId, subpage: SubPageId, selectedId?: string): GlassSearchItem => {
      targets.set(value, { section, subpage, selectedId });
      return { value, label, description, keywords };
    };
    const layers: GlassSearchLayer[] = [
      { value: 'pages', label: 'Pages', icon: <FileText />, items: [
        entry('page-overview', 'Dashboard', 'Factory overview', [], 'dashboard', 'overview'),
        ...ERP_NAVIGATION.flatMap(group => group.children.map(child =>
          entry(`page-${child.id}`, child.label, group.label, [child.description], group.id, child.id))),
        ...REPORTS.filter(report => !report.page).map(report =>
          entry(`report-${report.id}`, report.title, 'Reports', [report.summary, 'report'], 'reports', report.category as SubPageId, report.id)),
      ] },
      { value: 'items', label: 'Items', icon: <Package />, items: data.items.map(item =>
        entry(item.id, item.name, `${item.sku} · ${formatQty(item.onHand, item.baseUnit)} in stock`, [item.sku], 'master_data', 'items', item.id)) },
      { value: 'batches', label: 'Batches', icon: <Factory />, items: data.productionRuns.map(run =>
        entry(run.id, run.batchNumber, run.crewName, [run.crewName], 'production', 'production_runs', run.id)) },
      { value: 'customers', label: 'Customers', icon: <Users />, items: data.dealers.map(dealer =>
        entry(dealer.id, dealer.name, dealer.city, [dealer.city], 'master_data', 'customers_dealers', dealer.id)) },
    ];
    return { layers, targets };
  }, [data.dealers, data.items, data.productionRuns]);

  const pendingBatches = data.productionRuns.filter((run) => run.status === 'pending_approval').length;
  const lowStock = data.items.filter((item) => item.reorderLevel > 0 && item.onHand <= item.reorderLevel).length;
  const overdue = data.dealers.filter((dealer) => dealer.overdueAmount > 0).length;
  const unpaid = liveThekaLines.filter((line) => line.paymentStatus === 'unpaid')
    .reduce((sum, line) => sum + line.netPay, 0);

  const parchiDue = parchiReminders(data, factoryDate());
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
      action: () => openPage('reports', 'receivables_payables'),
    }] : []),
    ...(permissions.canViewAccountsCogs && parchiDue.overdue.length ? [{
      label: 'Overdue parchis', detail: `${parchiDue.overdue.length} · ${formatPKR(parchiDue.overdueAmount)} outstanding`,
      action: () => openPage('finance', 'parchi', { filter: 'overdue' }),
    }] : []),
    ...(permissions.canViewAccountsCogs && parchiDue.dueSoon.length ? [{
      label: 'Parchis due in the next 3 days', detail: `${parchiDue.dueSoon.length} · ${formatPKR(parchiDue.dueSoonAmount)}`,
      action: () => openPage('finance', 'parchi', { filter: 'due_soon' }),
    }] : []),
    ...(permissions.canViewPayrollTotals && unpaid > 0 ? [{
      label: 'Unpaid Thursday piecework', detail: formatPKR(unpaid),
      action: () => openPage('hr_payroll', 'thursday_theka'),
    }] : []),
  ];

  const currentPage = currentGroup?.children.find(child => child.id === route.subpage);
  const parentPage = currentPage?.parent ? currentGroup?.children.find(child => child.id === currentPage.parent) : undefined;
  const openReport = route.section === 'reports' && currentPage && !currentPage.hidden ? reportById(route.selectedId) : undefined;

  return (
    <div className="min-h-dvh bg-chrome md:flex" onKeyDown={(event) => {
      if (event.key === 'Escape') {
        if (mobileMenu) closeNavigation();
      }
    }}>
      <a href="#workspace" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3 focus:text-fg">
        Skip to page content
      </a>
      {mobileMenu && (
        <button type="button" aria-label="Close menu" className="erp-fade fixed inset-0 z-40 bg-black/25 md:hidden" onClick={closeNavigation} />
      )}
      <aside
        id="factory-menu"
        className={cn(
          'fixed inset-y-0 left-0 z-50 h-dvh w-60 shrink-0 flex-col overflow-x-hidden bg-chrome md:sticky md:top-0 md:z-30 md:flex print:hidden',
          'md:transition-[width] md:duration-300 md:ease-(--ease-in-out-quart) motion-reduce:transition-none',
          mobileMenu ? 'flex border-r border-line shadow-(--overlay-shadow)' : 'hidden',
          collapsed && 'md:w-[60px]'
        )}
      >
        <div className="relative flex h-12 shrink-0 items-center gap-1 px-3">
          <button type="button" onClick={() => collapsed && !mobileMenu ? setCollapsed(false) : openPage('dashboard', 'overview')}
            aria-label={collapsed && !mobileMenu ? 'Expand sidebar' : 'GMS Fans dashboard'} title={collapsed ? 'Expand sidebar' : undefined}
            className="group/brand flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left transition-colors hover:bg-surface-3">
            <span className="relative grid size-6 shrink-0 place-items-center rounded-md bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/18%),0_1px_2px_rgb(0_0_0/20%)]">
              <Fan className={cn('size-4 transition-[opacity,scale] duration-200', collapsed && 'md:group-hover/brand:scale-75 md:group-hover/brand:opacity-0')} weight="fill" aria-hidden="true" />
              {collapsed && <PanelLeftOpen className="absolute size-4 scale-75 opacity-0 transition-[opacity,scale] duration-200 max-md:hidden group-hover/brand:scale-100 group-hover/brand:opacity-100" aria-hidden="true" />}
            </span>
            <span className={cn('min-w-0 truncate text-[13px] font-semibold tracking-[-0.01em]', fadeLabel(collapsed))}>GMS Fans</span>
          </button>
          <button type="button" onClick={closeNavigation} aria-label="Close navigation" className={cn(iconButtonClass, 'md:hidden')}>
            <X className="size-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setCollapsed(true)} aria-label="Collapse sidebar" title="Collapse sidebar" tabIndex={collapsed ? -1 : undefined} aria-hidden={collapsed || undefined}
            className={cn(iconButtonClass, 'absolute right-3 top-2 hidden md:grid', fadeLabel(collapsed))}>
            <PanelLeftClose className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="sidebar-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-3 pb-3 pt-3">

          {navStyle === 'branched' && (!collapsed || mobileMenu)
            ? <BranchedNav currentPage={currentPage} onOpenPage={(section, subpage) => openPage(section, subpage)} />
            : <nav aria-label="Primary navigation" className="space-y-px"><LayoutGroup id="factory-sidebar">
            {navigation.map((group) => {
              const Icon = group.icon;
              const active = route.section === group.id;
              const expandable = group.children.some((child) => !child.hidden);
              const expanded = expandable && active && collapsedGroup !== group.id;
              return (
                <div key={group.id}>
                  {NAV_HEADINGS[group.id] && <p className={cn('mb-1 mt-5 truncate px-2 text-[11px] font-medium text-fg-4', fadeLabel(collapsed))}>
                    {NAV_HEADINGS[group.id]}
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
                    className={cn(navRowClass, 'group/nav',
                      active ? 'font-medium text-fg' : 'text-fg-2 hover:bg-surface-3 hover:text-fg')}
                  >
                    {active && (!expanded || (collapsed && !mobileMenu)) && (reduceMotion ? <span className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-(--erp-card-shadow) ring-1 ring-line" aria-hidden="true" />
                      : <motion.span layoutId="selected-section" transition={{ type: 'spring', stiffness: 520, damping: 44, mass: 0.8 }}
                        className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-(--erp-card-shadow) ring-1 ring-line" aria-hidden="true" />)}
                    <Icon className={cn('size-[18px] shrink-0 transition-colors', active ? 'text-accent' : 'text-fg-3 group-hover/nav:text-fg-2')} weight={active ? 'duotone' : 'regular'} aria-hidden="true" />
                    <span className={cn('min-w-0 flex-1 truncate', fadeLabel(collapsed))}>{group.label}</span>
                    {expandable && <ChevronDown className={cn('size-3 shrink-0 text-fg-4 transition-transform duration-200 ease-(--ease-out-quint)', !expanded && '-rotate-90', fadeLabel(collapsed))} aria-hidden="true" />}
                  </button>
                  {expandable && (
                    <div id={`menu-${group.id}`} inert={!(expanded && (!collapsed || mobileMenu))} aria-hidden={!(expanded && (!collapsed || mobileMenu)) || undefined}
                      className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-(--ease-in-out-quart) motion-reduce:transition-none',
                        expanded && (!collapsed || mobileMenu) ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                    <div className="min-h-0 overflow-hidden">
                    <div className="relative ml-[17px] mt-px space-y-px pb-1 pl-3 before:absolute before:inset-y-1 before:left-0 before:w-px before:bg-line-strong">
                      {group.children.filter((child) => !child.hidden).map((child) => {
                        const selected = active && (route.subpage === child.id || currentPage?.parent === child.id || currentPage?.tabOf === child.id);
                        return (
                          <button key={child.id} type="button" aria-current={selected ? 'page' : undefined} onClick={() => openPage(group.id, child.id)}
                            className={cn(navRowClass, 'h-7 px-2',
                              selected ? 'font-medium text-fg' : 'text-fg-3 hover:bg-surface-3 hover:text-fg')}>
                            {selected && (!collapsed || mobileMenu) && (reduceMotion ? <span className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-(--erp-card-shadow) ring-1 ring-line" aria-hidden="true" />
                              : <motion.span layoutId="selected-section" transition={{ type: 'spring', stiffness: 520, damping: 44, mass: 0.8 }}
                                className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-(--erp-card-shadow) ring-1 ring-line" aria-hidden="true" />)}
                            {selected && <span className="absolute -left-3 top-1/2 h-3.5 w-px -translate-y-1/2 bg-accent" aria-hidden="true" />}
                            <span className="truncate">{child.navLabel ?? child.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    </div>
                    </div>
                  )}
                </div>
              );
            })}
          </LayoutGroup></nav>}
        </div>

        <div className="space-y-px px-3 pb-3 pt-2">
          {[
            { label: 'Getting started', icon: CircleHelp, action: () => setWalkthroughOpen(true) },
            // Switch between the branched tree menu and the classic sidebar; the choice is kept in this browser.
            { label: navStyle === 'branched' ? 'Use classic menu' : 'Use branched menu', icon: MenuTree,
              action: () => setNavStyle(navStyle === 'branched' ? 'classic' : 'branched') },
          ].map(({ label, icon: Icon, action }) => (
            <button key={label} type="button" title={collapsed ? label : undefined} aria-label={label} onClick={() => {
              setMobileMenu(false);
              action();
            }} className={cn(navRowClass, 'px-2.5 text-fg-3 hover:bg-surface-3 hover:text-fg')}>
              <Icon className="size-4 shrink-0" weight="regular" aria-hidden="true" /><span className={cn('truncate', fadeLabel(collapsed))}>{label}</span>
            </button>
          ))}
          {collapsed && !mobileMenu
            ? <button type="button" title="Dark mode" aria-label="Dark mode" aria-pressed={darkMode} onClick={toggleDarkMode} className={cn(navRowClass, 'px-2.5 text-fg-3 hover:bg-surface-3 hover:text-fg')}>
              <Moon className="size-4 shrink-0" weight="regular" aria-hidden="true" />
            </button>
            : <label className={cn(navRowClass, 'px-2.5 text-fg-3 hover:bg-surface-3 hover:text-fg')}>
              <Moon className="size-4 shrink-0" weight="regular" aria-hidden="true" /><span className="flex-1 truncate">Dark mode</span>
              <Switch label="" size="sm" color="#5b5bd6" checked={darkMode} onChange={toggleDarkMode} />
            </label>}
          {auth.enabled && (
            <button type="button" title={collapsed ? 'Sign out' : undefined} aria-label="Sign out" disabled={signingOut}
              onClick={() => { setSigningOut(true); auth.signOut().finally(() => setSigningOut(false)); }}
              className={cn(navRowClass, 'px-2.5 text-fg-3 hover:bg-danger-soft hover:text-danger disabled:opacity-70')}>
              {signingOut ? <Spinner /> : <LogOut className="size-4 shrink-0" weight="regular" aria-hidden="true" />}
              <span className={cn('truncate', fadeLabel(collapsed))}>{signingOut ? 'Signing out…' : 'Sign out'}</span>
            </button>
          )}
        </div>
      </aside>

      <div className="min-w-0 flex-1 md:py-2 md:pr-2">
        <div className="min-h-dvh bg-surface md:min-h-[calc(100dvh-1rem)] md:rounded-xl md:shadow-(--panel-shadow)">
        <header className="sticky top-0 z-30 flex print:hidden h-14 items-center gap-2.5 border-b border-line bg-surface/85 px-3 backdrop-blur-md backdrop-saturate-150 md:rounded-t-xl sm:px-5">
          <button type="button" ref={menuTrigger} aria-label="Open navigation" aria-expanded={mobileMenu} aria-controls="factory-menu" onClick={() => setMobileMenu(true)} className={cn(iconButtonClass, 'md:hidden')}>
            <Menu className="size-4" aria-hidden="true" />
          </button>
          <nav aria-label="Breadcrumb" className="mr-auto hidden min-w-0 items-center gap-1.5 text-[13px] lg:flex">
            {currentGroup && currentGroup.id !== 'dashboard' ? <>
              <button type="button" onClick={() => openPage(currentGroup.id, currentGroup.defaultSubpage)} className="truncate rounded-md px-1 text-fg-3 transition-colors hover:text-fg">{currentGroup.label}</button>
              <ChevronDown className="size-3 -rotate-90 text-fg-4" aria-hidden="true" />
              {(parentPage || openReport) && <>
                <button type="button" onClick={() => openPage(currentGroup.id, (parentPage ?? currentPage)!.id)} className="truncate rounded-md px-1 text-fg-3 transition-colors hover:text-fg">{(parentPage ?? currentPage)!.label}</button>
                <ChevronDown className="size-3 -rotate-90 text-fg-4" aria-hidden="true" />
              </>}
              <span className="truncate px-1 font-medium text-fg" aria-current="page">{openReport?.title ?? currentPage?.label ?? currentGroup.label}</span>
            </> : <span className="px-1 font-medium text-fg" aria-current="page">Dashboard</span>}
          </nav>
          <div ref={searchBox} className="relative min-w-0 flex-1 lg:max-w-80">
            <GlassSearch label="Search items, batches, customers, or pages" placeholder="Search or jump to…" className="w-full" optics={SEARCH_OPTICS}
              layers={searchLayers} limit={12} empty="No matches. Try another term or filter."
              onAction={item => {
                const target = searchTargets.get(item.value);
                if (target) openPage(target.section, target.subpage, { selectedId: target.selectedId });
              }} />
          </div>

          <GlassPopover open={alertsOpen} onOpenChange={open => setAlertsOpen(open)}>
            <GlassPopoverTrigger aria-label={`Factory alerts (${alerts.length})`} className="relative size-10! px-0!">
              <span className="relative grid">
                <Bell aria-hidden="true" />
                {alerts.length > 0 && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-danger" />}
              </span>
            </GlassPopoverTrigger>
            <GlassPopoverContent align="end" sideOffset={8} className="w-80">
              <GlassPopoverTitle className="flex items-center justify-between text-[13px]!">Factory alerts <span className="text-xs font-normal tabular-nums opacity-70">{alerts.length}</span></GlassPopoverTitle>
              {alerts.length ? <div className="-mx-2 -mt-1">{alerts.map(alert => (
                <button key={alert.label} type="button" data-glass-pick="" onClick={() => { setAlertsOpen(false); alert.action(); }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left hover:bg-current/10">
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{alert.label}</span>
                    <span className="block text-xs opacity-75">{alert.detail}</span>
                  </span>
                  <ChevronDown className="size-3 shrink-0 -rotate-90 opacity-60" aria-hidden="true" />
                </button>
              ))}</div> : <p className="px-1 text-[13px] opacity-75">Nothing needs your attention.</p>}
            </GlassPopoverContent>
          </GlassPopover>
          {sharedLedger && <SyncBadge status={syncStatus} live={liveStatus} />}
          {auth.enabled ? <UserMenu name={currentUser.name} title={currentUser.title} initials={currentUser.initials}
            email={auth.profile?.email ?? ''} onSignOut={auth.signOut}
            onManageTeam={role === 'owner_admin' ? () => openPage('settings', 'users_roles') : undefined} />
          : <GlassMenu>
            <GlassMenuTrigger aria-label={'Switch demo role, now ' + currentUser.title} className="h-10! gap-2! px-2! text-[13px]!">
              <Avatar initials={currentUser.initials} />
              <span className="hidden pr-1.5 xl:block">{currentUser.name}</span>
            </GlassMenuTrigger>
            <GlassMenuContent align="end">
              <GlassMenuGroup>
                <GlassMenuLabel>Demo role</GlassMenuLabel>
                <GlassMenuRadioGroup value={role} onValueChange={value => setRole(value as UserRole)}>
                  {Object.entries(ROLE_META).map(([value, user]) => <GlassMenuRadioItem key={value} value={value} closeOnSelect className="h-12">
                    <span><span className="block text-[13px] leading-5">{user.title}</span><span className="block text-xs font-normal leading-4 opacity-70">{user.name}</span></span>
                  </GlassMenuRadioItem>)}
                </GlassMenuRadioGroup>
              </GlassMenuGroup>
            </GlassMenuContent>
          </GlassMenu>}
        </header>

        <main ref={workspace} id="workspace" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1360px] overflow-x-clip px-4 py-6 outline-none sm:px-8 sm:py-8">
          <div key={route.section} className="erp-page-enter">{children}</div>
          <FormDraftKeeper />
        </main>
        </div>
      </div>

      <OverdueAlerts lifted={Boolean(toast)} />
      <GlassToaster side="bottom" align="end" gather={false} title="Messages" />
    </div>
  );
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

function UserMenu({ name, title, initials, email, onSignOut, onManageTeam }: {
  name: string; title: string; initials: string; email: string;
  onSignOut: () => Promise<void>; onManageTeam?: () => void;
}) {
  const [signingOut, setSigningOut] = useState(false);
  return (
    <GlassDropdownMenu>
      <GlassDropdownMenuTrigger aria-label={`Account: ${name}`} className="h-10! gap-2! px-2! text-[13px]!">
        <Avatar initials={initials} />
        <span className="hidden max-w-40 truncate xl:block">{name}</span>
        <ChevronDown className="hidden size-3.5! sm:block" aria-hidden="true" />
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent align="end" className="w-64">
        <div className="px-3.5 pb-1 pt-2">
          <div className="truncate text-[13px] font-semibold">{name}</div>
          <div className="truncate text-xs opacity-75">{email}</div>
          <div className="mt-1 text-xs font-medium">{title}</div>
        </div>
        <GlassDropdownMenuSeparator />
        {onManageTeam && <GlassDropdownMenuItem onSelect={onManageTeam}><Users aria-hidden="true" /> Manage team</GlassDropdownMenuItem>}
        <GlassDropdownMenuItem disabled={signingOut} onSelect={() => { setSigningOut(true); onSignOut().finally(() => setSigningOut(false)); }}>
          {signingOut ? <Spinner /> : <LogOut aria-hidden="true" />} {signingOut ? 'Signing out…' : 'Sign out'}
        </GlassDropdownMenuItem>
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  );
}

function Avatar({ initials }: { initials: string }) {
  return <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#7b7bea] to-accent text-[10px] font-semibold text-white">{initials}</span>;
}

function SyncBadge({ status, live }: { status: 'loading' | 'saved' | 'saving' | 'offline'; live: 'connecting' | 'live' | 'down' }) {
  const saved = status === 'saved';
  const label = status === 'offline' ? 'Offline, retrying' : !saved ? 'Saving…' : live === 'live' ? 'Live' : 'Saved · reconnecting';
  const title = status === 'offline' ? 'Changes are kept and saved when the connection returns.'
    : live === 'live' ? 'All changes saved. Changes other people make appear here as soon as they save.'
    : 'All changes saved. Reconnecting for live updates; meanwhile this page checks for changes every few seconds.';
  return (
    <span role="status" title={title}
      className={cn('hidden shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs sm:inline-flex',
        status === 'offline' ? 'bg-warning-soft text-warning' : 'text-fg-3')}>
      {saved
        ? <span aria-hidden="true" className={cn('size-1.5 rounded-full', live === 'live' ? 'bg-success' : 'bg-warning')} />
        : <Spinner className={cn('size-3.5', status === 'offline' ? 'text-warning' : 'text-accent')} />}
      {label}
    </span>
  );
}
