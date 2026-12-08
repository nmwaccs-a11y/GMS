'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getRolePermissions,
} from './erp-engine';
import { createInitialSeedData, type ErpSeedData } from './erp-seed';
import { applyPurchaseAction, checkDate, documentNumber, factoryDate, type PurchaseAction } from './procurement';
import { applyAccountSetup, applyCashbookEntry, canManageFinance, type AccountSetup, type CashbookInput } from './finance-registers';
import { applyStockAdjustment, type StockAdjustment } from './stock-adjustments';
import { applyThekaAction, lockedThekaBatch, weeklyThekaLines, type ThekaAction } from './theka-payroll';
import { applyWorkShift, type ShiftInput } from './work-shifts';
import { applyPieceRate, batchPieceRate, type PieceRateInput } from './piece-rates';
import { applyAttendance, type AttendanceInput } from './attendance';
import { buildEmployee, canAddEmployee, EARNING_METHODS, PAYMENT_SCHEDULES, type NewEmployee } from './employee-records';
import { applyEntryEdit, type EntryEdit } from './entry-edits';
import { applySale, type SaleAction } from './sales';
import { postCustomerPayment, type CustomerPaymentInput } from './customer-payments';
import type { DashboardRange } from './dashboard-data';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { bomLineIssue, bomReleaseIssue, canBuildItem } from './manufacturing-boms';
import { REPORT_PERIODS } from './erp-periods';
import { canEditProduction, nextProductionNumber, prepareProduction, priceProductionScrap, type ProductionInput } from './production-records';
import { postProduction, reverseProduction } from './production-ledger';
import type {
  BomLine,
  BomRevision,
  CatalogItem,
  EarningMethod,
  NavSectionId,
  PaymentSchedule,
  PeriodId,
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
  period: PeriodId;
  setPeriod: (period: PeriodId) => void;
  dashboardRange: DashboardRange;
  setDashboardRange: (range: DashboardRange) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  walkthrough: WalkthroughStatus;
  walkthroughOpen: boolean;
  setWalkthroughOpen: (v: boolean) => void;
  sitemapOpen: boolean;
  setSitemapOpen: (v: boolean) => void;
  toast: ToastNotice | null;
  dismissToast: () => void;
  resetDemoData: () => void;
  saveFactoryDetails: (details: NonNullable<ErpSeedData['factoryDetails']>) => void;

  // Actions
  createItem: (input: NewItemInput) => CatalogItem | { error: string };
  createBom: (outputId: string, level: BomRevision['level']) => BomRevision | { error: string };
  saveBomLine: (bomId: string, line: BomLine) => string | undefined;
  removeBomComponent: (bomId: string, lineId: string) => void;
  saveBomDetails: (bomId: string, effectiveDate: string, notes: string) => string | undefined;
  copyBomRevision: (bomId: string) => BomRevision | { error: string };
  activateBomRevision: (bomId: string) => string | undefined;
  savePurchase: (action: PurchaseAction) => { reference: string; id: string } | { error: string };
  logStockAdjustment: (input: StockAdjustment) => { reference: string } | { error: string };
  createAndSaveProductionRun: (input: ProductionInput) => { batchNumber: string } | { error: string };
  transitionProductionStatus: (runId: string, nextStatus: ProductionStatus) => void;
  saveEmployee: (input: NewEmployee, employeeId?: string) => { code: string } | { error: string };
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
  recordCustomerReceipt: (input: CustomerPaymentInput) =>
    { reference: string } | { error: string };
  saveFinanceEntry: (input: AccountSetup | CashbookInput) => { error: string } | undefined;
  markPnlReviewed: () => void;
}

const ErpContext = createContext<ErpContextValue | null>(null);

const STORAGE_KEY = 'gms_fans_erp_state_v1';


export function ErpProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<ErpSeedData>(() => createInitialSeedData());
  const [route, setRoute] = useState<RouteState>({ section: 'dashboard', subpage: 'overview' });
  const [role, setRole] = useState<UserRole>('owner_admin');
  const [period, setPeriod] = useState<PeriodId>('nov_2026');
  const [dashboardRange, setDashboardRange] = useState<DashboardRange>(REPORT_PERIODS.nov_2026);
  const [darkMode, setDarkMode] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [sitemapOpen, setSitemapOpen] = useState(false);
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

  const hydratedRef = React.useRef(false);

  // Hydrate persisted state cleanly via microtask callback
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.data?.items?.length) setData(parsed.data);
          if (parsed?.walkthrough) setWalkthrough(parsed.walkthrough);
        }
      } catch {
        // Ignore storage errors
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ data, walkthrough }));
    } catch {
      // Ignore storage errors
    }
  }, [data, walkthrough]);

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
      setRoute({ section, subpage, selectedId: opts?.selectedId, filter: opts?.filter });
      if (section === 'finance' && (subpage === 'profit_loss' || subpage === 'cogs')) {
        setWalkthrough((w) => (w.dealerInvoiced ? { ...w, pnlReviewed: true } : w));
      }
    },
    []
  );

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const resetDemoData = useCallback(() => {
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
    window.localStorage.removeItem(STORAGE_KEY);
    showToast('Demo data reset', 'The original sample data has been restored on this browser.', 'info');
  }, [showToast]);

  const liveThekaLines = useMemo(
    () => weeklyThekaLines(data),
    [data]
  );

  const createItem: ErpContextValue['createItem'] = (input) => {
    try {
      const id = crypto.randomUUID();
      const item = buildCatalogItem(data.items, input, id);
      setData(previous => {
        if (previous === data) return { ...previous, items: [item, ...previous.items] };
        try {
          const newItem = buildCatalogItem(previous.items, input, id);
          return { ...previous, items: [newItem, ...previous.items] };
        } catch {
          return previous;
        }
      });
      if (input.profile.kind === 'wire') setWalkthrough(previous => ({ ...previous, itemCreated: true }));
      showToast('Item created', item.sku + ' · ' + item.name);
      return item;
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Could not create this item.' };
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
    const issue = bomReleaseIssue(bom, data.items, data.boms);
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

  const savePurchase = useCallback((action: PurchaseAction) => {
    const id = crypto.randomUUID();
    try {
      const result = applyPurchaseAction(data, action, id);
      setData((previous) => {
        if (previous === data) return result.data;
        try { return applyPurchaseAction(previous, action, id).data; } catch { return previous; }
      });
      if (action.kind === 'receive' || action.kind === 'direct_receipt') setWalkthrough((previous) => ({ ...previous, wireReceived: true }));
      const message = { order: 'Purchase order created', receive: 'Goods receipt posted', direct_receipt: 'Goods receipt posted', invoice: 'Supplier invoice recorded', direct_invoice: 'Supplier invoice recorded', return: 'Purchase return posted' };
      showToast(message[action.kind], result.reference);
      return { reference: result.reference, id };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The purchase document could not be saved.' };
    }
  }, [data, showToast]);

  const logStockAdjustment = useCallback((input: StockAdjustment) => {
    if (role === 'dispatch_clerk') return { error: 'This role cannot post stock adjustments.' };
    const today = factoryDate();
    const id = crypto.randomUUID();
    try {
      const result = applyStockAdjustment(data, input, today, id);
      setData(previous => {
        if (previous === data) return result.next;
        try { return applyStockAdjustment(previous, input, today, id).next; } catch { return previous; }
      });
      showToast('Stock adjustment posted', result.reference + ' recorded in stock movements.');
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The stock adjustment could not be posted.' };
    }
  }, [data, role, showToast]);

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
        scrapLines: priceProductionScrap(previous.items, scrap),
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
      const result = build(data);
      setData(previous => {
        if (previous === data) return result.next;
        try { return build(previous).next; } catch { return previous; }
      });
      if (result.run.status === 'posted') {
        setWalkthrough(previous => result.run.stage === 'winding' ? { ...previous, windingPosted: true } : { ...previous, assemblyPosted: true });
      }
      showToast(result.run.status === 'posted' ? 'Batch posted' : 'Batch saved', result.run.batchNumber);
      return { batchNumber: result.run.batchNumber };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to save this batch.' };
    }
  }, [data, role, showToast]);

  const transitionProductionStatus = useCallback((runId: string, nextStatus: ProductionStatus) => {
    const run = data.productionRuns.find(candidate => candidate.id === runId);
    if (!run) return;
    const allowed = (run.status === 'draft' && nextStatus === 'pending_approval') ||
      (run.status === 'pending_approval' && nextStatus === 'posted') || (run.status === 'posted' && nextStatus === 'reversed');
    if (!allowed) return;
    if (nextStatus !== 'pending_approval' && !getRolePermissions(role).canApproveProduction) {
      showToast('Batch status unchanged', 'A production approver is required.', 'warning');
      return;
    }

    function build(previous: ErpSeedData) {
      const current = previous.productionRuns.find(candidate => candidate.id === runId);
      if (!current || current.status !== run?.status) return previous;
      if ((nextStatus === 'posted' || nextStatus === 'reversed') && lockedThekaBatch(previous, current)) {
        throw new Error('This batch week is locked by approved piecework payroll.');
      }
      const priced = nextStatus === 'posted' ? prepareProduction(previous, {
        ...current, pieceRate: batchPieceRate(previous, current.stage, current.outputItemId, current.date, current),
      }, true) : current;
      const ledger = nextStatus === 'posted' ? postProduction(previous, priced) :
        nextStatus === 'reversed' ? reverseProduction(previous, current, factoryDate()) : previous;
      return { ...ledger, productionRuns: ledger.productionRuns.map(batch => batch.id === runId ? { ...priced, status: nextStatus } : batch) };
    }

    try {
      const result = build(data);
      setData(previous => {
        if (previous === data) return result;
        try { return build(previous); } catch { return previous; }
      });
      if (nextStatus === 'posted') {
        setWalkthrough(previous => run.stage === 'winding' ? { ...previous, windingPosted: true } : { ...previous, assemblyPosted: true });
      }
      showToast('Batch ' + nextStatus.replaceAll('_', ' '), run.batchNumber);
    } catch (error) {
      showToast('Batch status unchanged', error instanceof Error ? error.message : 'Unable to update batch status.', 'warning');
    }
  }, [data, role, showToast]);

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
      const employee = buildEmployee(previous.employees, input, id, existing, previous.workShifts);
      const employees = existing ? previous.employees.map(record => record.id === id ? employee : record)
        : [...previous.employees, employee];
      if (!existing) return { employee, next: { ...previous, employees } };
      const visibleFields = ['name', 'designation', 'department', 'shift', 'status',
        'startDate', 'earningMethod', 'paymentSchedule', 'baseRate'] as const;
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
      const result = apply(data);
      setData(previous => {
        if (previous === data) return result.next;
        try { return apply(previous).next; } catch { return previous; }
      });
      showToast(employeeId ? 'Employee updated' : 'Employee added', result.employee.name);
      return { code: result.employee.code };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The employee could not be saved.' };
    }
  }, [data, role, showToast]);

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
  }, [data, showToast]);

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
  }, [data, role, showToast]);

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
  }, [data.employees, role, showToast]);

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
  }, [data, role, showToast]);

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
  }, [data, role, showToast]);

  const saveEntryEdit = useCallback((edit: EntryEdit | EntryEdit[]) => {
    const actor = { id: crypto.randomUUID(), at: new Date().toISOString(), role };
    const edits = Array.isArray(edit) ? edit : [edit];
    const apply = (source: ErpSeedData) => edits.reduce((current, entry, index) =>
      applyEntryEdit(current, entry, { ...actor, id: actor.id + '-' + index }), source);
    try {
      const updated = apply(data);
      if (updated === data) return;
      setData(previous => {
        if (previous === data) return updated;
        try { return apply(previous); } catch { return previous; }
      });
      showToast('Changes saved');
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to save changes.' };
    }
  }, [data, role, showToast]);

  const saveSale = useCallback((action: SaleAction) => {
    const id = crypto.randomUUID();
    const actor = { at: new Date().toISOString(), role };
    try {
      const result = applySale(data, action, id, actor);
      setData(previous => {
        if (previous === data) return result.data;
        try { return applySale(previous, action, id, actor).data; } catch { return previous; }
      });
      if (action.kind === 'invoice' && !action.draft) setWalkthrough(previous => ({ ...previous, dealerInvoiced: true }));
      showToast(action.kind === 'invoice' && action.draft ? 'Invoice draft saved' :
        { order: 'Sales order saved', invoice: 'Sales invoice posted', return: 'Sales return posted',
          correct_invoice_details: 'Invoice correction saved', delete_invoice_draft: 'Invoice draft deleted' }[action.kind], result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The sales document could not be saved.' };
    }
  }, [data, role, showToast]);

  const advanceDispatchStatus = useCallback(
    (dispatchId: string, vehicleNumber: string, biltyNumber: string) => {
      const today = factoryDate();
      const dispatch = data.dispatches.find(entry => entry.id === dispatchId);
      if (!dispatch || dispatch.status === 'delivered') return;
      if (dispatch.status === 'ready_to_ship' && (today < dispatch.date || !vehicleNumber.trim() || !biltyNumber.trim())) {
        showToast('Dispatch could not be recorded', 'Check the invoice date and enter the vehicle and transport receipt numbers.', 'warning');
        return;
      }
      setData((prev) => {
        const target = prev.dispatches.find((d) => d.id === dispatchId);
        if (!target || target.status === 'delivered') return prev;
        const nextStatus: 'dispatched' | 'delivered' =
          target.status === 'ready_to_ship' ? 'dispatched' : 'delivered';
        return {
          ...prev,
          dispatches: prev.dispatches.map((d) =>
            d.id === dispatchId ? { ...d, status: nextStatus, dispatchedDate: d.dispatchedDate ?? (d.status === 'ready_to_ship' ? today : d.date), vehicleNumber, biltyNumber } : d
          ),
          salesInvoices: prev.salesInvoices.map((inv) =>
            inv.invoiceNumber === target.invoiceNumber ? { ...inv, dispatchStatus: nextStatus } : inv
          ),
        };
      });
      showToast('Dispatch status updated', 'Gate pass and vehicle tracking recorded.');
    },
    [data.dispatches, showToast]
  );

  const recordCustomerReceipt = useCallback((input: CustomerPaymentInput) => {
    const id = crypto.randomUUID();
    const today = factoryDate();
    const apply = (previous: ErpSeedData) => postCustomerPayment(previous, input, id, today);
    try {
      const result = apply(data);
      setData(previous => {
        if (previous === data) return result.next;
        try { return apply(previous).next; } catch { return previous; }
      });
      showToast('Customer payment recorded', result.reference);
      return { reference: result.reference };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The customer payment could not be recorded.' };
    }
  }, [data, showToast]);

  const saveFinanceEntry = useCallback((input: AccountSetup | CashbookInput) => {
    if (!canManageFinance(role)) return { error: 'Your role cannot change financial records.' };
    const id = crypto.randomUUID();
    const today = factoryDate();
    const apply = (previous: ErpSeedData) => 'amount' in input
      ? applyCashbookEntry(previous, input, id, today) : applyAccountSetup(previous, input, id);
    try {
      const result = apply(data);
      setData(previous => {
        if (previous === data) return result;
        try { return apply(previous); } catch { return previous; }
      });
      showToast('amount' in input ? 'Cashbook entry saved' : input.kind === 'category' ? 'Category saved' : 'Account saved');
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'The finance entry could not be saved.' };
    }
  }, [data, role, showToast]);

  const markPnlReviewed = useCallback(() => {
    setWalkthrough((w) => ({ ...w, pnlReviewed: true }));
  }, []);

  return (
    <ErpContext.Provider
      value={{
        data,
        liveThekaLines,
        route,
        navigate,
        role,
        setRole,
        period,
        setPeriod,
        dashboardRange,
        setDashboardRange,
        darkMode,
        toggleDarkMode,
        walkthrough,
        walkthroughOpen,
        setWalkthroughOpen,
        sitemapOpen,
        setSitemapOpen,
        toast,
        dismissToast: () => setToast(null),
        resetDemoData,
        saveFactoryDetails: (factoryDetails) => setData((previous) => ({ ...previous, factoryDetails })),
        createItem,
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
        saveFinanceEntry,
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
