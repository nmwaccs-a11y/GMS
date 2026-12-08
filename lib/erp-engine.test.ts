import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWeightedAverageCost,
  explodeBomForBatch,
  calculateProductionCosting,
  computeCrewSplit,
  aggregateThekaFromRuns,
  computeProfitAndLoss,
  getRolePermissions,
} from './erp-engine';
import type {
  BomRevision,
  CatalogItem,
  Employee,
  ExpenseRecord,
  ProductionRun,
  SalesInvoice,
  ThekaPayrollLine,
} from './erp-types';

test('computeWeightedAverageCost incorporates copper net weight and landed freight', () => {
  const res = computeWeightedAverageCost({
    existingQty: 0,
    existingWac: 0,
    receivedQty: 198.5,
    unitPrice: 3250,
    landedCost: 4962.5,
  });

  assert.equal(res.newQty, 198.5);
  assert.equal(res.effectiveReceiptUnitCost, 3275);
  assert.equal(res.newWac, 3275);
  assert.equal(res.receiptTotalValue, 650087.5);
});

test('computeWeightedAverageCost blends existing inventory with new receipt accurately', () => {
  const res = computeWeightedAverageCost({
    existingQty: 100,
    existingWac: 3000,
    receivedQty: 100,
    unitPrice: 3400,
    landedCost: 0,
  });

  assert.equal(res.newQty, 200);
  assert.equal(res.newWac, 3200);
});

test('explodeBomForBatch computes required materials, shortages, and estimated PKR cost', () => {
  const itemsById: Record<string, CatalogItem> = {
    cu: {
      id: 'cu',
      sku: 'RM-CU-24G',
      name: 'Copper Wire 24 SWG',
      role: 'raw_material',
      category: 'Copper',
      baseUnit: 'kg',
      status: 'active',
      onHand: 40,
      weightedAvgCost: 3275,
      reorderLevel: 100,
    },
    stator: {
      id: 'stator',
      sku: 'RM-ST-108',
      name: 'Stator Core 108mm',
      role: 'raw_material',
      category: 'Electrical Steel',
      baseUnit: 'pcs',
      status: 'active',
      onHand: 250,
      weightedAvgCost: 620,
      reorderLevel: 100,
    },
  };

  const bom: BomRevision = {
    id: 'bom-1',
    code: 'BOM-MTR-56',
    parentItemId: 'motor',
    level: 1,
    revision: 'R2',
    status: 'active',
    effectiveDate: '2026-11-01',
    notes: 'Deluxe motor winding',
    lines: [
      {
        id: 'l1',
        componentItemId: 'cu',
        qtyPerParent: 0.48,
        unit: 'kg',
        consumptionMode: 'measured_weight',
        allowancePct: 0,
      },
      {
        id: 'l2',
        componentItemId: 'stator',
        qtyPerParent: 1,
        unit: 'pcs',
        consumptionMode: 'auto_backflush',
        allowancePct: 0,
      },
    ],
  };

  const explosion = explodeBomForBatch(bom, 100, itemsById);
  assert.equal(explosion.hasShortage, true);
  assert.equal(explosion.rows[0].requiredQty, 48);
  assert.equal(explosion.rows[0].shortageQty, 8);
  assert.equal(explosion.rows[1].shortageQty, 0);
  assert.equal(explosion.totalMaterialCost, 48 * 3275 + 100 * 620);
  assert.equal(explosion.unitMaterialCost, 2192);
});

test('calculateProductionCosting nets recoverable copper scrap credit and adds direct winding theka labor', () => {
  const costing = calculateProductionCosting({
    goodQty: 98,
    pieceRate: 165,
    consumptionLines: [
      { itemId: 'cu', proposedQty: 48, actualQty: 49.2, extraRejectedQty: 0, unit: 'kg', unitCost: 3275 },
      { itemId: 'stator', proposedQty: 100, actualQty: 100, extraRejectedQty: 0, unit: 'pcs', unitCost: 620 },
    ],
    recoverableScrapKg: 0.9,
    scrapUnitValue: 2100,
  });

  assert.equal(costing.materialCost, Math.round(49.2 * 3275 + 100 * 620));
  assert.equal(costing.directLaborCost, 98 * 165);
  assert.equal(costing.scrapCredit, Math.round(0.9 * 2100));
  assert.equal(
    costing.netBatchCost,
    costing.materialCost + costing.directLaborCost - costing.scrapCredit
  );
  assert.ok(costing.unitOutputCost > 2400 && costing.unitOutputCost < 2500);
});

test('computeCrewSplit divides Thursday Theka earnings accurately by crew member shares', () => {
  const line: ThekaPayrollLine = {
    id: 'th-1',
    crewId: 'crew-rasheed',
    crewName: 'Ustad Rasheed Winding Crew',
    department: 'Motor Winding',
    operation: 'Motor Winding',
    approvedUnits: 200,
    rate: 165,
    grossEarnings: 33000,
    adjustments: -3000,
    netPay: 30000,
    batchNumbers: ['WDG-2026-112', 'WDG-2026-115'],
    approvalStatus: 'pending',
    paymentStatus: 'unpaid',
  };

  const employees: Employee[] = [
    {
      id: 'e1',
      code: 'EMP-011',
      name: 'Ustad Rasheed',
      department: 'Motor Winding',
      designation: 'Head Winder',
      crewId: 'crew-rasheed',
      crewName: 'Ustad Rasheed Winding Crew',
      crewSplitPct: 40,
      earningMethod: 'theka_piece_rate',
      paymentSchedule: 'weekly_thursday',
      baseRate: 165,
      shift: 'Shift A (08:00–17:00)',
      cnic: '',
      bankName: 'Meezan Bank',
      bankAccount: 'PK44MEZN0001',
      phone: '',
      status: 'active',
    },
    {
      id: 'e2',
      code: 'EMP-012',
      name: 'Bilal Ahmed',
      department: 'Motor Winding',
      designation: 'Winder',
      crewId: 'crew-rasheed',
      crewName: 'Ustad Rasheed Winding Crew',
      crewSplitPct: 30,
      earningMethod: 'theka_piece_rate',
      paymentSchedule: 'weekly_thursday',
      baseRate: 165,
      shift: 'Shift A (08:00–17:00)',
      cnic: '',
      bankName: 'Meezan Bank',
      bankAccount: 'PK44MEZN0002',
      phone: '',
      status: 'active',
    },
    {
      id: 'e3',
      code: 'EMP-013',
      name: 'Kashif Mehmood',
      department: 'Motor Winding',
      designation: 'Assistant Winder',
      crewId: 'crew-rasheed',
      crewName: 'Ustad Rasheed Winding Crew',
      crewSplitPct: 30,
      earningMethod: 'theka_piece_rate',
      paymentSchedule: 'weekly_thursday',
      baseRate: 165,
      shift: 'Shift A (08:00–17:00)',
      cnic: '',
      bankName: 'HBL',
      bankAccount: 'PK91HABB0003',
      phone: '',
      status: 'active',
    },
  ];

  const splits = computeCrewSplit(line, employees);
  assert.equal(splits.length, 3);
  assert.equal(splits[0].netShare, 12000);
  assert.equal(splits[1].netShare, 9000);
  assert.equal(splits[2].netShare, 9000);
});

test('aggregateThekaFromRuns only includes posted batches, excluding drafts and pending approvals', () => {
  const base: ThekaPayrollLine[] = [
    {
      id: 't1',
      crewId: 'crew-a',
      crewName: 'Crew A',
      department: 'Motor Winding',
      operation: 'Motor Winding',
      approvedUnits: 0,
      rate: 165,
      grossEarnings: 0,
      adjustments: -1000,
      netPay: -1000,
      batchNumbers: [],
      approvalStatus: 'pending',
      paymentStatus: 'unpaid',
    },
  ];
  const runs: ProductionRun[] = [
    {
      id: 'r1',
      batchNumber: 'WDG-1',
      stage: 'winding',
      date: '2026-11-22',
      outputItemId: 'm1',
      bomId: 'b1',
      crewId: 'crew-a',
      crewName: 'Crew A',
      plannedQty: 100,
      goodQty: 98,
      rejectQty: 2,
      consumptionLines: [],
      pieceRate: 165,
      directLaborCost: 16170,
      materialCost: 200000,
      scrapCredit: 1800,
      unitOutputCost: 2187,
      status: 'posted',
    },
    {
      id: 'r2',
      batchNumber: 'WDG-2',
      stage: 'winding',
      date: '2026-11-24',
      outputItemId: 'm1',
      bomId: 'b1',
      crewId: 'crew-a',
      crewName: 'Crew A',
      plannedQty: 50,
      goodQty: 50,
      rejectQty: 0,
      consumptionLines: [],
      pieceRate: 165,
      directLaborCost: 8250,
      materialCost: 100000,
      scrapCredit: 0,
      unitOutputCost: 2165,
      status: 'pending_approval',
    },
  ];

  const aggregated = aggregateThekaFromRuns(base, runs);
  assert.equal(aggregated[0].approvedUnits, 98);
  assert.equal(aggregated[0].grossEarnings, 16170);
  assert.equal(aggregated[0].netPay, 15170);
  assert.deepEqual(aggregated[0].batchNumbers, ['WDG-1']);
});

test('computeProfitAndLoss reconciles Net Sales - COGS = Gross Profit and Gross Profit - Expenses = Net Profit', () => {
  const invoices: SalesInvoice[] = [
    {
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      dealerId: 'd1',
      date: '2026-11-24',
      dueDate: '2026-12-24',
      lines: [],
      subtotal: 1000000,
      discount: 0,
      totalAmount: 1000000,
      paidAmount: 600000,
      totalCogs: 700000,
      stockIssueRef: 'ISS-1',
      dispatchStatus: 'dispatched',
      status: 'posted',
    },
  ];
  const expenses: ExpenseRecord[] = [
    {
      id: 'exp-1',
      voucherNo: 'EXP-1',
      date: '2026-11-20',
      category: 'Factory Electricity (WAPDA)',
      description: 'Monthly WAPDA industrial bill',
      amount: 120000,
      paymentStatus: 'paid',
    },
  ];

  const pnl = computeProfitAndLoss({ invoices, runs: [], expenses });
  assert.equal(pnl.netSales, 1000000);
  assert.equal(pnl.totalCogs, 700000);
  assert.equal(pnl.grossProfit, 300000);
  assert.equal(pnl.grossMarginPct, 30);
  assert.equal(pnl.operatingExpenses, 120000);
  assert.equal(pnl.netProfit, 180000);
  assert.equal(
    pnl.directMaterialCogs +
      pnl.directWindingLaborCogs +
      pnl.directAssemblyLaborCogs +
      pnl.factoryWastageCogs,
    pnl.totalCogs
  );
});

test('getRolePermissions restricts wages and payroll totals for factory floor roles', () => {
  const owner = getRolePermissions('owner_admin');
  const supervisor = getRolePermissions('production_supervisor');
  const dispatch = getRolePermissions('dispatch_clerk');

  assert.equal(owner.canViewPayrollTotals, true);
  assert.equal(owner.canViewBankDetails, true);
  assert.equal(supervisor.canViewPayrollTotals, false);
  assert.equal(supervisor.canViewIndividualWages, false);
  assert.equal(supervisor.canApproveProduction, true);
  assert.equal(dispatch.canViewUnitCosts, false);
});
