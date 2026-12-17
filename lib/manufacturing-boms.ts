import type { BomLine, BomRevision, CatalogItem, ProductionConsumptionLine } from './erp-types';
import { isWoundItem, itemKind, roundQuantity, validQuantity } from './item-master';
import { DEFAULT_PRODUCT_CATEGORIES, itemCategory } from './product-categories';
import type { ProductCategory } from './erp-types';

export function canBuildItem(item: CatalogItem, level: BomRevision['level']) {
  return item.status === 'active' && (level === 2 ? item.role === 'finished_good' :
    item.role === 'subassembly' && item.profile?.specs.supply !== 'Buy');
}

export function canUseComponent(item: CatalogItem, bom: Pick<BomRevision, 'parentItemId' | 'level'>, output?: CatalogItem) {
  if (item.status !== 'active' || item.id === bom.parentItemId || item.role === 'finished_good' ||
    item.role === 'recoverable_scrap') return false;
  if (bom.level === 1) return item.role === 'raw_material' && itemKind(item) !== 'packaging';
  if (itemKind(item) === 'wire') return false;
  const compatible = item.profile?.compatibleFanIds;
  return item.role !== 'subassembly' || !output || !compatible?.length || compatible.includes(output.id);
}

export function bomLineIssue(bom: BomRevision, line: BomLine, items: CatalogItem[]) {
  const item = items.find(candidate => candidate.id === line.componentItemId);
  if (!item || !canUseComponent(item, bom, items.find(candidate => candidate.id === bom.parentItemId))) {
    return 'Choose an active, compatible component from the item catalog.';
  }
  if (line.unit !== item.baseUnit || !validQuantity(line.qtyPerParent, item.baseUnit) || line.qtyPerParent <= 0) {
    return 'Enter a valid quantity in ' + item.baseUnit + ' for ' + item.name + '.';
  }
  if (!Number.isFinite(line.allowancePct) || line.allowancePct < 0 || line.allowancePct > 100) {
    return 'Enter an allowance between 0 and 100%.';
  }
  if (line.consumptionMode === 'measured_weight' && line.unit !== 'kg') return 'Measured weight requires a kg item.';
  if (itemKind(item) === 'wire' && line.consumptionMode !== 'measured_weight') return 'Winding wire requires measured consumption.';
  if (bom.lines.some(other => other.id !== line.id && other.componentItemId === line.componentItemId)) {
    return 'This item is already on the recipe. Combine quantities for the same SKU.';
  }
}

export function bomReleaseIssue(bom: BomRevision, items: CatalogItem[], revisions: BomRevision[] = [], date = bom.effectiveDate,
  categories: ProductCategory[] = DEFAULT_PRODUCT_CATEGORIES) {
  const output = items.find(item => item.id === bom.parentItemId);
  if (!output || !canBuildItem(output, bom.level)) return 'Choose an active manufactured item for this recipe.';
  if (!bom.lines.length) return 'Add at least one component before releasing this recipe.';
  for (const line of bom.lines) {
    const issue = bomLineIssue(bom, line, items);
    if (issue) return issue;
  }
  if (bom.level === 1 && isWoundItem(output) && !bom.lines.some(line =>
    items.some(item => item.id === line.componentItemId && itemKind(item) === 'wire'))) {
    return 'Add the actual winding wire SKU or SKUs before releasing this recipe.';
  }
  const category = bom.level === 2 ? itemCategory(output, categories) : undefined;
  if (bom.level === 2 && (category?.needsMotor ?? true) && !bom.lines.some(line =>
    items.some(item => item.id === line.componentItemId && item.role === 'subassembly'))) {
    return 'Add the motor or sub-assembly used by this ' + (category?.name.toLowerCase() ?? 'product') + '. Products in this category are set to have a motor.';
  }
  if (bom.level === 2) {
    const completeMotors = items.filter(item => item.profile?.subtype === 'complete_motor' &&
      bom.lines.some(line => line.componentItemId === item.id));
    for (const motor of completeMotors) {
      const motorBom = effectiveBom(revisions, motor.id, 1, date);
      const duplicate = items.find(item => bom.lines.some(line => line.componentItemId === item.id) &&
        motorBom?.lines.some(line => line.componentItemId === item.id) &&
        (['bearing', 'rotor', 'shaft', 'core'].includes(item.profile?.subtype ?? '') || /bearing|rotor|shaft|stator core/i.test(item.name)));
      if (duplicate) return duplicate.name + ' is already included in ' + motor.name + '. Check where this part is installed.';
    }
  }
}

export function effectiveBom(boms: BomRevision[], outputId: string, level: BomRevision['level'], date: string) {
  if (!boms.some(bom => bom.parentItemId === outputId && bom.level === level && bom.status === 'active')) return undefined;
  return boms.filter(bom => bom.parentItemId === outputId && bom.level === level &&
    bom.status !== 'draft' && bom.effectiveDate <= date)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
}

export function standardComponentQty(line: BomLine, outputQty: number) {
  return roundQuantity(line.qtyPerParent * outputQty, line.unit);
}

export type MaterialEntry = Pick<ProductionConsumptionLine, 'issuedQty' | 'returnedQty' | 'extraRejectedQty' | 'receiptRef'>;

export function buildConsumption(
  bom: BomRevision,
  goodQty: number,
  items: Record<string, CatalogItem>,
  entries: Record<string, MaterialEntry>,
): ProductionConsumptionLine[] {
  return bom.lines.map(line => {
    const entry = entries[line.componentItemId];
    const proposedQty = standardComponentQty(line, goodQty);
    const auto = line.consumptionMode === 'auto_backflush';
    const issuedQty = auto ? proposedQty : entry?.issuedQty;
    const returnedQty = auto ? 0 : entry?.returnedQty;
    return {
      itemId: line.componentItemId, proposedQty, issuedQty, returnedQty,
      actualQty: roundQuantity((issuedQty ?? 0) - (returnedQty ?? 0), line.unit),
      extraRejectedQty: auto ? entry?.extraRejectedQty ?? 0 : 0,
      receiptRef: entry?.receiptRef,
      unit: line.unit, unitCost: items[line.componentItemId]?.weightedAvgCost ?? 0,
    };
  });
}
