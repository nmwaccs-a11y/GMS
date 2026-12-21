'use client';

import { useState } from 'react';
import { useErp } from '@/lib/erp-store';
import { IconAction } from '@/components/ui/IconAction';
import { RotateCcw } from '@/components/ui/icons';
import { factoryDate } from '@/lib/procurement';
import type { ReversalInput } from '@/lib/posting-reversals';
import { inputClass, Modal, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';

/** `iconOnly` shows a small icon with a tooltip, for tight table rows. */
export function ReversePostingButton({ kind, reference, iconOnly = false }: Pick<ReversalInput, 'kind' | 'reference'> & { iconOnly?: boolean }) {
  const { role, reverseDocument } = useErp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  if (role !== 'owner_admin' && role !== 'accounts_officer') return null;
  return <>
    {iconOnly
      ? <IconAction icon={RotateCcw} label={'Reverse ' + reference} hint="Reverse" className="text-fg-3 hover:bg-danger-soft hover:text-danger"
        iconClassName="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-rotate-45" onClick={() => { setError(''); setReason(''); setOpen(true); }} />
      : <button type="button" className={secondaryBtnClass} onClick={() => { setError(''); setReason(''); setOpen(true); }}>Reverse</button>}
    <Modal open={open} compact title="Reverse posting" subtitle={reference} onClose={() => setOpen(false)}
      footer={<PrimaryButton type="button" disabled={!reason.trim()} onClick={() => {
        const result = reverseDocument({ kind, reference, reason, date: factoryDate() });
        if ('error' in result) setError(result.error);
        else setOpen(false);
      }}>Post reversal</PrimaryButton>}>
      <p className="mb-3 text-sm">A linked entry will reverse this document’s posted amounts.</p>
      <label>Reason<textarea className={inputClass} value={reason} onChange={event => setReason(event.target.value)} /></label>
      {error && <p role="alert" className="mt-2 text-sm text-[var(--erp-danger)]">{error}</p>}
    </Modal>
  </>;
}
