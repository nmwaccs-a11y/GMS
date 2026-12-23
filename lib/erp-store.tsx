'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ERP_NAVIGATION, sectionForPage } from '@/components/shell/nav-config';
import { useAuth } from './auth';
import { LiveLedger, type LiveStatus, type SyncStatus } from './erp-live';
import { remoteChangeNotice } from './live-notice';
import { AppSkeleton } from '@/components/ui/Loading';
import {
  getRolePermissions,
  formatPKR,
} from './erp-engine';
import { addDemoData, removeDemoData } from './demo-data';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import { applyPurchaseAction, checkDate, documentNumber, factoryDate, type PurchaseAction } from './procurement';
import { applyAccountSetup, applyCashbookEntry, canManageFinance, type AccountSetup, type CashbookInput } from './finance-registers';
import { applyStockAdjustment, type StockAdjustment } from './stock-adjustments';
import { applyThekaAction, lockedThekaBatch, weeklyThekaLines, type ThekaAction } from './theka-payroll';
import { applyWorkShift, type ShiftInput } from './work-shifts';
import { applyPieceRate, batchPieceRate, type PieceRateInput } from './piece-rates';
import { applyAttendance, type AttendanceInput } from './attendance';
import { applyCrew, removeCrew, type CrewInput } from './crews';
import { buildEmployee, canAddEmployee, EARNING_METHODS, PAYMENT_SCHEDULES, type NewEmployee } from './employee-records';
import { applyEntryEdit, type EntryEdit } from './entry-edits';
import { applySale, type SaleAction } from './sales';
import { adjustProductionRate } from './cost-adjustments';
import { reversePosting, type ReversalInput } from './posting-reversals';
import { postSupplierPayment } from './party-ledger';
import { postCustomerRefund, postCustomerPayment, type CustomerPaymentInput } from './customer-payments';
import { monthRange, type DashboardRange } from './dashboard-data';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { bomLineIssue, bomReleaseIssue, canBuildItem } from './manufacturing-boms';
import { cancelDamageClaim, claimHeldReturns, inspectDamageClaim, receiveDamageClaim, returnDamageClaim, settleDamageClaim, type DamageClaimInput, type InspectionInput, type SettlementInput as DamageSettlementInput } from './damage-claims';
import { applyItemPlan, type ItemPlan } from './item-plan';
import { cancelParchi, createParchi, reverseParchiSettlement, settleParchi, type ParchiInput, type SettlementInput } from './parchi';
import { TEXT_KEYS, changePartyOpening, cleanPartyInput, duplicatePartyError, nextPartyCode, postPartyOpening, type OpeningInput, type PartyInput, type PartyKind } from './party-master';
import { productCategories, saveProductCategory as saveCategoryRecord, type ProductCategoryInput } from './product-categories';
import { addDuplicateDispatchNote, deleteDuplicateDispatchNote, type DuplicateDispatchInput, type DuplicateDispatchNote } from './dispatch-notes';
import { deletePriceListRecord, savePriceListRecord, type PriceList, type PriceListInput } from './price-lists';
import { withCurrentAccountNames } from './account-names';
import { departmentList, saveDepartment as saveDepartmentRecord, saveWorkOperation as saveOperationRecord, type WorkListInput } from './work-lists';
import { assignWorkerOutput, withWorkerOutput, canEditProduction, nextProductionNumber, prepareProduction, priceProductionScrap, type ProductionInput } from './production-records';
import { postProduction, reverseProduction } from './production-ledger';
import type {
  Dealer,
  Supplier,
  BomLine,
  BomRevision,
  CatalogItem,
  EarningMethod,
  NavSectionId,
  PaymentSchedule,
  ProductCategory,
  ProductionRun,
  ProductionStatus,
  SubPageId,
  UserRole,
  WalkthroughStatus,
} from './erp-types';

export interface RouteState {
  section: NavSectionId;
  subpage: SubPageId;
  selectedId?: string;
  filter?: string;
}

function routeToHash(route: RouteState) {
  if (route.section === 'dashboard') return '';
  return '#/' + route.section + '/' + route.subpage + (route.selectedId ? '/' + encodeURIComponent(route.selectedId) : '');
}

function routeFromHash(hash: string): RouteState | null {
  const match = hash.match(/^#\/([a-z_]+)\/([a-z_]+)(?:\/([^/?#]+))?$/);
  if (!match) return null;
  // Pages moved between sections keep working from old links: look the page up by its id.
  const group = ERP_NAVIGATION.find(entry => entry.children.some(child => child.id === match[2]))
    ?? ERP_NAVIGATION.find(entry => entry.id === match[1]);
  const page = group?.children.find(child => child.id === match[2]);
  if (!group || !page) return null;
  return { section: group.id, subpage: page.id, selectedId: match[3] ? decodeURIComponent(match[3]) : undefined };
}

export interface ToastNotice {
  id: string;
  title: string;
  detail?: string;
  tone: 'success' | 'info' | 'warning';
}

interface ErpContextValue {
  data: ErpSeedData;
  liveThekaLines: ReturnType<typeof weeklyThekaLines>;
  route: RouteState;
  navigate: (section: NavSectionId, subpage: SubPageId, opts?: { selectedId?: string; filter?: string }) => void;
  role: UserRole;
  setRole: (role: UserRole) => void;
  dashboardRange: DashboardRange;
  setDashboardRange: (range: DashboardRange) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  walkthrough: WalkthroughStatus;
  walkthroughOpen: boolean;
  setWalkthroughOpen: (v: boolean) => void;
  toast: ToastNotice | null;
  dismissToast: () => void;
  resetDemoData: () => void;
  createParty: (kind: PartyKind, input: PartyInput & { opening?: { amount: number; date: string } }) => { code: string } | { error: string };
  /** Saves an edited customer or supplier. The code never changes; `opening` adds, corrects or (with 0) removes the opening balance. */
  updateParty: (kind: PartyKind, id: string, input: PartyInput & { opening?: { amount: number; date: string } }) => { code: string } | { error: string };
  issueParchi: (input: ParchiInput) => { reference: string } | { error: string };
  settleParchiPayment: (input: SettlementInput) => { reference: string; remaining: number } | { error: string };
  reverseParchiPayment: (input: { parchiId: string; settlementId: string; reason: string }) => { reference: string } | { error: string };
  cancelParchiSlip: (input: { parchiId: string; reason: string }) => { ok: true } | { error: string };
  receiveDamage: (input: DamageClaimInput) => { reference: string } | { error: string };
  inspectDamage: (input: InspectionInput) => { ok: true } | { error: string };
  settleDamage: (input: DamageSettlementInput) => { reference: string } | { error: string };
  returnDamage: (input: { claimId: string; date: string; reference?: string }) => { ok: true } | { error: string };
  cancelDamage: (input: { claimId: string; reason: string }) => { ok: true } | { error: string };
  claimHeldReturns: () => { opened: number } | { error: string };
  postOpeningBalance: (input: OpeningInput) => { reference: string } | { error: string };
  /** Fills an empty ledger with dummy data, and takes it out again. */
  loadDemoData: () => string | undefined;
  deleteDemoData: () => string | undefined;
  clearLedger: () => string | undefined;
  restoreClearedLedger: () => string | undefined;
  hasClearedLedgerBackup: boolean;
  /** 'saved' once every change is in Supabase; always 'saved' in local demo mode. */
  syncStatus: SyncStatus;
  /** Whether other users' saves arrive here the moment they happen (shared ledger only). */
  liveStatus: LiveStatus;
  /** True when the ledger is shared through Supabase rather than kept in this browser. */
  sharedLedger: boolean;
  /** Owner only: copies the ledger kept in this browser (before sign-in existed) into Supabase. */
  importBrowserLedger: () => string | undefined;
  browserLedgerAvailable: boolean;
  saveFactoryDetails: (details: NonNullable<ErpSeedData['factoryDetails']>) => void;

  // Actions
  createItem: (input: NewItemInput, opening?: { quantity: number; rate: number; date: string }) => CatalogItem | { error: string };
  /** Owner or production supervisor: saves a checked AI draft as items, a category if needed, and draft recipes. */
  saveItemPlan: (plan: ItemPlan) => { product: CatalogItem; recipeId?: string } | { error: string };
  saveProductCategory: (input: ProductCategoryInput, categoryId?: string) => ProductCategory | { error: string };
  /** Owner or accounts officer: adds a price list, or saves `listId` again. */
  savePriceList: (input: PriceListInput, listId?: string) => PriceList | { error: string };
  deletePriceList: (listId: string) => string | undefined;
  /** Saves a duplicate dispatch note with lower unit prices; the invoice itself does not change. */
  saveDuplicateDispatchNote: (input: DuplicateDispatchInput) => DuplicateDispatchNote | { error: string };
  deleteDuplicateDispatchNote: (noteId: string) => string | undefined;
  saveWorkListEntry: (list: 'departments' | 'workOperations', input: WorkListInput, entryId?: string) => { error: string } | undefined;
  createBom: (outputId: string, level: BomRevision['level']) => BomRevision | { error: string };
  saveBomLine: (bomId: string, line: BomLine) => string | undefined;
  removeBomComponent: (bomId: string, lineId: string) => void;
  saveBomDetails: (bomId: string, effectiveDate: string, notes: string) => string | undefined;
  copyBomRevision: (bomId: string) => BomRevision | { error: string };
  activateBomRevision: (bomId: string) => string | undefined;
  savePurchase: (action: PurchaseAction) => { reference: string; id: string } | { error: string };
  logStockAdjustment: (input: StockAdjustment) => { reference: string } | { error: string };
  createAndSaveProductionRun: (input: ProductionInput) => { batchNumber: string } | { error: string };
  transitionProductionStatus: (runId: string, nextStatus: ProductionStatus, reason?: string) => string | undefined;
  saveEmployee: (input: NewEmployee, employeeId?: string) => { code: string } | { error: string };
  saveCrew: (input: CrewInput) => { crewId: string } | { error: string };
  /** Records the accepted units each person made in a batch, for piecework pay. */
  saveWorkerOutput: (runId: string, rows: { employeeId: string; goodQty: number }[]) => { error: string } | undefined;
  removeCrew: (crewId: string) => { error: string } | undefined;
  saveAttendance: (input: AttendanceInput) => { error: string } | undefined;
  saveWorkShift: (input: ShiftInput, editId?: string) => { error: string } | undefined;
  updatePayAgreement: (
    employeeId: string,
    earningMethod: EarningMethod,
    paymentSchedule: PaymentSchedule,
    baseRate: number
  ) => { error: string } | undefined;
  savePieceRate: (input: PieceRateInput, editId?: string) => { error: string } | undefined;
  saveThekaAction: (action: ThekaAction) => { error: string } | undefined;
  saveEntryEdit: (edit: EntryEdit | EntryEdit[]) => { error: string } | undefined;
  saveSale: (action: SaleAction) => { reference: string } | { error: string };
  advanceDispatchStatus: (dispatchId: string, vehicleNumber: string, biltyNumber: string) => void;
  recordCustomerRefund: (input: Parameters<typeof postCustomerRefund>[1]) => { reference: string } | { error: string };
  recordCustomerReceipt: (input: CustomerPaymentInput) =>
    { reference: string } | { error: string };
  correctBatchRate: (runId: string, rate: number, reason: string) => { reference: string } | { error: string };
  reverseDocument: (input: ReversalInput) => { reference: string } | { error: string };
  recordSupplierPayment: (input: Parameters<typeof postSupplierPayment>[1]) => { reference: string } | { error: string };
  closeAccountingThrough: (date: string, reason: string) => string | undefined;
  saveFinanceEntry: (input: AccountSetup | CashbookInput) => { error: string } | undefined;
  markPnlReviewed: () => void;
}

const ErpContext = createContext<ErpContextValue | null>(null);

const STORAGE_KEY = 'gms_fans_erp_state_v1';
const WALKTHROUGH_KEY = 'gms_fans_erp_walkthrough';
/** With Supabase, an archived (cleared) ledger is kept on the owner's browser only. */
const BACKUP_KEY = 'gms_fans_erp_backup_v1';
type LedgerSnapshot = { data: ErpSeedData; backup?: ErpSeedData; walkthrough?: WalkthroughStatus };


export function ErpProvider({ children }: { children: React.ReactNode }) {
  const [data, renderData] = useState<ErpSeedData>(() => createInitialSeedData());
  const currentData = React.useRef(data);
  const storedSnapshot = React.useRef<string | null>(null);
  const hydratedRef = React.useRef(false);
  const holdsWriterLock = React.useRef(false);
  const [hasClearedLedgerBackup, setHasClearedLedgerBackup] = useState(false);
  const auth = useAuth();
  const live = useRef<LiveLedger | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(auth.enabled ? 'loading' : 'saved');
  const [liveStatus, setLiveStatus] = useState<LiveStatus>('connecting');
  const [ledgerReady, setLedgerReady] = useState(!auth.enabled);
  const setData = useCallback((update: React.SetStateAction<ErpSeedData>, archive?: 'save' | 'restore') => {
    if (live.current) {
      if (!live.current.ready) throw new Error('The ledger is still loading. Try again once it opens.');
      const next = typeof update === 'function' ? update(currentData.current) : update;
      if (next === currentData.current) return;
      if (archive) {
        const backup = archive === 'save' ? currentData.current : undefined;
        const serialized = JSON.stringify({ backup });
        if (backup) window.localStorage.setItem(BACKUP_KEY, serialized); else window.localStorage.removeItem(BACKUP_KEY);
        storedSnapshot.current = serialized;
        setHasClearedLedgerBackup(Boolean(backup));
      }
      live.current.commit(next);
      currentData.current = next;
      renderData(next);
      return;
    }
    if (!hydratedRef.current) throw new Error('The ledger is still loading. Try again once it opens.');
    if (!holdsWriterLock.current) throw new Error('This tab is read-only. Close the other GMS tab to post here, or use a browser with Web Locks support.');
    const latest = window.localStorage.getItem(STORAGE_KEY);
    if (latest !== storedSnapshot.current) {
      if (latest) {
        const refreshed = JSON.parse(latest).data as ErpSeedData;
        currentData.current = refreshed;
        storedSnapshot.current = latest;
        renderData(refreshed);
      }
      throw new Error('The ledger changed in another tab. Review the updated record and retry.');
    }
    const next = typeof update === 'function' ? update(currentData.current) : update;
    if (next === currentData.current) return;
    const previousBackup = latest ? (JSON.parse(latest) as LedgerSnapshot).backup : undefined;
    const backup = archive === 'save' ? currentData.current : archive === 'restore' ? undefined : previousBackup;
    const serialized = JSON.stringify({ data: next, backup });
    // Persist the document, journal, stock and parties together before reporting success.
    window.localStorage.setItem(STORAGE_KEY, serialized);
    storedSnapshot.current = serialized;
    setHasClearedLedgerBackup(Boolean(backup));
    currentData.current = next;
    renderData(next);
  }, []);
  const [route, setRoute] = useState<RouteState>({ section: 'dashboard', subpage: 'overview' });
  const routeSynced = useRef(false);

  // Keep the open page in the address so a reload (or the back button) returns to it.
  useEffect(() => {
    const fromHash = () => routeFromHash(window.location.hash);
    const saved = fromHash();
    if (saved) queueMicrotask(() => setRoute(saved));
    function back() { setRoute(fromHash() ?? { section: 'dashboard', subpage: 'overview' }); }
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  useEffect(() => {
    if (!routeSynced.current) { routeSynced.current = true; return; }
    const hash = routeToHash(route);
    if (hash === window.location.hash) return;
    const url = window.location.pathname + window.location.search + hash;
    window.history.pushState(null, '', url);
  }, [route]);
  const [demoRole, setDemoRole] = useState<UserRole>('owner_admin');
  // A signed-in staff member always works as the role the owner gave them; the switcher is demo-only.
  const role = auth.profile?.role ?? demoRole;
  const setRole = useCallback((next: UserRole) => { if (!auth.enabled) setDemoRole(next); }, [auth.enabled]);
  const [dashboardRange, setDashboardRange] = useState<DashboardRange>(() => monthRange(factoryDate().slice(0, 7)));
  const [darkMode, setDarkMode] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [walkthrough, setWalkthrough] = useState<WalkthroughStatus>({
    itemCreated: false,
    bomLinked: false,
    wireReceived: false,
    windingPosted: false,
    assemblyPosted: false,
    thekaReviewed: false,
    dealerInvoiced: false,
    pnlReviewed: false,
  });

  // Signed in through Supabase: the ledger lives in the database and is shared by the whole team.
  useEffect(() => {
    if (!auth.enabled) return;
    const ledger = new LiveLedger({
      render: next => {
        currentData.current = next;
        hydratedRef.current = true;
        holdsWriterLock.current = true;
        renderData(next);
        setLedgerReady(true);
      },
      status: setSyncStatus,
      warn: (title, detail) => setToast({ id: `sync-${Date.now()}`, title, detail, tone: 'warning' }),
      live: setLiveStatus,
      remote: change => setToast({ id: `remote-${Date.now()}`, ...remoteChangeNotice(change), tone: 'info' }),
    });
    live.current = ledger;
    try {
      storedSnapshot.current = window.localStorage.getItem(BACKUP_KEY);
      queueMicrotask(() => setHasClearedLedgerBackup(Boolean(storedSnapshot.current)));
      const savedWalkthrough = window.localStorage.getItem(WALKTHROUGH_KEY);
      if (savedWalkthrough) queueMicrotask(() => setWalkthrough(JSON.parse(savedWalkthrough)));
    } catch { /* Optional browser-only extras. */ }
    void ledger.start();
    function warnUnsaved(event: BeforeUnloadEvent) {
      if (ledger.pending) event.preventDefault();
    }
    window.addEventListener('beforeunload', warnUnsaved);
    return () => {
      ledger.stop();
      live.current = null;
      window.removeEventListener('beforeunload', warnUnsaved);
    };
  }, [auth.enabled]);

  useEffect(() => {
    if (auth.enabled) return;
    function readSnapshot(saved: string | null) {
      if (!saved) return;
      const parsed = JSON.parse(saved) as LedgerSnapshot;
      if (!Array.isArray(parsed.data?.items)) throw new Error('The saved ledger could not be opened.');
      storedSnapshot.current = saved;
      setHasClearedLedgerBackup(Boolean(parsed.backup));
      currentData.current = parsed.data;
      renderData(parsed.data);
      if (parsed.walkthrough && !window.localStorage.getItem(WALKTHROUGH_KEY)) setWalkthrough(parsed.walkthrough);
    }
    function refresh(event: StorageEvent) {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try { readSnapshot(event.newValue); } catch { /* Preserve the last usable snapshot. */ }
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        readSnapshot(window.localStorage.getItem(STORAGE_KEY));
        hydratedRef.current = true;
        const savedWalkthrough = window.localStorage.getItem(WALKTHROUGH_KEY);
        if (savedWalkthrough) setWalkthrough(JSON.parse(savedWalkthrough));
      } catch {
        setToast({ id: 'ledger-read', title: 'Saved ledger could not be opened', detail: 'The saved data was preserved.', tone: 'warning' });
      }
    });
    const abort = new AbortController();
    let releaseWriter: (() => void) | undefined;
    if (navigator.locks) {
      void navigator.locks.request(STORAGE_KEY, { signal: abort.signal }, async () => {
        try {
          readSnapshot(window.localStorage.getItem(STORAGE_KEY));
        } catch { return; }
        if (!active) return;
        holdsWriterLock.current = true;
        await new Promise<void>(resolve => { releaseWriter = resolve; });
      }).catch(error => {
        if (active && error?.name !== 'AbortError') setToast({ id: 'ledger-lock', title: 'The posting lock is unavailable', tone: 'warning' });
      });
    }
    window.addEventListener('storage', refresh);
    return () => {
      active = false;
      holdsWriterLock.current = false;
      releaseWriter?.();
      abort.abort();
      window.removeEventListener('storage', refresh);
    };
  }, [auth.enabled]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try { window.localStorage.setItem(WALKTHROUGH_KEY, JSON.stringify(walkthrough)); } catch { /* Walkthrough progress is optional. */ }
  }, [walkthrough]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const showToast = useCallback((title: string, detail?: string, tone: ToastNotice['tone'] = 'success') => {
    const id = `t-${Date.now()}`;
    setToast({ id, title, detail, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = useCallback(
    (section: NavSectionId, subpage: SubPageId, opts?: { selectedId?: string; filter?: string }) => {
      section = sectionForPage(section, subpage);
      setRoute({ section, subpage, selectedId: opts?.selectedId, filter: opts?.filter });
      if (subpage === 'profit_loss' || subpage === 'cogs') {
        setWalkthrough((w) => (w.dealerInvoiced ? { ...w, pnlReviewed: true } : w));
      }
    },
    []
  );

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const resetDemoData = useCallback(() => {
    if (live.current) {
      setToast({ id: `reset-${Date.now()}`, title: 'Sample data is off on the shared ledger', detail: 'Clear the ledger instead to start again.', tone: 'warning' });
      return;
    }
    setData(createInitialSeedData());
    setWalkthrough({
      itemCreated: false,
      bomLinked: false,
      wireReceived: false,
      windingPosted: false,
      assemblyPosted: false,
      thekaReviewed: false,
      dealerInvoiced: false,
      pnlReviewed: false,
    });
    showToast('Demo data reset', 'The original sample data has been restored on this browser.', 'info');
  }, [showToast, setData]);

  const createParty: ErpContextValue['createParty'] = (kind, input) => {
    if (role !== 'owner_admin' && role !== 'accounts_officer') return { error: 'An accounts user must add customers and suppliers.' };
    try {
      const previous = currentData.current;
      const supplier = kind === 'supplier';
      const clean = cleanPartyInput(kind, input);
      const parties = supplier ? previous.suppliers : previous.dealers;
      const duplicate = duplicatePartyError(parties, kind, { name: clean.name, ntn: clean.extra.ntn, cnic: clean.extra.cnic });
      if (duplicate) throw new Error(duplicate);
      const code = nextPartyCode(kind, parties.map(party => party.code));
      const id = crypto.randomUUID();
      const common = { id, code, name: clean.name, city: clean.city, phone: clean.phone, status: clean.status, ...clean.extra };
      let next: ErpSeedData = supplier
        ? { ...previous, suppliers: [...previous.suppliers, { ...common, specialty: clean.extra.specialty ?? '', paymentTermsDays: clean.terms, payableBalance: 0 }] }
        : { ...previous, dealers: [...previous.dealers, { ...common, territory: clean.extra.territory ?? '', creditLimit: clean.limit,
          paymentTermsDays: clean.terms, customerType: input.customerType ?? 'dealer', outstandingBalance: 0, overdueAmount: 0 }] };
      if (input.opening && input.opening.amount) {
        next = postPartyOpening(next, { side: supplier ? 'ap' : 'ar', partyId: id, date: input.opening.date, amount: input.opening.amount },
          crypto.randomUUID(), role, factoryDate()).data;
      }
      setData(next);
      showToast((supplier ? 'Supplier ' : 'Customer ') + code + ' added', clean.name);
      return { code };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The ' + kind + ' could not be saved.' };
    }
  };

  const updateParty: ErpContextValue['updateParty'] = (kind, id, input) => {
    if (role !== 'owner_admin' && role !== 'accounts_officer') return { error: 'An accounts user must edit customers and suppliers.' };
    try {
      const previous = currentData.current;
      const supplier = kind === 'supplier';
      const parties: (Dealer | Supplier)[] = supplier ? previous.suppliers : previous.dealers;
      const existing = parties.find(party => party.id === id);
      if (!existing) throw new Error('This ' + kind + ' no longer exists.');
      const clean = cleanPartyInput(kind, input);
      const duplicate = duplicatePartyError(parties, kind, { name: clean.name, ntn: clean.extra.ntn, cnic: clean.extra.cnic }, id);
      if (duplicate) throw new Error(duplicate);
      // Cleared optional fields are removed; code, balances and history stay as posted.
      const base = Object.fromEntries(Object.entries(existing).filter(([key]) => !(TEXT_KEYS as readonly string[]).includes(key)));
      const common = { ...base, name: clean.name, city: clean.city, phone: clean.phone, status: clean.status, ...clean.extra, paymentTermsDays: clean.terms };
      let next: ErpSeedData = supplier
        ? { ...previous, suppliers: previous.suppliers.map(row => row.id === id ? { ...row, ...common, specialty: clean.extra.specialty ?? '' } as Supplier : row) }
        : { ...previous, dealers: previous.dealers.map(row => row.id === id ? { ...row, ...common, territory: clean.extra.territory ?? '',
          creditLimit: clean.limit, customerType: input.customerType ?? (row as Dealer).customerType ?? 'dealer' } as Dealer : row) };
      if (input.opening) {
        next = changePartyOpening(next, { side: supplier ? 'ap' : 'ar', partyId: id, date: input.opening.date, amount: input.opening.amount },
          crypto.randomUUID(), role, factoryDate());
      }
      setData(next);
      showToast((supplier ? 'Supplier ' : 'Customer ') + existing.code + ' updated', clean.name);
      return { code: existing.code };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The ' + kind + ' could not be saved.' };
    }
  };

  const fail = (error: unknown, fallback: string) => ({ error: error instanceof Error ? error.message : fallback });

  const issueParchi: ErpContextValue['issueParchi'] = (input) => {
    try {
      const result = createParchi(currentData.current, input, crypto.randomUUID(), role, factoryDate());
      setData(result.data);
      showToast(input.direction === 'issued' ? 'Parchi issued' : 'Parchi received', result.reference);
      return { reference: result.reference };
    } catch (error) { return fail(error, 'The parchi could not be saved.'); }
  };

  const settleParchiPayment: ErpContextValue['settleParchiPayment'] = (input) => {
    try {
      const result = settleParchi(currentData.current, input, crypto.randomUUID(), role, factoryDate());
      setData(result.data);
      showToast('Settlement ' + result.reference + ' recorded', result.remaining > 0 ? formatPKR(result.remaining) + ' still outstanding' : 'Parchi cleared');
      return { reference: result.reference, remaining: result.remaining };
    } catch (error) { return fail(error, 'The settlement could not be recorded.'); }
  };

  const reverseParchiPayment: ErpContextValue['reverseParchiPayment'] = (input) => {
    try {
      const result = reverseParchiSettlement(currentData.current, input, crypto.randomUUID(), role, factoryDate());
      setData(result.data);
      showToast('Settlement reversed', result.reference);
      return { reference: result.reference };
    } catch (error) { return fail(error, 'The settlement could not be reversed.'); }
  };

  const cancelParchiSlip: ErpContextValue['cancelParchiSlip'] = (input) => {
    try {
      setData(cancelParchi(currentData.current, input, role, factoryDate()));
      showToast('Parchi cancelled', input.reason);
      return { ok: true };
    } catch (error) { return fail(error, 'The parchi could not be cancelled.'); }
  };

  const claimNumber = (claimId: string) => currentData.current.damageClaims?.find(row => row.id === claimId)?.number ?? '';

  const receiveDamage: ErpContextValue['receiveDamage'] = (input) => {
    try {
      const result = receiveDamageClaim(currentData.current, input, crypto.randomUUID(), role, factoryDate());
      setData(result.data);
      showToast('Damage claim ' + result.reference + ' received', 'Next: inspect it and decide whose fault it is');
      return { reference: result.reference };
    } catch (error) { return fail(error, 'The damage claim could not be saved.'); }
  };

  const inspectDamage: ErpContextValue['inspectDamage'] = (input) => {
    try {
      setData(inspectDamageClaim(currentData.current, input, role, factoryDate()));
      showToast('Inspection saved', claimNumber(input.claimId) + ' · ' + (input.fault === 'company' ? 'company fault' : 'customer fault'));
      return { ok: true };
    } catch (error) { return fail(error, 'The inspection could not be saved.'); }
  };

  const settleDamage: ErpContextValue['settleDamage'] = (input) => {
    try {
      const result = settleDamageClaim(currentData.current, input, crypto.randomUUID(), role, factoryDate());
      setData(result.data);
      const claim = result.data.damageClaims?.find(row => row.id === input.claimId);
      const charge = claim?.resolution?.charge ?? 0;
      showToast(charge ? 'Damage invoice ' + result.reference + ' created' : claimNumber(input.claimId) + ' settled',
        charge ? formatPKR(charge) + ' billed to the customer' : 'Stock and costs posted to the company');
      return { reference: result.reference };
    } catch (error) { return fail(error, 'The repair could not be posted.'); }
  };

  const returnDamage: ErpContextValue['returnDamage'] = (input) => {
    try {
      setData(returnDamageClaim(currentData.current, input, role, factoryDate()));
      showToast(claimNumber(input.claimId) + ' sent back to the customer');
      return { ok: true };
    } catch (error) { return fail(error, 'The goods could not be marked as sent back.'); }
  };

  const cancelDamage: ErpContextValue['cancelDamage'] = (input) => {
    try {
      setData(cancelDamageClaim(currentData.current, input, role, factoryDate()));
      showToast('Damage claim cancelled', input.reason);
      return { ok: true };
    } catch (error) { return fail(error, 'The claim could not be cancelled.'); }
  };

  const claimHeldReturnsAction: ErpContextValue['claimHeldReturns'] = () => {
    try {
      const result = claimHeldReturns(currentData.current, role);
      if (!result.opened.length) return { opened: 0 };
      setData(result.data);
      showToast(result.opened.length + ' damage claim' + (result.opened.length === 1 ? '' : 's') + ' opened', result.opened.join(', '));
      return { opened: result.opened.length };
    } catch (error) { return fail(error, 'The held returns could not be brought in.'); }
  };

  const postOpeningBalance: ErpContextValue['postOpeningBalance'] = (input) => {
    try {
      const result = postPartyOpening(currentData.current, input, crypto.randomUUID(), role, factoryDate());
      setData(result.data);
      showToast('Opening balance posted', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The opening balance could not be posted.' };
    }
  };

  function loadDemoData() {
    if (role !== 'owner_admin') return 'Only the owner can load dummy data.';
    try {
      setData(addDemoData(currentData.current, factoryDate()));
      showToast('Dummy data generated', 'Delete it from Factory setup before entering real records.');
    } catch (error) {
      return error instanceof Error ? error.message : 'The dummy data could not be generated.';
    }
  }

  function deleteDemoData() {
    if (role !== 'owner_admin') return 'Only the owner can delete dummy data.';
    try {
      setData(removeDemoData(currentData.current));
      showToast('Dummy data deleted', 'Your own customers, suppliers, items and settings were kept.');
    } catch (error) {
      return error instanceof Error ? error.message : 'The dummy data could not be deleted.';
    }
  }

  function clearLedger() {
    if (role !== 'owner_admin') return 'Only the owner can clear the ledger.';
    try {
      const saved = storedSnapshot.current;
      if (saved && (JSON.parse(saved) as LedgerSnapshot).backup) return 'A previous ledger is already archived on this browser.';
      setData(createBlankLedger(), 'save');
      setWalkthrough({ itemCreated: false, bomLinked: false, wireReceived: false, windingPosted: false,
        assemblyPosted: false, thekaReviewed: false, dealerInvoiced: false, pnlReviewed: false });
      showToast('Active ledger cleared', 'The previous ledger can be restored in Factory Setup.');
    } catch (error) {
      return error instanceof Error ? error.message : 'The ledger could not be cleared.';
    }
  }

  const [browserLedgerAvailable, setBrowserLedgerAvailable] = useState(() => {
    if (typeof window === 'undefined') return false;
    try { return Boolean(window.localStorage.getItem(STORAGE_KEY)); } catch { return false; }
  });

  function importBrowserLedger() {
    if (!live.current) return 'Sign in first: the browser ledger is already the active one.';
    if (role !== 'owner_admin') return 'Only the owner can import records.';
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const ledger = saved ? (JSON.parse(saved) as LedgerSnapshot).data : undefined;
      if (!ledger || !Array.isArray(ledger.items)) return 'This browser has no saved ledger to import.';
      setData(ledger);
      setBrowserLedgerAvailable(false);
      showToast('Browser records imported', 'Everyone on the team now sees them.');
    } catch (error) {
      return error instanceof Error ? error.message : 'The browser records could not be imported.';
    }
  }

  function restoreClearedLedger() {
    if (role !== 'owner_admin') return 'Only the owner can restore the ledger.';
    try {
      const saved = storedSnapshot.current;
      const backup = saved ? (JSON.parse(saved) as LedgerSnapshot).backup : undefined;
      if (!backup) return 'There is no archived ledger to restore.';
      if (JSON.stringify(currentData.current) !== JSON.stringify(createBlankLedger())) {
        return 'The active ledger has changed. Preserve those changes before restoring an older ledger.';
      }
      setData(backup, 'restore');
      showToast('Previous ledger restored');
    } catch (error) {
      return error instanceof Error ? error.message : 'The archived ledger could not be restored.';
    }
  }

  const viewData = useMemo(() => withCurrentAccountNames(data), [data]);
  const liveThekaLines = useMemo(
    () => weeklyThekaLines(data),
    [data]
  );

  const saveProductCategory: ErpContextValue['saveProductCategory'] = (input, categoryId) => {
    try {
      if (role !== 'owner_admin' && role !== 'production_supervisor') throw new Error('Only the owner or a production supervisor can manage product categories.');
      const id = categoryId ?? 'cat-' + crypto.randomUUID();
      const previous = currentData.current;
      const list = saveCategoryRecord(previous, input, id);
      setData({ ...previous, productCategories: list });
      const saved = list.find(category => category.id === id)!;
      showToast(categoryId ? 'Category updated' : 'Category added', saved.name + ' · codes ' + saved.prefix + '-');
      return saved;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not save this category.' };
    }
  };

  const savePriceList: ErpContextValue['savePriceList'] = (input, listId) => {
    try {
      const id = listId ?? 'pl-' + crypto.randomUUID();
      const previous = currentData.current;
      const lists = savePriceListRecord(previous, input, id, role, new Date().toISOString());
      setData({ ...previous, priceLists: lists });
      const saved = lists.find(list => list.id === id)!;
      showToast(listId ? 'Price list saved' : 'Price list added', saved.number + ' · ' + saved.name);
      return saved;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not save this price list.' };
    }
  };

  const deletePriceList: ErpContextValue['deletePriceList'] = (listId) => {
    try {
      const previous = currentData.current;
      const name = previous.priceLists?.find(list => list.id === listId)?.name;
      setData({ ...previous, priceLists: deletePriceListRecord(previous, listId, role) });
      showToast('Price list deleted', name, 'info');
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not delete this price list.';
    }
  };

  const saveDuplicateDispatchNote: ErpContextValue['saveDuplicateDispatchNote'] = (input) => {
    try {
      const previous = currentData.current;
      const id = 'ddn-' + crypto.randomUUID();
      const notes = addDuplicateDispatchNote(previous, input, id, role, new Date().toISOString());
      setData({ ...previous, duplicateDispatchNotes: notes });
      const saved = notes.find(note => note.id === id)!;
      showToast('Duplicate dispatch note saved', saved.number);
      return saved;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not save the duplicate dispatch note.' };
    }
  };

  const deleteDuplicateDispatchNoteAction: ErpContextValue['deleteDuplicateDispatchNote'] = (noteId) => {
    try {
      const previous = currentData.current;
      const number = previous.duplicateDispatchNotes?.find(note => note.id === noteId)?.number;
      setData({ ...previous, duplicateDispatchNotes: deleteDuplicateDispatchNote(previous, noteId, role) });
      showToast('Duplicate dispatch note deleted', number, 'info');
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not delete the duplicate dispatch note.';
    }
  };

  const saveWorkListEntry: ErpContextValue['saveWorkListEntry'] = (list, input, entryId) => {
    const noun = list === 'departments' ? 'department' : 'operation';
    try {
      if (!canAddEmployee(role)) throw new Error('Only the owner or an accounts officer can manage ' + noun + 's.');
      const id = entryId ?? (list === 'departments' ? 'dept-' : 'op-') + crypto.randomUUID();
      const previous = currentData.current;
      const next = list === 'departments' ? saveDepartmentRecord(previous, input, id) : saveOperationRecord(previous, input, id);
      setData({ ...previous, [list]: next });
      showToast(entryId ? 'Saved' : (list === 'departments' ? 'Department' : 'Operation') + ' added', next.find(entry => entry.id === id)!.name);
      return undefined;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not save this ' + noun + '.' };
    }
  };

  const createItem: ErpContextValue['createItem'] = (input, opening) => {
    try {
      const id = crypto.randomUUID();
      const previous = currentData.current;
      const item = buildCatalogItem(previous.items, input, id, productCategories(previous));
      let next: ErpSeedData = { ...previous, items: [item, ...previous.items] };
      if (opening && opening.quantity > 0) {
        if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts user must post opening stock.');
        next = applyStockAdjustment(next, { itemId: item.id, direction: 'in', quantity: opening.quantity, openingRate: opening.rate,
          opening: true, date: opening.date, reason: 'Opening stock carried in at item setup' }, factoryDate(), crypto.randomUUID()).next;
      }
      setData(next);
      if (input.profile.kind === 'wire') setWalkthrough(previous => ({ ...previous, itemCreated: true }));
      showToast('Item ' + item.sku + ' created', item.name + (opening && opening.quantity > 0 ? ' · opening stock posted' : ''));
      return next.items.find(entry => entry.id === item.id) ?? item;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not create this item.' };
    }
  };

  const saveItemPlan: ErpContextValue['saveItemPlan'] = (plan) => {
    try {
      if (!getRolePermissions(role).canApproveProduction) throw new Error('Only the owner or a production supervisor can add products with AI.');
      const result = applyItemPlan(currentData.current, plan, factoryDate(), () => crypto.randomUUID());
      setData(result.data);
      showToast(result.created.length + (result.created.length === 1 ? ' item' : ' items') + ' added',
        result.product.name + ' · ' + result.recipes.length + (result.recipes.length === 1 ? ' draft recipe' : ' draft recipes'));
      return { product: result.product, recipeId: result.recipes.at(-1)?.id };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not save these items.' };
    }
  };

  const createBomDraft = (outputId: string, level: BomRevision['level'], source?: BomRevision): BomRevision | { error: string } => {
    const output = data.items.find(item => item.id === outputId);
    if (!getRolePermissions(role).canApproveProduction) return { error: 'A production approver must manage recipes.' };
    if (!output || !canBuildItem(output, level)) return { error: 'Choose an active manufactured item.' };
    const revisions = data.boms.filter(bom => bom.parentItemId === outputId && bom.level === level);
    if (revisions.length && !source) return { error: 'Select an existing recipe and use New revision.' };
    if (revisions.some(bom => bom.status === 'draft')) return { error: 'Finish the existing draft revision first.' };
    const revisionNumber = Math.max(0, ...revisions.map(bom => Number(bom.revision.replace(/^R/i, '')) || 0)) + 1;
    const draft: BomRevision = {
      id: crypto.randomUUID(), code: source?.code ?? ('BOM-' + output.sku), parentItemId: outputId, level,
      revision: 'R' + revisionNumber, status: 'draft', effectiveDate: factoryDate(), notes: source?.notes ?? '',
      lines: source?.lines.map(line => ({ ...line, id: crypto.randomUUID() })) ?? [],
    };
    setData(previous => previous.boms.some(bom => bom.parentItemId === outputId && bom.level === level && bom.status === 'draft')
      ? previous : { ...previous, boms: [draft, ...previous.boms] });
    return draft;
  };

  const saveBomLine: ErpContextValue['saveBomLine'] = (bomId, line) => {
    const bom = data.boms.find(item => item.id === bomId);
    if (!getRolePermissions(role).canApproveProduction || bom?.status !== 'draft') return 'Only an approver can edit a draft recipe.';
    const issue = bomLineIssue(bom, line, data.items);
    if (issue) return issue;
    setData(previous => ({ ...previous, boms: previous.boms.map(current => {
      if (current.id !== bomId || current.status !== 'draft' || bomLineIssue(current, line, previous.items)) return current;
      const lines = current.lines.some(item => item.id === line.id)
        ? current.lines.map(item => item.id === line.id ? line : item) : [...current.lines, line];
      return { ...current, lines };
    }) }));
    setWalkthrough(previous => ({ ...previous, bomLinked: true }));
  };

  const removeBomComponent: ErpContextValue['removeBomComponent'] = (bomId, lineId) => {
    if (!getRolePermissions(role).canApproveProduction) return;
    setData(previous => ({ ...previous, boms: previous.boms.map(bom => bom.id === bomId && bom.status === 'draft'
      ? { ...bom, lines: bom.lines.filter(line => line.id !== lineId) } : bom) }));
  };

  const saveBomDetails: ErpContextValue['saveBomDetails'] = (bomId, effectiveDate, notes) => {
    const bom = data.boms.find(item => item.id === bomId);
    if (!getRolePermissions(role).canApproveProduction || bom?.status !== 'draft') return 'Only an approver can edit a draft recipe.';
    try { checkDate(effectiveDate); } catch { return 'Enter a valid effective date.'; }
    setData(previous => ({ ...previous, boms: previous.boms.map(item => item.id === bomId && item.status === 'draft'
      ? { ...item, effectiveDate, notes: notes.trim() } : item) }));
  };

  const activateBomRevision: ErpContextValue['activateBomRevision'] = (bomId) => {
    const bom = data.boms.find(item => item.id === bomId);
    if (!getRolePermissions(role).canApproveProduction || bom?.status !== 'draft') return 'Only an approver can activate a draft recipe.';
    const issue = bomReleaseIssue(bom, data.items, data.boms, undefined, productCategories(data));
    if (issue) return issue;
    const later = data.boms.find(item => item.parentItemId === bom.parentItemId && item.level === bom.level &&
      item.status !== 'draft' && item.effectiveDate >= bom.effectiveDate);
    if (later) return 'Choose an effective date after the last released revision.';
    if (bom.effectiveDate < factoryDate()) return 'Choose today or a future effective date.';
    setData(previous => ({ ...previous, boms: previous.boms.map(item => {
      if (item.id === bomId) return { ...item, status: 'active' };
      if (item.parentItemId === bom.parentItemId && item.level === bom.level && item.status === 'active') return { ...item, status: 'archived' };
      return item;
    }) }));
    setWalkthrough(previous => ({ ...previous, bomLinked: true }));
    showToast('Recipe approved', bom.code + ' ' + bom.revision + ' · ' + bom.effectiveDate);
  };

  const closeAccountingThrough = useCallback((date: string, reason: string) => {
    try {
      if (role !== 'owner_admin') throw new Error('Only the owner can close accounting.');
      checkDate(date);
      if (!reason.trim()) throw new Error('Enter the reason for the close.');
      if (date >= factoryDate() || (currentData.current.accountingClosedThrough && date <= currentData.current.accountingClosedThrough)) {
        throw new Error('Choose a past date after the last accounting close.');
      }
      const entry = { date, reason: reason.trim(), at: new Date().toISOString(), role };
      setData(previous => ({ ...previous, accountingClosedThrough: date, accountingCloses: [...(previous.accountingCloses ?? []), entry] }));
      showToast('Accounting closed', date);
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to close accounting.';
    }
  }, [role, setData, showToast]);

  const correctBatchRate = useCallback((runId: string, rate: number, reason: string) => {
    try {
      const result = adjustProductionRate(currentData.current, { runId, rate, reason, date: factoryDate(), role }, crypto.randomUUID());
      setData(result.data);
      showToast('Piece rate adjusted', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to adjust the production rate.' };
    }
  }, [role, setData, showToast]);

  const reverseDocument = useCallback((input: ReversalInput) => {
    try {
      if (input.date > factoryDate()) throw new Error('The reversal date cannot be in the future.');
      const result = reversePosting(currentData.current, input, crypto.randomUUID(), role);
      setData(result.data);
      showToast('Reversal posted', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to reverse the document.' };
    }
  }, [role, setData, showToast]);
  const recordSupplierPayment = useCallback((input: Parameters<typeof postSupplierPayment>[1]) => {
    try {
      if (input.date > factoryDate()) throw new Error('The payment date cannot be in the future.');
      const result = postSupplierPayment(currentData.current, input, crypto.randomUUID(), role);
      setData(result.data);
      showToast('Supplier payment posted', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to post the supplier payment.' };
    }
  }, [role, setData, showToast]);

  const savePurchase = useCallback((action: PurchaseAction) => {
    const id = crypto.randomUUID();
    try {
      if (action.kind !== 'order' && action.date > factoryDate()) throw new Error('The document date cannot be in the future.');
      const result = applyPurchaseAction(currentData.current, action, id);
      setData(result.data);
      if (action.kind === 'receive' || action.kind === 'direct_receipt') setWalkthrough((previous) => ({ ...previous, wireReceived: true }));
      const message = { order: 'Purchase order created', receive: 'Goods receipt posted', direct_receipt: 'Goods receipt posted', invoice: 'Supplier invoice recorded', direct_invoice: 'Supplier invoice recorded', return: 'Purchase return posted' };
      showToast(message[action.kind], result.reference);
      return { reference: result.reference, id };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The purchase document could not be saved.' };
    }
  }, [showToast, setData]);

  const logStockAdjustment = useCallback((input: StockAdjustment) => {
    if (role === 'dispatch_clerk') return { error: 'This role cannot post stock adjustments.' };
    if (input.opening && role !== 'owner_admin' && role !== 'accounts_officer') return { error: 'An accounts user must post opening inventory.' };
    const today = factoryDate();
    const id = crypto.randomUUID();
    try {
      const result = applyStockAdjustment(currentData.current, input, today, id);
      setData(result.next);
      showToast('Stock adjustment posted', result.reference + ' recorded in stock movements.');
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The stock adjustment could not be posted.' };
    }
  }, [role, showToast, setData]);

  const createAndSaveProductionRun = useCallback((input: ProductionInput) => {
    const { editId, targetStatus, scrap = [], ...entry } = input;
    const id = editId ?? crypto.randomUUID();
    const today = factoryDate();

    function build(previous: ErpSeedData) {
      const existing = editId ? previous.productionRuns.find(run => run.id === editId) : undefined;
      if (editId && (!existing || !canEditProduction(existing) || existing.stage !== entry.stage)) {
        throw new Error('This batch cannot be edited. Reverse a posted batch before replacing it.');
      }
      const date = existing?.date ?? today;
      const posting = targetStatus === 'posted';
      const run: ProductionRun = {
        ...entry, id, date, batchNumber: existing?.batchNumber ?? nextProductionNumber(previous.productionRuns, entry.stage, date),
        pieceRate: batchPieceRate(previous, entry.stage, entry.outputItemId, date, existing),
        status: targetStatus, materialCost: 0, directLaborCost: 0, scrapCredit: 0, unitOutputCost: 0,
        scrapLines: priceProductionScrap(previous.items, scrap, previous.stockMovements),
      };
      if (posting && !getRolePermissions(role).canApproveProduction) throw new Error('A production approver must post this batch.');
      if (posting && lockedThekaBatch(previous, run)) throw new Error('This crew’s payroll is approved for the batch week. Review payroll before posting.');
      const prepared = prepareProduction(previous, run, posting);
      const productionRuns = existing ? previous.productionRuns.map(batch => batch.id === id ? prepared : batch)
        : [prepared, ...previous.productionRuns];
      const updated = { ...previous, productionRuns };
      return { run: prepared, next: posting ? postProduction(updated, prepared) : updated };
    }

    try {
      const result = build(currentData.current);
      setData(result.next);
      if (result.run.status === 'posted') {
        setWalkthrough(previous => result.run.stage === 'winding' ? { ...previous, windingPosted: true } : { ...previous, assemblyPosted: true });
      }
      showToast(result.run.status === 'posted' ? 'Batch posted' : 'Batch saved', result.run.batchNumber);
      return { batchNumber: result.run.batchNumber };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to save this batch.' };
    }
  }, [role, showToast, setData]);

  const transitionProductionStatus = useCallback((runId: string, nextStatus: ProductionStatus, reason?: string) => {
    const run = data.productionRuns.find(candidate => candidate.id === runId);
    if (!run) return 'This batch is unavailable.';
    const allowed = (run.status === 'draft' && nextStatus === 'pending_approval') ||
      (run.status === 'pending_approval' && nextStatus === 'posted') || (run.status === 'posted' && nextStatus === 'reversed');
    if (!allowed) return 'This batch has already changed status.';
    if (nextStatus === 'reversed' && !reason?.trim()) return 'Enter a reason for the batch reversal.';
    if (nextStatus !== 'pending_approval' && !getRolePermissions(role).canApproveProduction) {
      showToast('Batch status unchanged', 'A production approver is required.', 'warning');
      return 'A production approver is required.';
    }

    function build(previous: ErpSeedData) {
      const current = previous.productionRuns.find(candidate => candidate.id === runId);
      if (!current || current.status !== run?.status) return previous;
      if ((nextStatus === 'posted' || nextStatus === 'reversed') && lockedThekaBatch(previous, current)) {
        throw new Error('This batch week is locked by approved piecework payroll.');
      }
      const priced = nextStatus === 'posted' ? prepareProduction(previous, {
        ...current, status: 'posted', pieceRate: batchPieceRate(previous, current.stage, current.outputItemId, current.date, current),
      }, true) : nextStatus === 'pending_approval' ? withWorkerOutput(previous, current, true) : current;
      const ledger = nextStatus === 'posted' ? postProduction(previous, priced) :
        nextStatus === 'reversed' ? reverseProduction(previous, current, factoryDate(), reason) : previous;
      return { ...ledger, productionRuns: ledger.productionRuns.map(batch => batch.id === runId ? { ...priced, status: nextStatus } : batch) };
    }

    try {
      const result = build(currentData.current);
      setData(result);
      if (nextStatus === 'posted') {
        setWalkthrough(previous => run.stage === 'winding' ? { ...previous, windingPosted: true } : { ...previous, assemblyPosted: true });
      }
      showToast('Batch ' + nextStatus.replaceAll('_', ' '), run.batchNumber);
    } catch (error) {
      showToast('Batch status unchanged', error instanceof Error ? error.message : 'Unable to update batch status.', 'warning');
      return error instanceof Error ? error.message : 'Unable to update batch status.';
    }
  }, [data, role, showToast, setData]);

  const saveEmployee = useCallback((input: NewEmployee, employeeId?: string) => {
    if (!canAddEmployee(role)) return { error: 'Your role cannot manage employee profiles.' };
    const id = employeeId ?? crypto.randomUUID();
    const correctionId = crypto.randomUUID();
    const correctedAt = new Date().toISOString();
    function apply(previous: ErpSeedData) {
      const existing = employeeId ? previous.employees.find(employee => employee.id === employeeId) : undefined;
      if (employeeId && !existing) throw new Error('This employee could not be found.');
      if (existing && input.startDate && input.startDate !== existing.startDate) {
        const attendance = previous.attendance.find(record => record.employeeId === employeeId);
        if (attendance && Object.keys(attendance.days).some(date => date < input.startDate)) {
          throw new Error('The start date must be on or before the employee’s first recorded attendance.');
        }
      }
      const employee = buildEmployee(previous.employees, input, id, existing, previous.workShifts, departmentList(previous));
      const employees = existing ? previous.employees.map(record => record.id === id ? employee : record)
        : [...previous.employees, employee];
      if (!existing) return { employee, next: { ...previous, employees } };
      const visibleFields = ['name', 'designation', 'department', 'shift', 'status',
        'startDate', 'earningMethod', 'paymentSchedule', 'baseRate', 'crewName'] as const;
      const changed = visibleFields.filter(field => employee[field] !== existing[field]);
      const sensitiveChanged = employee.phone !== existing.phone || employee.cnic !== existing.cnic ||
        employee.bankName !== existing.bankName || employee.bankAccount !== existing.bankAccount;
      if (!changed.length && !sensitiveChanged) return { employee, next: previous };
      const before = Object.fromEntries(changed.map(field => [field, existing[field] ?? '']));
      const after = Object.fromEntries(changed.map(field => [field, employee[field] ?? '']));
      if (sensitiveChanged) after.contactOrIdentityDetails = 'Updated';
      return { employee, next: {
        ...previous, employees,
        entryCorrections: [{
          id: correctionId, at: correctedAt, role, collection: 'employees' as const, recordId: id,
          reason: 'Employee profile updated', before, after,
        }, ...(previous.entryCorrections ?? [])],
      } };
    }
    try {
      const result = apply(currentData.current);
      setData(result.next);
      showToast(employeeId ? 'Employee updated' : 'Employee added', result.employee.name);
      return { code: result.employee.code };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The employee could not be saved.' };
    }
  }, [role, showToast, setData]);

  const saveCrew = useCallback((input: CrewInput) => {
    if (!canAddEmployee(role)) return { error: 'Your role cannot manage crews.' };
    try {
      const current = currentData.current;
      const result = applyCrew(current, input, crypto.randomUUID().slice(0, 8));
      setData({ ...current, employees: result.employees });
      showToast(input.crewId ? 'Crew updated' : 'Crew created', result.name);
      return { crewId: result.crewId };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The crew could not be saved.' };
    }
  }, [role, showToast, setData]);

  const saveWorkerOutput = useCallback((runId: string, rows: { employeeId: string; goodQty: number }[]) => {
    if (!getRolePermissions(role).canApproveProduction && role !== 'accounts_officer') return { error: 'Your role cannot change who made a batch.' };
    try {
      const current = currentData.current;
      const next = assignWorkerOutput(current, runId, rows, { id: crypto.randomUUID(), at: new Date().toISOString(), role });
      setData(next);
      showToast('Units saved', next.productionRuns.find(run => run.id === runId)?.batchNumber);
      return undefined;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The units could not be saved.' };
    }
  }, [role, showToast, setData]);

  const removeCrewAction = useCallback((crewId: string) => {
    if (!canAddEmployee(role)) return { error: 'Your role cannot manage crews.' };
    try {
      const name = currentData.current.employees.find(employee => employee.crewId === crewId)?.crewName ?? 'Crew';
      const current = currentData.current;
      setData({ ...current, employees: removeCrew(current, crewId) });
      showToast('Crew removed', name);
      return undefined;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The crew could not be removed.' };
    }
  }, [role, showToast, setData]);

  const saveAttendance = useCallback((input: AttendanceInput) => {
    const today = factoryDate();
    try {
      const next = applyAttendance(data, input, today);
      setData(previous => {
        if (previous === data) return next;
        try { return applyAttendance(previous, input, today); } catch { return previous; }
      });
      showToast('Attendance saved', input.date);
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Attendance could not be saved.' };
    }
  }, [data, showToast, setData]);

  const saveWorkShift = useCallback((input: ShiftInput, editId?: string) => {
    if (!canAddEmployee(role)) return { error: 'Your role cannot manage shifts.' };
    const id = editId ?? crypto.randomUUID();
    try {
      const next = applyWorkShift(data, input, id, editId);
      setData(previous => {
        if (previous === data) return next;
        try { return applyWorkShift(previous, input, id, editId); } catch { return previous; }
      });
      showToast(editId ? 'Shift updated' : 'Shift added', input.name.trim());
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The shift could not be saved.' };
    }
  }, [data, role, showToast, setData]);

  const updatePayAgreement = useCallback((employeeId: string, earningMethod: EarningMethod, paymentSchedule: PaymentSchedule, baseRate: number) => {
    if (!canAddEmployee(role)) return { error: 'Your role cannot update pay agreements.' };
    if (!EARNING_METHODS.includes(earningMethod) || !PAYMENT_SCHEDULES.includes(paymentSchedule)) {
      return { error: 'Choose an earning method and payment schedule.' };
    }
    if (!(baseRate > 0) || !Number.isSafeInteger(Math.round(baseRate * 100)) ||
        Math.abs(baseRate * 100 - Math.round(baseRate * 100)) > 0.00001) {
      return { error: 'Enter a positive rate with up to two decimal places.' };
    }
    if (!data.employees.some(employee => employee.id === employeeId)) return { error: 'This employee could not be found.' };
    setData(previous => ({
      ...previous,
      employees: previous.employees.map(employee => employee.id === employeeId
        ? { ...employee, earningMethod, paymentSchedule, baseRate } : employee),
    }));
    showToast('Pay agreement updated');
  }, [data.employees, role, showToast, setData]);

  const savePieceRate = useCallback((input: PieceRateInput, editId?: string) => {
    if (!canAddEmployee(role)) return { error: 'Your role cannot manage piece rates.' };
    const id = editId ?? crypto.randomUUID();
    try {
      const next = applyPieceRate(data, input, id, editId);
      setData(previous => {
        if (previous === data) return next;
        try { return applyPieceRate(previous, input, id, editId); } catch { return previous; }
      });
      showToast(editId ? 'Piece rate updated' : 'Piece rate added', input.operation);
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The piece rate could not be saved.' };
    }
  }, [data, role, showToast, setData]);

  const saveThekaAction = useCallback((action: ThekaAction) => {
    const actor = { id: crypto.randomUUID(), at: new Date().toISOString(), today: factoryDate(), role };
    try {
      const result = applyThekaAction(data, action, actor);
      setData(previous => {
        if (previous === data) return result;
        try { return applyThekaAction(previous, action, actor); } catch { return previous; }
      });
      if (action.type === 'approve' || action.type === 'pay') setWalkthrough(previous => ({ ...previous, thekaReviewed: true }));
      const title = {
        adjust: 'Pay adjustment saved', approve: 'Piecework payroll approved',
        reopen: 'Payroll reopened', pay: 'Payout recorded in Finance', resolve: 'Exception reviewed',
      };
      showToast(title[action.type]);
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The payroll change could not be saved.' };
    }
  }, [data, role, showToast, setData]);

  const saveEntryEdit = useCallback((edit: EntryEdit | EntryEdit[]) => {
    const actor = { id: crypto.randomUUID(), at: new Date().toISOString(), role };
    const edits = Array.isArray(edit) ? edit : [edit];
    const apply = (source: ErpSeedData) => edits.reduce((current, entry, index) =>
      applyEntryEdit(current, entry, { ...actor, id: actor.id + '-' + index }), source);
    try {
      const current = currentData.current;
      const updated = apply(current);
      if (updated === current) return;
      setData(updated);
      showToast('Changes saved');
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to save changes.' };
    }
  }, [role, showToast, setData]);

  const saveSale = useCallback((action: SaleAction) => {
    const id = crypto.randomUUID();
    const actor = { at: new Date().toISOString(), role };
    try {
      const claimsBefore = currentData.current.damageClaims?.length ?? 0;
      if (action.kind !== 'order' && action.kind !== 'delete_invoice_draft' && !(action.kind === 'invoice' && action.draft) && action.date > factoryDate(new Date(actor.at))) {
        throw new Error('The document date cannot be in the future.');
      }
      const result = applySale(currentData.current, action, id, actor);
      setData(result.data);
      if (action.kind === 'invoice' && !action.draft) setWalkthrough(previous => ({ ...previous, dealerInvoiced: true }));
      showToast(action.kind === 'invoice' && action.draft ? 'Invoice draft saved' :
        { order: 'Sales order saved', invoice: 'Sales invoice posted', return: 'Sales return posted',
          correct_invoice_details: 'Invoice correction saved', void_invoice: 'Invoice reversed', delete_invoice_draft: 'Invoice draft deleted' }[action.kind],
        result.reference + (action.kind === 'return' && (result.data.damageClaims?.length ?? 0) > claimsBefore ? ' · damage claim opened for inspection' : ''));
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The sales document could not be saved.' };
    }
  }, [role, showToast, setData]);

  const advanceDispatchStatus = useCallback(
    (dispatchId: string, vehicleNumber: string, biltyNumber: string) => {
      const today = factoryDate();
      const dispatch = data.dispatches.find(entry => entry.id === dispatchId);
      if (!dispatch || dispatch.status === 'delivered' || currentData.current.salesInvoices.some(invoice => invoice.invoiceNumber === dispatch.invoiceNumber && invoice.voidedDate)) return;
      if (dispatch.status === 'ready_to_ship' && today < dispatch.date) {
        showToast('Dispatch could not be recorded', 'A shipment cannot leave before its invoice date.', 'warning');
        return;
      }
      // Vehicle and transport receipt are optional: keep what was typed, and any number recorded earlier.
      const typedVehicle = vehicleNumber.trim();
      const typedReceipt = biltyNumber.trim();
      setData((prev) => {
        const target = prev.dispatches.find((d) => d.id === dispatchId);
        if (!target || target.status === 'delivered') return prev;
        const nextStatus: 'dispatched' | 'delivered' =
          target.status === 'ready_to_ship' ? 'dispatched' : 'delivered';
        return {
          ...prev,
          dispatches: prev.dispatches.map((d) =>
            d.id === dispatchId ? { ...d, status: nextStatus, dispatchedDate: d.dispatchedDate ?? (d.status === 'ready_to_ship' ? today : d.date),
              vehicleNumber: typedVehicle || (d.vehicleNumber === 'Pending Loading' ? '' : d.vehicleNumber),
              biltyNumber: typedReceipt || (d.biltyNumber === 'Pending Gate Pass' ? '' : d.biltyNumber) } : d
          ),
          salesInvoices: prev.salesInvoices.map((inv) =>
            inv.invoiceNumber === target.invoiceNumber ? { ...inv, dispatchStatus: nextStatus } : inv
          ),
        };
      });
      showToast('Dispatch status updated', dispatch.status === 'ready_to_ship' ? 'Marked dispatched.' : 'Marked delivered.');
    },
    [data.dispatches, showToast, setData]
  );

  const recordCustomerRefund = useCallback((input: Parameters<typeof postCustomerRefund>[1]) => {
    try {
      const result = postCustomerRefund(currentData.current, input, crypto.randomUUID(), factoryDate(), role);
      setData(result.data);
      showToast('Customer refund posted', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to post the customer refund.' };
    }
  }, [role, setData, showToast]);
  const recordCustomerReceipt = useCallback((input: CustomerPaymentInput) => {
    const id = crypto.randomUUID();
    const today = factoryDate();
    const apply = (previous: ErpSeedData) => postCustomerPayment(previous, input, id, today);
    try {
      const result = apply(currentData.current);
      setData(result.next);
      showToast('Customer payment recorded', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The customer payment could not be recorded.' };
    }
  }, [showToast, setData]);

  const saveFinanceEntry = useCallback((input: AccountSetup | CashbookInput) => {
    if (!canManageFinance(role)) return { error: 'Your role cannot change financial records.' };
    const id = crypto.randomUUID();
    const today = factoryDate();
    const apply = (previous: ErpSeedData) => 'amount' in input
      ? applyCashbookEntry(previous, input, id, today) : applyAccountSetup(previous, input, id);
    try {
      setData(apply(currentData.current));
      showToast('amount' in input ? 'Entry posted' : input.kind === 'category' ? 'Category saved' : 'Account saved');
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The finance entry could not be saved.' };
    }
  }, [role, showToast, setData]);

  const markPnlReviewed = useCallback(() => {
    setWalkthrough((w) => ({ ...w, pnlReviewed: true }));
  }, []);

  if (!ledgerReady) {
    return <AppSkeleton offline={syncStatus === 'offline'} message={syncStatus === 'offline' ? 'Cannot reach the database. Retrying…' : undefined} />;
  }

  return (
    <ErpContext.Provider
      value={{
        data: viewData,
        liveThekaLines,
        saveCrew,
        saveWorkerOutput,
        removeCrew: removeCrewAction,
        route,
        navigate,
        role,
        setRole,
        dashboardRange,
        setDashboardRange,
        darkMode,
        toggleDarkMode,
        walkthrough,
        walkthroughOpen,
        setWalkthroughOpen,
        toast,
        dismissToast: () => setToast(null),
        resetDemoData,
        syncStatus,
        liveStatus,
        sharedLedger: auth.enabled,
        importBrowserLedger,
        browserLedgerAvailable,
        createParty,
        updateParty,
        issueParchi,
        settleParchiPayment,
        reverseParchiPayment,
        cancelParchiSlip,
        receiveDamage,
        inspectDamage,
        settleDamage,
        returnDamage,
        cancelDamage,
        claimHeldReturns: claimHeldReturnsAction,
        postOpeningBalance,
        loadDemoData,
        deleteDemoData,
        clearLedger,
        restoreClearedLedger,
        hasClearedLedgerBackup,
        saveFactoryDetails: (factoryDetails) => setData((previous) => ({ ...previous, factoryDetails })),
        createItem,
        saveItemPlan,
        saveProductCategory,
        savePriceList,
        deletePriceList,
        saveDuplicateDispatchNote,
        deleteDuplicateDispatchNote: deleteDuplicateDispatchNoteAction,
        saveWorkListEntry,
        createBom: createBomDraft,
        saveBomLine,
        saveBomDetails,
        removeBomComponent,
        copyBomRevision: (bomId) => {
          const source = data.boms.find(bom => bom.id === bomId);
          return source ? createBomDraft(source.parentItemId, source.level, source) : { error: 'Recipe not found.' };
        },
        activateBomRevision,
        savePurchase,
        logStockAdjustment,
        createAndSaveProductionRun,
        transitionProductionStatus,
        saveEmployee,
        saveAttendance,
        saveWorkShift,
        updatePayAgreement,
        savePieceRate,
        saveThekaAction,
        saveEntryEdit,
        saveSale,
        advanceDispatchStatus,
        recordCustomerReceipt,
        recordCustomerRefund,
        saveFinanceEntry,
        recordSupplierPayment,
        reverseDocument,
        correctBatchRate,
        closeAccountingThrough,
        markPnlReviewed,
      }}
    >
      {children}
    </ErpContext.Provider>
  );
}

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
