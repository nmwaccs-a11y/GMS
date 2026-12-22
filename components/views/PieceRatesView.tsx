'use client';

import { useId, useState, type FormEvent } from 'react';
import { Banknote, Layers3, Pencil, Plus } from '@/components/ui/icons';
import { Card, PageHeader, StatusLabel, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { canAddEmployee, formatPayRate } from '@/lib/employee-records';
import type { PieceRateRule } from '@/lib/erp-types';
import { operationList } from '@/lib/work-lists';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';
import { factoryDate } from '@/lib/procurement';

export function PieceRatesView() {
  const { data, role } = useErp();
  const canManage = canAddEmployee(role);
  const [form, setForm] = useState<{ rule?: PieceRateRule } | null>(null);
  const [operation, setOperation] = useState('');
  const rules = data.pieceRates.filter(rule => !operation || rule.operation === operation);

  return <div className="space-y-5">
    <PageHeader title="Piece rates" subtitle="Set the pay per accepted unit by operation, model, and effective date."
      actions={canManage && <PrimaryButton type="button" onClick={() => setForm({})}>
        <Plus className="size-4" aria-hidden="true" /> Add piece rate
      </PrimaryButton>} />
    <SearchableDropdown aria-label="Filter by operation" value={operation} onChange={setOperation} className="w-full sm:w-64"
      options={[{ value: '', label: 'All operations' }, ...operationList(data).map(entry => ({ value: entry.name, label: entry.name }))]} />
    <Card className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-[var(--field-surface-muted)] text-[var(--erp-chart-caption)]">
          <tr>{['Operation', 'Model', 'Rate per accepted unit', 'Effective from', 'Status'].map(label =>
            <th key={label} scope="col" className="whitespace-nowrap px-5 py-3 font-medium">{label}</th>)}
            {canManage && <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--erp-card-border)]">
          {rules.map(rule => <tr key={rule.id}>
            <th scope="row" className="whitespace-nowrap px-5 py-3 font-medium">{rule.operation}</th>
            <td className="min-w-40 px-5 py-3">{rule.modelName}
              <span className="block text-xs text-[var(--erp-chart-caption)]">{rule.modelCode}</span></td>
            <td className="whitespace-nowrap px-5 py-3 font-medium tabular-nums">{rule.ratePerGoodUnit > 0 ? formatPayRate(rule.ratePerGoodUnit) : '—'}</td>
            <td className="whitespace-nowrap px-5 py-3 tabular-nums">{rule.effectiveFrom}</td>
            <td className="whitespace-nowrap px-5 py-3"><StatusLabel status={rule.status === 'active' && rule.effectiveFrom > factoryDate() ? 'scheduled' : rule.status} /></td>
            {canManage && <td className="px-5 py-3"><div className="flex justify-end">
              <IconAction icon={Pencil} label={`Edit ${rule.operation} rate for ${rule.modelCode} from ${rule.effectiveFrom}`}
                hint="Edit piece rate" className="text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]" onClick={() => setForm({ rule })} />
            </div></td>}
          </tr>)}
          {!rules.length && <tr><td colSpan={canManage ? 6 : 5} className="p-6 text-center text-[var(--erp-chart-caption)]">No rates for this operation.</td></tr>}
        </tbody>
      </table>
    </Card>
    {form && canManage && <PieceRateDialog rule={form.rule} onClose={() => setForm(null)} />}
  </div>;
}

function PieceRateDialog({ rule, onClose }: { rule?: PieceRateRule; onClose: () => void }) {
  const { data, savePieceRate } = useErp();
  const id = useId();
  const [operation, setOperation] = useState<PieceRateRule['operation'] | ''>(rule?.operation ?? '');
  const [modelCode, setModelCode] = useState(rule?.modelCode ?? '');
  const [rate, setRate] = useState(rule?.ratePerGoodUnit ? String(rule.ratePerGoodUnit) : '');
  const [effectiveFrom, setEffectiveFrom] = useState(rule?.effectiveFrom ?? factoryDate());
  const [error, setError] = useState('');
  const operations = operationList(data);
  const stage = operations.find(entry => entry.name === operation)?.stage;
  const options = data.items.filter(item => item.sku === rule?.modelCode || (item.status === 'active' &&
    (stage === 'winding' ? item.role === 'subassembly' : stage === 'assembly' ? item.role === 'finished_good'
      : item.role === 'subassembly' || item.role === 'finished_good' || item.role === 'raw_material')))
    .map(item => ({ value: item.sku, label: item.name, detail: item.sku }));
  if (rule && !options.some(option => option.value === rule.modelCode)) {
    options.push({ value: rule.modelCode, label: rule.modelName, detail: rule.modelCode });
  }

  const selectedModel = options.find(option => option.value === modelCode);
  const relatedRates = data.pieceRates
    .filter(entry => entry.id !== rule?.id && entry.operation === operation && entry.modelCode === modelCode)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const prior = relatedRates.findLast(entry => entry.effectiveFrom < effectiveFrom);
  const next = relatedRates.find(entry => entry.effectiveFrom > effectiveFrom);
  const proposedRate = Number(rate);
  const validRate = Number.isFinite(proposedRate) && proposedRate > 0;
  const comparisonRate = rule ?? prior;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operation || !modelCode) { setError('Choose an operation and a model.'); return; }
    const result = savePieceRate({ operation, modelCode, ratePerGoodUnit: proposedRate, effectiveFrom }, rule?.id);
    if (result) setError(result.error);
    else onClose();
  }

  return <PayrollConfigDialog formId={id} title={rule ? 'Edit piece rate' : 'Add piece rate'}
    subtitle={rule ? rule.operation + ' · ' + rule.modelName : 'Set a model’s pay rate per accepted unit.'}
    saveLabel="Save piece rate" error={error} onClose={onClose} onSubmit={save}
    preview={<PayrollPreview title="Rate preview">
      <div className="rounded-lg border border-[var(--erp-card-border)] bg-white p-4 dark:bg-surface">
        <p className="text-xs text-[var(--erp-chart-caption)]">Pay per accepted unit</p>
        <p className="mt-1 break-words text-2xl font-semibold tabular-nums">{validRate ? formatPayRate(proposedRate) : '—'}</p>
        {comparisonRate && <p className="mt-1 text-xs text-[var(--erp-chart-caption)]">
          {rule ? 'Currently saved' : 'Previous effective rate'} · {comparisonRate.ratePerGoodUnit > 0
            ? formatPayRate(comparisonRate.ratePerGoodUnit) : 'Rate missing'}
        </p>}
      </div>
      <dl className="mt-2 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Operation">{operation || '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Model">{selectedModel?.label ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Effective from">{effectiveFrom || '—'}</PayrollPreviewRow>
        {next && <PayrollPreviewRow label="Next rate starts">{next.effectiveFrom}</PayrollPreviewRow>}
      </dl>
      {operation && <p className="mt-3 border-t border-[var(--erp-card-border)] pt-3 text-xs leading-relaxed text-[var(--erp-chart-caption)]">
        {stage === 'winding' || stage === 'assembly'
          ? 'This rate applies to new matching batches based on the batch date. Posted batches keep their recorded rate.'
          : 'This rate is available for this operation in the Piece Rates register.'}
      </p>}
    </PayrollPreview>}>
    <PayrollFormSection title="Operation and model" icon={Layers3}>
      <div className="space-y-1 text-sm font-medium">
        <label htmlFor="piece-rate-operation">Operation</label>
        <SearchableDropdown id="piece-rate-operation" value={operation} placeholder="Choose an operation"
          onChange={value => { setOperation(value as PieceRateRule['operation']); setModelCode(''); }}
          options={operations.filter(entry => entry.status === 'active' || entry.name === rule?.operation).map(entry => ({ value: entry.name, label: entry.name }))} />
      </div>
      <div className="space-y-1 text-sm font-medium">
        <label htmlFor="piece-rate-model">Model</label>
        <SearchableDropdown id="piece-rate-model" value={modelCode} placeholder={operation ? 'Choose a model' : 'Select an operation first'}
          disabled={!operation} onChange={setModelCode} options={options} />
      </div>
    </PayrollFormSection>
    <PayrollFormSection title="Rate and effective date" icon={Banknote}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Rate per accepted unit (PKR)
          <input type="number" min="0.01" step="0.01" name="rate" className={inputClass}
            value={rate} onChange={event => setRate(event.target.value)} required />
        </label>
        <label className="block space-y-1 text-sm font-medium">Effective from
          <DateField name="date" className={inputClass}
            value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} required />
        </label>
      </div>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
