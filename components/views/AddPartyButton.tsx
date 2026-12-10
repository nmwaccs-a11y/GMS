'use client';

import { useState } from 'react';
import { inputClass, Modal, primaryBtnClass } from '@/components/ui/Primitives';
import { useErp } from '@/lib/erp-store';

export function AddPartyButton({ kind }: { kind: 'supplier' | 'customer' }) {
  const { createParty, role } = useErp();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  if (role !== 'owner_admin' && role !== 'accounts_officer') return null;
  return <>
    <button type="button" className={primaryBtnClass} onClick={() => { setError(''); setOpen(true); }}>Add {kind}</button>
    {open && <Modal open title={'Add ' + kind} onClose={() => setOpen(false)}>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const error = createParty(kind, { name: String(form.get('name')), city: String(form.get('city')), phone: String(form.get('phone')),
          termsOrLimit: Number(form.get('termsOrLimit')) });
        if (error) setError(error);
        else setOpen(false);
      }}>
        <label className="block">Name<input name="name" className={inputClass} required maxLength={120} /></label>
        <label className="block">City<input name="city" className={inputClass} maxLength={100} /></label>
        <label className="block">Phone<input name="phone" type="tel" className={inputClass} maxLength={50} /></label>
        <label className="block">{kind === 'supplier' ? 'Payment terms in days' : 'Credit limit in PKR'}
          <input name="termsOrLimit" type="number" min="0" step={kind === 'supplier' ? '1' : '0.01'} defaultValue={kind === 'supplier' ? 30 : 0} className={inputClass} required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className={primaryBtnClass}>Save {kind}</button>
      </form>
    </Modal>}
  </>;
}
