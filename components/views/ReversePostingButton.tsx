'use client';

import { useState } from 'react';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import type { ReversalInput } from '@/lib/posting-reversals';
import { inputClass, Modal, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';

export function ReversePostingButton({ kind, reference }: Pick<ReversalInput, 'kind' | 'reference'>) {
  const { role, reverseDocument } = useErp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  if (role !== 'owner_admin' && role !== 'accounts_officer') return null;
  return <>
    <button type="button" className={secondaryBtnClass} onClick={() => { setError(''); setReason(''); setOpen(true); }}>Reverse</button>
    <Modal open={open} compact title="Reverse posting" subtitle={reference} onClose={() => setOpen(false)}
      footer={<button type="button" className={primaryBtnClass} disabled={!reason.trim()} onClick={() => {
        const result = reverseDocument({ kind, reference, reason, date: factoryDate() });
        if ('error' in result) setError(result.error);
        else setOpen(false);
      }}>Post reversal</button>}>
      <p className="mb-3 text-sm">A linked entry will reverse this document’s posted amounts.</p>
      <label>Reason<textarea className={inputClass} value={reason} onChange={event => setReason(event.target.value)} /></label>
      {error && <p role="alert" className="mt-2 text-sm text-[var(--erp-danger)]">{error}</p>}
    </Modal>
  </>;
}
