import type { ErpSeedData } from './erp-seed';
import type { PieceRateRule, ProductionRun } from './erp-types';
import { checkDate } from './procurement';
import { operationList } from './work-lists';


export type PieceRateInput = Pick<PieceRateRule, 'operation' | 'modelCode' | 'ratePerGoodUnit' | 'effectiveFrom'>;

export function applyPieceRate(data: ErpSeedData, input: PieceRateInput, id: string, editId?: string): ErpSeedData {
  const existing = editId && data.pieceRates.find(rule => rule.id === editId);
  if (editId && !existing) throw new Error('This piece rate could not be found.');
  const operation = operationList(data).find(entry => entry.name === input.operation);
  if (!operation || (operation.status !== 'active' && (existing ? existing.operation : '') !== input.operation)) throw new Error('Choose a production operation.');
  const model = data.items.find(item => item.sku === input.modelCode);
  if (!model && (!existing || existing.modelCode !== input.modelCode)) throw new Error('Choose a model from the item catalog.');
  if (!(input.ratePerGoodUnit > 0) || !Number.isSafeInteger(Math.round(input.ratePerGoodUnit * 100)) ||
      Math.abs(input.ratePerGoodUnit * 100 - Math.round(input.ratePerGoodUnit * 100)) > 0.00001) {
    throw new Error('Enter a positive rate with up to two decimal places.');
  }
  checkDate(input.effectiveFrom);
  if (data.pieceRates.some(rule => rule.id !== editId && rule.operation === input.operation &&
      rule.modelCode === input.modelCode && rule.effectiveFrom === input.effectiveFrom)) {
    throw new Error('A rate already exists for this operation, model, and effective date.');
  }
  const rule: PieceRateRule = {
    ...input, id, modelName: model?.name ?? (existing ? existing.modelName : input.modelCode), status: 'active',
  };
  return { ...data, pieceRates: existing ? data.pieceRates.map(entry => entry.id === id ? rule : entry) : [rule, ...data.pieceRates] };
}

export function batchPieceRate(data: ErpSeedData, stage: ProductionRun['stage'], outputItemId: string, date: string, existing?: ProductionRun) {
  if (existing?.outputItemId === outputItemId && existing.pieceRate > 0) return existing.pieceRate;
  const modelCode = data.items.find(item => item.id === outputItemId)?.sku;
  // The crew is paid every active operation of the batch's stage, each at its rate in force on the batch date.
  let paise = 0;
  for (const operation of operationList(data).filter(entry => entry.stage === stage && entry.status === 'active')) {
    const rule = data.pieceRates.filter(rule => rule.modelCode === modelCode && rule.operation === operation.name && rule.effectiveFrom <= date)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
    if (rule?.status === 'active') paise += Math.round(rule.ratePerGoodUnit * 100);
  }
  return paise / 100;
}
