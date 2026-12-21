'use client';

import { useState } from 'react';
import { inputClass, Modal } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { IconAction } from '@/components/ui/IconAction';
import { RotateCcw, SlidersHorizontal } from '@/components/ui/icons';

const rowIconClass = 'text-fg-3 hover:bg-surface-3 hover:text-fg';
import { batchLaborCost } from '@/lib/cost-adjustments';
import { formatPKR } from '@/lib/erp-engine';
import { useErp } from '@/lib/erp-store';
import type { ProductionRun } from '@/lib/erp-types';

export function ProductionRateAdjustment({ run }: { run: ProductionRun }) {
  const { data, correctBatchRate } = useErp();
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const original = batchLaborCost(data, run);
  return <>
    <IconAction icon={SlidersHorizontal} label={`Adjust piece rate for ${run.batchNumber}`} hint="Adjust rate" className={rowIconClass}
      onClick={() => { setRate(String(original.rate)); setReason(''); setError(''); setOpen(true); }} />
    <Modal open={open} compact title="Adjust posted piece rate" subtitle={run.batchNumber} onClose={() => setOpen(false)}
      footer={<PrimaryButton type="button" disabled={!reason.trim() || !(Number(rate) > 0)} onClick={() => {
        const result = correctBatchRate(run.id, Number(rate), reason);
        if ('error' in result) setError(result.error);
        else setOpen(false);
      }}>Post cost adjustment</PrimaryButton>}>
      <label className="block mb-3">Revised PKR per accepted unit<input type="number" min="0.01" step="0.01" className={inputClass} value={rate} onChange={event => setRate(event.target.value)} /></label>
      <label className="block mb-3">Reason<textarea className={inputClass} value={reason} onChange={event => setReason(event.target.value)} /></label>
      <p className="text-sm">Labor adjustment for {run.goodQty} accepted units {formatPKR(Number(rate) * run.goodQty - original.total)}</p>
      {error && <p role="alert" className="mt-2 text-sm text-[var(--erp-danger)]">{error}</p>}
    </Modal>
  </>;
}

export function ReverseProductionButton({ run }: { run: ProductionRun }) {
  const { transitionProductionStatus } = useErp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  return <>
    <IconAction icon={RotateCcw} label={`Reverse batch ${run.batchNumber}`} hint="Reverse batch" className={rowIconClass}
      onClick={() => { setReason(''); setError(''); setOpen(true); }} />
    <Modal open={open} compact title="Reverse production batch" subtitle={run.batchNumber} onClose={() => setOpen(false)}
      footer={<PrimaryButton type="button" disabled={!reason.trim()} onClick={() => {
        const failure = transitionProductionStatus(run.id, 'reversed', reason);
        if (failure) setError(failure);
        else setOpen(false);
      }}>Post reversal</PrimaryButton>}>
      <label>Reason<textarea className={inputClass} value={reason} onChange={event => setReason(event.target.value)} /></label>
      {error && <p role="alert" className="mt-2 text-sm text-[var(--erp-danger)]">{error}</p>}
    </Modal>
  </>;
}
