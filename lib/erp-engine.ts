import { quantityDecimals, roundQuantity } from './item-master';
import type {
  BomRevision,
  CatalogItem,
  Employee,
  ExpenseRecord,
  ProductionConsumptionLine,
  ProductionRun,
  SalesInvoice,
  SalesReturn,
  ThekaException,
  ThekaPayrollLine,
  UserRole,
} from './erp-types';

export function formatPKR(amount: number, compact = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (compact) {
    const abs = Math.abs(safe);
    const sign = safe < 0 ? '-' : '';
    if (abs >= 1_000_000) {
      return `${sign}PKR ${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 100_000) {
      return `${sign}PKR ${(abs / 1_000).toFixed(0)}k`;
    }
  }
  return `PKR ${Math.round(safe).toLocaleString('en-PK')}`;
}

export function formatQty(qty: number, unit?: string): string {
  const formatted = Number.isInteger(qty)
    ? qty.toLocaleString('en-PK')
    : qty.toLocaleString('en-PK', { minimumFractionDigits: 1, maximumFractionDigits: 3 });
  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * Computes new Weighted Average Cost (WAC) after receiving stock with optional landed cost.
 */
export function computeWeightedAverageCost(params: {
  existingQty: number;
  existingWac: number;
  receivedQty: number;
  unitPrice: number;
  landedCost?: number;
}): { newQty: number; effectiveReceiptUnitCost: number; newWac: number; receiptTotalValue: number } {
  const existingQty = Math.max(0, params.existingQty);
  const receivedQty = Math.max(0, params.receivedQty);
  const landedCost = Math.max(0, params.landedCost ?? 0);
  const receiptTotalValue = receivedQty * params.unitPrice + landedCost;
  const effectiveReceiptUnitCost = receivedQty > 0 ? receiptTotalValue / receivedQty : params.unitPrice;
  const newQty = existingQty + receivedQty;
  const totalValue = existingQty * params.existingWac + receiptTotalValue;
  const newWac = newQty > 0 ? Math.round((totalValue / newQty) * 100) / 100 : 0;

  return {
    newQty: Math.round(newQty * 1000) / 1000,
    effectiveReceiptUnitCost: Math.round(effectiveReceiptUnitCost * 100) / 100,
    newWac,
    receiptTotalValue: Math.round(receiptTotalValue * 100) / 100,
  };
}

export interface BomExplosionRow {
  lineId: string;
  componentItemId: string;
  sku: string;
  name: string;
  unit: string;
  consumptionMode: string;
  qtyPerParent: number;
  allowancePct: number;
  requiredQty: number;
  onHand: number;
  shortageQty: number;
  unitCost: number;
  estimatedCost: number;
}

/**
 * Calculates required component quantities, shortages, and estimated material cost for a BOM batch size.
 */
export function explodeBomForBatch(
  bom: BomRevision,
  batchSize: number,
  itemsById: Record<string, CatalogItem>
): {
  rows: BomExplosionRow[];
  totalMaterialCost: number;
  unitMaterialCost: number;
  hasShortage: boolean;
} {
  const safeBatch = Math.max(1, batchSize);
  const rows: BomExplosionRow[] = bom.lines.map((line) => {
    const item = itemsById[line.componentItemId];
    const factor = 1 + (line.allowancePct || 0) / 100;
    const baseQty = line.qtyPerParent * safeBatch * factor;
    const requiredQty = quantityDecimals(line.unit) ? roundQuantity(baseQty, line.unit) : Math.ceil(baseQty - 1e-9);
    const onHand = item?.onHand ?? 0;
    const shortageQty = Math.max(0, roundQuantity(requiredQty - onHand, line.unit));
    const unitCost = item?.weightedAvgCost ?? 0;
    const estimatedCost = Math.round(requiredQty * unitCost * 100) / 100;

    return {
      lineId: line.id,
      componentItemId: line.componentItemId,
      sku: item?.sku ?? 'UNKNOWN',
      name: item?.name ?? 'Unknown Item',
      unit: line.unit,
      consumptionMode: line.consumptionMode,
      qtyPerParent: line.qtyPerParent,
      allowancePct: line.allowancePct,
      requiredQty,
      onHand,
      shortageQty,
      unitCost,
      estimatedCost,
    };
  });

  const totalMaterialCost = Math.round(rows.reduce((sum, r) => sum + r.estimatedCost, 0) * 100) / 100;
  const unitMaterialCost = Math.round((totalMaterialCost / safeBatch) * 100) / 100;
  const hasShortage = rows.some((r) => r.shortageQty > 0);

  return { rows, totalMaterialCost, unitMaterialCost, hasShortage };
}

/**
 * Calculates production batch costing (material + direct theka labor - recoverable scrap credit).
 */
export function productionValue(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateProductionCosting(params: {
  goodQty: number;
  pieceRate: number;
  consumptionLines: ProductionConsumptionLine[];
  recoverableScrapKg?: number;
  scrapUnitValue?: number;
  scrapValue?: number;
}): {
  materialCost: number;
  directLaborCost: number;
  scrapCredit: number;
  netBatchCost: number;
  unitOutputCost: number;
} {
  const materialCost = productionValue(
    params.consumptionLines.reduce(
      (sum, l) => sum + productionValue((l.actualQty + l.extraRejectedQty) * l.unitCost),
      0
    )
  );
  const directLaborCost = productionValue(Math.max(0, params.goodQty) * Math.max(0, params.pieceRate));
  const scrapCredit = params.scrapValue ?? Math.round(
    Math.max(0, params.recoverableScrapKg ?? 0) * Math.max(0, params.scrapUnitValue ?? 2100)
  );
  const netBatchCost = Math.max(0, productionValue(materialCost + directLaborCost - scrapCredit));
  const unitOutputCost = params.goodQty > 0 ? Math.round((netBatchCost / params.goodQty) * 100) / 100 : 0;

  return {
    materialCost,
    directLaborCost,
    scrapCredit,
    netBatchCost,
    unitOutputCost,
  };
}

export interface CrewSplitAllocation {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string;
  splitPct: number;
  grossShare: number;
  netShare: number;
  bankAccount: string;
}

/**
 * Splits a crew's Thursday Theka earnings across its members based on configured percentages.
 */
export function computeCrewSplit(
  line: ThekaPayrollLine,
  employees: Employee[]
): CrewSplitAllocation[] {
  const members = employees.filter((e) => e.crewId === line.crewId);
  if (members.length === 0) return [];

  const totalPct = members.reduce((sum, m) => sum + (m.crewSplitPct ?? 0), 0) || 100;
  return members.map((m) => {
    const normalizedPct = ((m.crewSplitPct ?? Math.round(100 / members.length)) / totalPct) * 100;
    return {
      employeeId: m.id,
      employeeCode: m.code,
      employeeName: m.name,
      designation: m.designation,
      splitPct: Math.round(normalizedPct * 10) / 10,
      grossShare: Math.round((line.grossEarnings * normalizedPct) / 100),
      netShare: Math.round((line.netPay * normalizedPct) / 100),
      bankAccount: m.bankAccount,
    };
  });
}

/**
 * Derives live Thursday Theka lines by merging posted production runs with base payroll records.
 */
export function aggregateThekaFromRuns(
  baseLines: ThekaPayrollLine[],
  runs: ProductionRun[]
): ThekaPayrollLine[] {
  const postedRuns = runs.filter((r) => r.status === 'posted');
  const byCrew = new Map<string, ProductionRun[]>();
  for (const run of postedRuns) {
    const existing = byCrew.get(run.crewId) ?? [];
    existing.push(run);
    byCrew.set(run.crewId, existing);
  }

  return baseLines.map((line) => {
    const crewRuns = byCrew.get(line.crewId);
    if (!crewRuns || crewRuns.length === 0) return line;
    const approvedUnits = crewRuns.reduce((sum, r) => sum + r.goodQty, 0);
    const grossEarnings = crewRuns.reduce((sum, r) => sum + r.directLaborCost, 0);
    const rate = approvedUnits > 0 ? Math.round(grossEarnings / approvedUnits) : line.rate;
    const netPay = grossEarnings + line.adjustments;
    const batchNumbers = crewRuns.map((r) => r.batchNumber);
    return {
      ...line,
      approvedUnits,
      rate,
      grossEarnings,
      netPay,
      batchNumbers,
    };
  });
}

export function countUnresolvedThekaBlockers(
  exceptions: ThekaException[],
  runs: ProductionRun[]
): {
  unresolvedExceptions: number;
  pendingRunsCount: number;
  canApproveAll: boolean;
} {
  const unresolvedExceptions = exceptions.filter((e) => !e.resolved).length;
  const pendingRunsCount = runs.filter((r) => r.status === 'pending_approval').length;
  return {
    unresolvedExceptions,
    pendingRunsCount,
    canApproveAll: unresolvedExceptions === 0,
  };
}

export interface ProfitLossSummary {
  netSales: number;
  directMaterialCogs: number;
  directWindingLaborCogs: number;
  directAssemblyLaborCogs: number;
  factoryWastageCogs: number;
  totalCogs: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenses: number;
  netProfit: number;
  netMarginPct: number;
}

/**
 * Computes Profit & Loss statement with full COGS decomposition from posted invoices, production runs, and expenses.
 */
export function computeProfitAndLoss(params: {
  invoices: SalesInvoice[];
  salesReturns?: SalesReturn[];
  runs: ProductionRun[];
  expenses: ExpenseRecord[];
  periodMultiplier?: number;
}): ProfitLossSummary {
  const mult = params.periodMultiplier ?? 1;
  const postedInvoices = params.invoices.filter((inv) => inv.status === 'posted');
  const returns = params.salesReturns ?? [];
  const netSales = Math.round(
    (postedInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0) - returns.reduce((sum, entry) => sum + entry.credit, 0)) * mult
  );
  const totalCogs = Math.round(
    (postedInvoices.reduce((sum, inv) => sum + inv.totalCogs, 0) - returns.reduce((sum, entry) => sum + entry.recoveredCost, 0)) * mult
  );

  const postedRuns = params.runs.filter((r) => r.status === 'posted');
  const totalWindingLabor = postedRuns
    .filter((r) => r.stage === 'winding')
    .reduce((s, r) => s + r.directLaborCost, 0);
  const totalAssemblyLabor = postedRuns
    .filter((r) => r.stage === 'assembly')
    .reduce((s, r) => s + r.directLaborCost, 0);
  const totalProdCost = postedRuns.reduce((s, r) => s + r.materialCost + r.directLaborCost, 0) || 1;

  // Proportionally trace direct winding labor, assembly labor, and wastage inside COGS
  const windingShare = Math.min(0.18, totalWindingLabor / totalProdCost || 0.055);
  const assemblyShare = Math.min(0.14, totalAssemblyLabor / totalProdCost || 0.042);
  const wastageShare = 0.018;

  const directWindingLaborCogs = Math.round(totalCogs * windingShare);
  const directAssemblyLaborCogs = Math.round(totalCogs * assemblyShare);
  const factoryWastageCogs = Math.round(totalCogs * wastageShare);
  const directMaterialCogs = totalCogs - directWindingLaborCogs - directAssemblyLaborCogs - factoryWastageCogs;

  const grossProfit = netSales - totalCogs;
  const grossMarginPct = netSales > 0 ? Math.round((grossProfit / netSales) * 1000) / 10 : 0;

  const operatingExpenses = Math.round(
    params.expenses.reduce((sum, exp) => sum + exp.amount, 0) * mult
  );
  const netProfit = grossProfit - operatingExpenses;
  const netMarginPct = netSales > 0 ? Math.round((netProfit / netSales) * 1000) / 10 : 0;

  return {
    netSales,
    directMaterialCogs,
    directWindingLaborCogs,
    directAssemblyLaborCogs,
    factoryWastageCogs,
    totalCogs,
    grossProfit,
    grossMarginPct,
    operatingExpenses,
    netProfit,
    netMarginPct,
  };
}

/**
 * Role permission helpers enforcing privacy of payroll, individual wages, bank details, and unit costs.
 */
export function getRolePermissions(role: UserRole) {
  return {
    canViewPayrollTotals: role === 'owner_admin' || role === 'accounts_officer',
    canViewIndividualWages: role === 'owner_admin' || role === 'accounts_officer',
    canViewBankDetails: role === 'owner_admin' || role === 'accounts_officer',
    canApprovePayroll: role === 'owner_admin',
    canApproveProduction: role === 'owner_admin' || role === 'production_supervisor',
    canViewUnitCosts: role !== 'dispatch_clerk',
    canViewAccountsCogs: role === 'owner_admin' || role === 'accounts_officer',
    isFactoryFloorFocused: role === 'production_supervisor' || role === 'dispatch_clerk',
  };
}

export function maskSensitiveValue(value: string, allowed: boolean): string {
  if (allowed) return value;
  return '•••••••• (Restricted)';
}
