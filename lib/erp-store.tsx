'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  calculateProductionCosting,
  computeWeightedAverageCost,
  getRolePermissions,
} from './erp-engine';
import { createInitialSeedData, type ErpSeedData } from './erp-seed';
import { applyPurchaseAction, checkDate, documentNumber, factoryDate, type PurchaseAction } from './procurement';
import { applyAccountSetup, applyCashbookEntry, canManageFinance, type AccountSetup, type CashbookInput } from './finance-registers';
import { applyJournalDelta } from './journal-balances';
import { applyThekaAction, lockedThekaBatch, weeklyThekaLines, type ThekaAction } from './theka-payroll';
import { applyWorkShift, type ShiftInput } from './work-shifts';
import { applyPieceRate, batchPieceRate, type PieceRateInput } from './piece-rates';
import { applyAttendance, type AttendanceInput } from './attendance';
import { buildEmployee, canAddEmployee, EARNING_METHODS, PAYMENT_SCHEDULES, type NewEmployee } from './employee-records';
import { applyEntryEdit, type EntryEdit } from './entry-edits';
import { applySale, type SaleAction } from './sales';
import { postCustomerPayment, type CustomerPaymentInput } from './customer-payments';
import type { DashboardRange } from './dashboard-data';
import { REPORT_PERIODS } from './erp-periods';
import { batchScrapLines, canEditProduction, nextProductionNumber, priceProductionScrap, productionCorrectionBase, productionPostingIssue, productionScrapValue, type ProductionInput } from './production-records';
import type {
  BaseUnit,
  BomLine,
  BomRevision,
  CatalogItem,
  ConsumptionMode,
  EarningMethod,
  ItemRole,
  ItemStatus,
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
  createItem: (input: {
    sku: string;
    name: string;
    role: ItemRole;
    category: string;
    baseUnit: BaseUnit;
    status: ItemStatus;
    reorderLevel: number;
    weightedAvgCost: number;
    specNote?: string;
  }) => CatalogItem;
  addBomComponent: (
    bomId: string,
    line: {
      componentItemId: string;
      qtyPerParent: number;
      unit: BaseUnit;
      consumptionMode: ConsumptionMode;
      allowancePct: number;
    }
  ) => void;
  removeBomComponent: (bomId: string, lineId: string) => void;
  copyBomRevision: (bomId: string) => BomRevision | null;
  activateBomRevision: (bomId: string) => void;
  savePurchase: (action: PurchaseAction) => { reference: string; id: string } | { error: string };
  logStockAdjustment: (input: {
    itemId: string;
    direction: 'in' | 'out';
    quantity: number;
    reason: string;
    date?: string;
  }) => { reference: string } | { error: string };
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

  const createItem = useCallback(
    (input: {
      sku: string;
      name: string;
      role: ItemRole;
      category: string;
      baseUnit: BaseUnit;
      status: ItemStatus;
      reorderLevel: number;
      weightedAvgCost: number;
      specNote?: string;
    }) => {
      const newItem: CatalogItem = {
        id: `item-${input.sku.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now().toString().slice(-4)}`,
        sku: input.sku.trim().toUpperCase(),
        name: input.name.trim(),
        role: input.role,
        category: input.category,
        baseUnit: input.baseUnit,
        status: input.status,
        onHand: 0,
        weightedAvgCost: input.weightedAvgCost,
        reorderLevel: input.reorderLevel,
        specNote: input.specNote,
      };
      setData((prev) => ({ ...prev, items: [newItem, ...prev.items] }));
      if (newItem.sku.includes('CU') || newItem.category.toLowerCase().includes('copper')) {
        setWalkthrough((w) => ({ ...w, itemCreated: true }));
      }
      showToast('Item created', `${newItem.sku} — ${newItem.name} added to catalog.`);
      return newItem;
    },
    [showToast]
  );

  const addBomComponent = useCallback(
    (
      bomId: string,
      line: {
        componentItemId: string;
        qtyPerParent: number;
        unit: BaseUnit;
        consumptionMode: ConsumptionMode;
        allowancePct: number;
      }
    ) => {
      const newLine: BomLine = { id: `bl-${Date.now()}`, ...line };
      setData((prev) => ({
        ...prev,
        boms: prev.boms.map((b) =>
          b.id === bomId ? { ...b, lines: [...b.lines, newLine] } : b
        ),
      }));
      setWalkthrough((w) => ({ ...w, bomLinked: true }));
      showToast('Part added to recipe', 'The material list and cost preview are updated.');
    },
    [showToast]
  );

  const removeBomComponent = useCallback(
    (bomId: string, lineId: string) => {
      setData((prev) => ({
        ...prev,
        boms: prev.boms.map((b) =>
          b.id === bomId ? { ...b, lines: b.lines.filter((l) => l.id !== lineId) } : b
        ),
      }));
      showToast('Part removed from recipe', undefined, 'info');
    },
    [showToast]
  );

  const copyBomRevision = useCallback(
    (bomId: string) => {
      let created: BomRevision | null = null;
      setData((prev) => {
        const source = prev.boms.find((b) => b.id === bomId);
        if (!source) return prev;
        const revCount = prev.boms.filter((b) => b.parentItemId === source.parentItemId).length;
        created = {
          ...source,
          id: `${source.code.toLowerCase()}-r${revCount + 1}-${Date.now().toString().slice(-3)}`,
          revision: `R${revCount + 1}`,
          status: 'draft',
          effectiveDate: '2026-11-29',
          lines: source.lines.map((l, idx) => ({ ...l, id: `bl-copy-${Date.now()}-${idx}` })),
        };
        return { ...prev, boms: [created, ...prev.boms] };
      });
      showToast('Recipe copied as a draft', 'Edit the draft before making it the active recipe.');
      return created;
    },
    [showToast]
  );

  const activateBomRevision = useCallback(
    (bomId: string) => {
      setData((prev) => {
        const target = prev.boms.find((b) => b.id === bomId);
        if (!target) return prev;
        return {
          ...prev,
          boms: prev.boms.map((b) => {
            if (b.id === bomId) return { ...b, status: 'active' };
            if (b.parentItemId === target.parentItemId && b.status === 'active') {
              return { ...b, status: 'archived' };
            }
            return b;
          }),
        };
      });
      setWalkthrough((w) => ({ ...w, bomLinked: true }));
      showToast('Recipe version is active', 'New production batches can use this version.');
    },
    [showToast]
  );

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

  const logStockAdjustment = useCallback(
    (input: { itemId: string; direction: 'in' | 'out'; quantity: number; reason: string; date?: string }) => {
      const today = factoryDate();
      const date = input.date ?? today;
      const id = crypto.randomUUID();
      const reason = input.reason.trim();
      function apply(prev: ErpSeedData) {
        const item = prev.items.find((i) => i.id === input.itemId);
        if (!item) throw new Error('Choose an inventory item.');
        const precision = item.baseUnit === 'kg' ? 100 : 1;
        if (!Number.isFinite(input.quantity) || input.quantity <= 0 || Math.round(input.quantity * precision) / precision !== input.quantity) {
          throw new Error(item.baseUnit === 'kg' ? 'Enter a positive weight with up to two decimal places.' : 'Enter a positive whole quantity.');
        }
        if (!reason) throw new Error('Enter a reason for the adjustment.');
        if (input.direction === 'out' && input.quantity > item.onHand) throw new Error('The quantity exceeds stock on hand.');
        const reference = documentNumber('ADJ', date, prev.stockMovements.map(movement => movement.sourceRef));
        const delta = input.direction === 'in' ? input.quantity : -input.quantity;
        const nextQty = Math.round((item.onHand + delta) * 100) / 100;
        const next: ErpSeedData = {
          ...prev,
          items: prev.items.map((i) => (i.id === input.itemId ? { ...i, onHand: nextQty } : i)),
          stockMovements: [
            {
              id: 'mv-' + id,
              date,
              itemId: input.itemId,
              direction: input.direction,
              quantity: input.quantity,
              unit: item.baseUnit,
              unitCost: item.weightedAvgCost,
              totalValue: Math.round(input.quantity * item.weightedAvgCost),
              sourceType: 'scrap_adjustment',
              sourceRef: reference,
              notes: reason,
            },
            ...prev.stockMovements,
          ],
        };
        return { next, reference };
      }
      try {
        checkDate(date);
        if (date > today) throw new Error('The adjustment date cannot be in the future.');
        const result = apply(data);
        setData(previous => {
          if (previous === data) return result.next;
          try { return apply(previous).next; } catch { return previous; }
        });
        showToast('Stock adjustment posted', result.reference + ' recorded in stock movements.');
        return { reference: result.reference };
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'The stock adjustment could not be posted.' };
      }
    },
    [data, showToast]
  );

  const applyPostingEffects = (prev: ErpSeedData, run: ProductionRun, reverse = false): ErpSeedData => {
    const mult = reverse ? -1 : 1;
    const today = reverse ? factoryDate() : run.date;
    const itemsMap = new Map(prev.items.map((i) => [i.id, { ...i }]));
    const newMovements = [...prev.stockMovements];

    // 1. Deduct (or return on reverse) consumed components
    for (const line of run.consumptionLines) {
      const comp = itemsMap.get(line.itemId);
      if (!comp) continue;
      const totalUsed = line.actualQty + line.extraRejectedQty;
      comp.onHand = Math.max(0, Math.round((comp.onHand - totalUsed * mult) * 100) / 100);
      newMovements.unshift({
        id: `mv-${Date.now()}-${line.itemId}`,
        date: today,
        itemId: line.itemId,
        direction: reverse ? 'in' : 'out',
        quantity: totalUsed,
        unit: comp.baseUnit,
        unitCost: line.unitCost,
        totalValue: Math.round(totalUsed * line.unitCost),
        sourceType: run.stage === 'winding' ? 'motor_winding' : 'fan_assembly',
        sourceRef: reverse ? `${run.batchNumber} (REV)` : run.batchNumber,
        notes: `${reverse ? 'Reversal return' : 'Issued to'} ${run.crewName}`,
      });
    }

    // 2. Add (or remove on reverse) good output item & update WAC
    const outItem = itemsMap.get(run.outputItemId);
    if (outItem) {
      if (!reverse) {
        const wacRes = computeWeightedAverageCost({
          existingQty: outItem.onHand,
          existingWac: outItem.weightedAvgCost,
          receivedQty: run.goodQty,
          unitPrice: run.unitOutputCost,
        });
        outItem.onHand = wacRes.newQty;
        outItem.weightedAvgCost = wacRes.newWac;
      } else {
        outItem.onHand = Math.max(0, Math.round((outItem.onHand - run.goodQty) * 100) / 100);
      }
      newMovements.unshift({
        id: `mv-out-${run.id}${reverse ? '-rev' : ''}`,
        averageCostBefore: prev.items.find(item => item.id === run.outputItemId)?.weightedAvgCost,
        date: today,
        itemId: run.outputItemId,
        direction: reverse ? 'out' : 'in',
        quantity: run.goodQty,
        unit: outItem.baseUnit,
        unitCost: run.unitOutputCost,
        totalValue: Math.round(run.goodQty * run.unitOutputCost),
        sourceType: run.stage === 'winding' ? 'motor_winding' : 'fan_assembly',
        sourceRef: reverse ? `${run.batchNumber} (REV)` : run.batchNumber,
        notes: `${reverse ? 'Reversed output' : 'Good output received'} — ${run.crewName}`,
      });
    }

    // 3. Return each recovered scrap item to its own stock balance.
    for (const line of batchScrapLines(run, prev.items)) {
      const scrap = itemsMap.get(line.itemId);
      if (!scrap) continue;
      if (reverse) {
        scrap.onHand = Math.max(0, Math.round((scrap.onHand - line.quantity) * 100) / 100);
      } else {
        const result = computeWeightedAverageCost({ existingQty: scrap.onHand, existingWac: scrap.weightedAvgCost,
          receivedQty: line.quantity, unitPrice: line.unitCost });
        scrap.onHand = result.newQty;
        scrap.weightedAvgCost = result.newWac;
      }
      newMovements.unshift({
        id: 'mv-scrap-' + run.id + '-' + line.itemId + (reverse ? '-rev' : ''),
        date: today, itemId: line.itemId, direction: reverse ? 'out' : 'in', quantity: line.quantity,
        averageCostBefore: prev.items.find(item => item.id === line.itemId)?.weightedAvgCost,
        unit: line.unit, unitCost: line.unitCost, totalValue: Math.round(line.quantity * line.unitCost),
        sourceType: run.stage === 'winding' ? 'motor_winding' : 'fan_assembly',
        sourceRef: reverse ? run.batchNumber + ' (REV)' : run.batchNumber,
        notes: reverse ? 'Reversed scrap recovery' : 'Recoverable scrap returned to stock',
      });
    }

    // 4. General Ledger Journal Entry
    const netOutVal = Math.round(run.materialCost + run.directLaborCost - run.scrapCredit);
    const outAcc =
      run.stage === 'winding'
        ? { code: '1220', name: 'WIP & Wound Motor Subassemblies' }
        : { code: '1230', name: 'Finished Goods Inventory (Fans)' };
    const inAcc =
      run.stage === 'winding'
        ? { code: '1210', name: 'Raw Material Inventory' }
        : { code: '1220', name: 'WIP & Raw Material Stores' };

    const jeLines = reverse
      ? [
          { accountCode: inAcc.code, accountName: inAcc.name, debit: run.materialCost, credit: 0 },
          { accountCode: '2110', accountName: 'Thursday Theka Payroll Payable', debit: run.directLaborCost, credit: 0 },
          { accountCode: outAcc.code, accountName: outAcc.name, debit: 0, credit: netOutVal },
          ...(run.scrapCredit > 0
            ? [{ accountCode: '1240', accountName: 'Recoverable Scrap Inventory', debit: 0, credit: run.scrapCredit }]
            : []),
        ]
      : [
          { accountCode: outAcc.code, accountName: outAcc.name, debit: netOutVal, credit: 0 },
          ...(run.scrapCredit > 0
            ? [{ accountCode: '1240', accountName: 'Recoverable Scrap Inventory', debit: run.scrapCredit, credit: 0 }]
            : []),
          { accountCode: inAcc.code, accountName: inAcc.name, debit: 0, credit: run.materialCost },
          { accountCode: '2110', accountName: 'Thursday Theka Payroll Payable', debit: 0, credit: run.directLaborCost },
        ];

    const newJe = {
      id: `je-prod-${Date.now()}`,
      entryNo: `JV-2026-${706 + prev.journalEntries.length}`,
      date: today,
      sourceRef: reverse ? `${run.batchNumber} (REV)` : run.batchNumber,
      description: `${reverse ? 'Reversal of ' : ''}${
        run.stage === 'winding' ? 'Motor Winding' : 'Fan Assembly'
      } batch ${run.batchNumber} (${run.goodQty} good units · ${run.crewName})`,
      category: 'production' as const,
      lines: jeLines,
    };

    return {
      ...prev,
      items: Array.from(itemsMap.values()),
      accounts: applyJournalDelta(prev.accounts, [], jeLines),
      stockMovements: newMovements,
      journalEntries: [newJe, ...prev.journalEntries],
      thekaExceptions: prev.thekaExceptions.map((ex) =>
        ex.affectedBatch === run.batchNumber && ex.type === 'unapproved_output' && !reverse ? { ...ex, resolved: true } : ex
      ),
    };
  };

  const createAndSaveProductionRun = useCallback((input: ProductionInput) => {
    const { editId, targetStatus, correctionReason, scrap = [], ...entry } = input;
    const id = editId ?? crypto.randomUUID();
    const today = factoryDate();
    const correctionId = crypto.randomUUID();
    const correctedAt = new Date().toISOString();

    function build(previous: ErpSeedData) {
      const existing = editId ? previous.productionRuns.find(run => run.id === editId) : undefined;
      const correcting = existing?.status === 'posted' && getRolePermissions(role).canApproveProduction;
      if (editId && (!existing || (!canEditProduction(existing) && !correcting) || existing.stage !== entry.stage)) {
        throw new Error('This batch is unavailable to edit.');
      }
      let replaced: ReturnType<typeof productionCorrectionBase> | undefined;
      if (correcting) {
        if (!correctionReason?.trim()) throw new Error('Enter a reason for correcting the posted batch.');
        if (!existing) throw new Error('The original production batch could not be found.');
        if (!Number.isSafeInteger(entry.goodQty) || entry.goodQty <= 0 || !Number.isSafeInteger(entry.rejectQty) || entry.rejectQty < 0 ||
            !Number.isSafeInteger(entry.plannedQty) || entry.plannedQty <= 0) throw new Error('Enter valid whole counts for the batch.');
        replaced = productionCorrectionBase(previous, existing, entry.crewId);
      }
      const base = replaced?.data ?? previous;
      if (replaced && existing) {
        const totals = new Map<string, number>();
        for (const line of entry.consumptionLines) {
          const quantity = line.actualQty + line.extraRejectedQty;
          if (!Number.isFinite(quantity) || quantity < 0) throw new Error('Check the materials used by this batch.');
          totals.set(line.itemId, (totals.get(line.itemId) ?? 0) + quantity);
        }
        const touched = new Set([...totals.keys(), entry.outputItemId, ...scrap.map(line => line.itemId)]);
        if (base.stockMovements.some(move => touched.has(move.itemId) && move.date > existing.date)) {
          throw new Error('A selected item has newer stock movements. Correct those records first.');
        }
        for (const [itemId, quantity] of totals) {
          const item = base.items.find(item => item.id === itemId);
          if (!item || quantity > item.onHand) throw new Error('There is insufficient stock for the corrected batch.');
        }
      }
      const scrapLines = priceProductionScrap(base.items, scrap);
      const scrapValue = productionScrapValue(scrapLines);
      const pieceRate = batchPieceRate(base, entry.stage, entry.outputItemId, existing?.date ?? today, existing);
      const costing = calculateProductionCosting({
        goodQty: entry.goodQty, pieceRate, consumptionLines: entry.consumptionLines, scrapValue,
      });
      if (scrapValue > costing.materialCost + costing.directLaborCost) throw new Error('Scrap value cannot exceed the batch cost.');
      const run: ProductionRun = {
        ...entry, pieceRate, id, batchNumber: existing?.batchNumber ?? nextProductionNumber(previous.productionRuns, entry.stage, today),
        date: existing?.date ?? today, scrapLines, materialCost: costing.materialCost, directLaborCost: costing.directLaborCost,
        scrapCredit: costing.scrapCredit, unitOutputCost: costing.unitOutputCost, status: existing?.status ?? targetStatus,
      };
      if (run.status === 'posted') {
        if (lockedThekaBatch(previous, run)) throw new Error('This crew’s payroll is approved for the batch week. Review payroll before posting.');
        if (!getRolePermissions(role).canApproveProduction) throw new Error('A production approver must post this batch.');
        const issue = productionPostingIssue(base.items, run);
        if (issue) throw new Error(issue);
      }
      const productionRuns = existing ? previous.productionRuns.map(candidate => candidate.id === id ? run : candidate)
        : [run, ...previous.productionRuns];
      const updated = { ...base, productionRuns };
      const next = run.status === 'posted' ? applyPostingEffects(updated, run) : updated;
      if (replaced && existing) {
        const [journal, ...otherJournals] = next.journalEntries;
        const itemName = (itemId: string) => previous.items.find(item => item.id === itemId)?.name ?? itemId;
        const snapshot = (batch: ProductionRun) => ({
          plannedQty: batch.plannedQty, goodQty: batch.goodQty, rejectQty: batch.rejectQty, crewName: batch.crewName,
          notes: batch.notes ?? '', output: itemName(batch.outputItemId), recipe: previous.boms.find(bom => bom.id === batch.bomId)?.code ?? batch.bomId,
          materialCost: batch.materialCost, directLaborCost: batch.directLaborCost,
          consumption: batch.consumptionLines.map(line => itemName(line.itemId) + ' · ' + (line.actualQty + line.extraRejectedQty) + ' ' + line.unit).join(', '),
          scrap: batchScrapLines(batch, previous.items).map(line => itemName(line.itemId) + ' · ' + line.quantity + ' ' + line.unit).join(', '),
        });
        return { run, next: {
          ...next,
          accounts: applyJournalDelta(next.accounts, replaced.journal.lines, []),
          journalEntries: [{ ...journal, id: replaced.journal.id, entryNo: replaced.journal.entryNo }, ...otherJournals],
          entryCorrections: [{ id: correctionId, at: correctedAt, role, collection: 'productionRuns' as const,
            recordId: id, reason: correctionReason!.trim(), before: snapshot(existing), after: snapshot(run) }, ...(previous.entryCorrections ?? [])],
        } };
      }
      return { run, next };
    }

    try {
      const result = build(data);
      setData(previous => {
        if (previous === data) return result.next;
        try { return build(previous).next; } catch { return previous; }
      });
      if (result.run.status === 'posted') {
        if (input.stage === 'winding') setWalkthrough(previous => ({ ...previous, windingPosted: true }));
        else setWalkthrough(previous => ({ ...previous, assemblyPosted: true }));
      }
      showToast(editId ? 'Batch updated' : result.run.status === 'posted' ? 'Batch posted' : 'Batch saved', result.run.batchNumber);
      return { batchNumber: result.run.batchNumber };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to save this batch.' };
    }
  }, [data, role, showToast]);

  const transitionProductionStatus = useCallback(
    (runId: string, nextStatus: ProductionStatus) => {
      const run = data.productionRuns.find(candidate => candidate.id === runId);
      if (!run) return;
      const allowed = (run.status === 'draft' && nextStatus === 'pending_approval') ||
        (run.status === 'pending_approval' && nextStatus === 'posted') ||
        (run.status === 'posted' && nextStatus === 'reversed');
      if (!allowed) return;
      if (nextStatus !== 'pending_approval' && !getRolePermissions(role).canApproveProduction) {
        showToast('Batch status unchanged', 'A production approver is required.', 'warning');
        return;
      }
      if ((nextStatus === 'posted' || nextStatus === 'reversed') && lockedThekaBatch(data, run)) {
        showToast('Batch status unchanged', 'This batch week is locked by approved piecework payroll.', 'warning');
        return;
      }
      const issue = nextStatus === 'posted' ? productionPostingIssue(data.items, run) : undefined;
      if (issue) {
        showToast('Batch could not be posted', issue, 'warning');
        return;
      }
      setData(previous => {
        const current = previous.productionRuns.find(candidate => candidate.id === runId);
        if (!current || current.status !== run.status) return previous;
        if ((nextStatus === 'posted' || nextStatus === 'reversed') && lockedThekaBatch(previous, current)) return previous;
        if (nextStatus === 'posted' && productionPostingIssue(previous.items, current)) return previous;
        const updated = {
          ...previous,
          productionRuns: previous.productionRuns.map(batch => batch.id === runId ? { ...batch, status: nextStatus } : batch),
        };
        if (nextStatus === 'posted') return applyPostingEffects(updated, { ...current, status: 'posted' });
        if (nextStatus === 'reversed') return applyPostingEffects(updated, current, true);
        return updated;
      });
      if (nextStatus === 'posted') {
        setWalkthrough(previous => run.stage === 'winding' ? { ...previous, windingPosted: true } : { ...previous, assemblyPosted: true });
      }
      showToast(
        `Batch status updated to ${nextStatus.replace('_', ' ')}`,
        nextStatus === 'posted'
          ? 'Stock, accounts, and Thursday wages were updated.'
          : nextStatus === 'reversed' ? 'Stock and accounting entries were reversed.' : undefined
      );
    },
    [data, role, showToast]
  );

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
        addBomComponent,
        removeBomComponent,
        copyBomRevision,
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
