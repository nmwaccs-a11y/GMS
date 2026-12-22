'use client';

import { useState } from 'react';
import { DangerButton, PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { Card, Modal, inputClass } from '@/components/ui/Primitives';
import { demoDataBlocker, entriesAddedSinceDemo } from '@/lib/demo-data';
import { useErp } from '@/lib/erp-store';

/** Owner's controls in Factory setup to try the ERP with made-up records and take them out again. */
export function DummyDataCard() {
  const { data, loadDemoData, deleteDemoData, sharedLedger } = useErp();
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const loaded = data.demoData;
  const blocker = loaded ? undefined : demoDataBlocker(data);
  const own = confirming ? entriesAddedSinceDemo(data) : [];
  const close = () => { setConfirming(false); setTyped(''); setError(''); };

  return (
    <Card className="p-4 space-y-2">
      <h2 className="font-semibold">Dummy data</h2>
      <p className="text-[13px] text-fg-3">
        {loaded
          ? 'Dummy data was generated on ' + loaded.loadedOn + '. Delete it before you start entering real records.'
          : 'Fills the ERP with a month of made-up factory work (items, recipes, purchases, production, sales and payroll) so you can try it. Those records are named Demo.'}
        {sharedLedger ? ' Everyone on the team sees it.' : ''}
      </p>
      {loaded
        ? <SecondaryButton type="button" onClick={() => { setError(''); setConfirming(true); }}>Delete dummy data</SecondaryButton>
        : <PrimaryButton type="button" disabled={!!blocker} onClick={() => setError(loadDemoData() ?? '')}>Generate dummy data</PrimaryButton>}
      {blocker && <p className="text-[13px] text-fg-3">{blocker}</p>}
      {!confirming && error && <p role="alert" className="text-[13px] text-danger">{error}</p>}

      <Modal open={confirming} onClose={close} title="Delete dummy data?"
        footer={<div className="flex flex-wrap justify-end gap-2">
          <SecondaryButton type="button" onClick={close}>Cancel</SecondaryButton>
          <DangerButton type="button" saves disabled={own.length > 0 && typed !== 'DELETE'} onClick={() => {
            const problem = deleteDemoData();
            if (problem) { setError(problem); return; }
            close();
          }}>Delete dummy data</DangerButton>
        </div>}>
        <div className="space-y-3">
          <p className="text-[13px] leading-5 text-fg-3">All purchases, production, sales, payments and journals are removed, with the Demo items, parties and employees. Customers, suppliers, items and employees you added yourself are kept, with their balances and stock back at zero.</p>
          {own.length > 0 && <div className="space-y-2 text-[13px]">
            <p role="alert" className="text-danger">
              These were entered after the dummy data was generated and will be deleted too: {own.map(row => row.count + ' ' + row.label).join(', ')}.
            </p>
            <label className="block">Type DELETE to confirm
              <input className={inputClass} value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" />
            </label>
          </div>}
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        </div>
      </Modal>
    </Card>
  );
}
