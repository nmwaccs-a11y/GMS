'use client';

import { useSaved } from '@/components/ui/saved';
import React, { useState } from 'react';
import { CheckCircle2, Lock, RotateCcw } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { useAuth } from '@/lib/auth';
import { TeamMembers } from './TeamMembers';
import { ChangeHistoryView } from './ChangeHistoryView';
import { DummyDataCard } from './DummyDataCard';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import type { UserRole } from '@/lib/erp-types';
import {
  Card,
  Modal,
  PageHeader,
  StatusLabel,
  inputClass,
} from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { GlassActionButton, GlassSlideToConfirm } from '@/components/liquid-glass';
import { GlassDateReel } from '@/components/liquid-glass/glass-date-reel';
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog';
import { factoryDate, shiftDate } from '@/lib/procurement';

export function SettingsView() {
  const { data, route, role, setRole, resetDemoData, saveFactoryDetails, closeAccountingThrough,
    clearLedger, restoreClearedLedger, hasClearedLedgerBackup, sharedLedger, importBrowserLedger, browserLedgerAvailable } = useErp();
  const [importOpen, setImportOpen] = useState(false);
  const auth = useAuth();
  const details = data.factoryDetails ?? DEFAULT_FACTORY_DETAILS;

  const [plantName, setPlantName] = useState(details.name);
  const [plantAddress, setPlantAddress] = useState(details.address);
  const [copperTol, setCopperTol] = useState(details.copperTolerance);
  const [closeError, setCloseError] = useState('');
  const [saved, showSaved] = useSaved();
  const [resetOpen, setResetOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [ledgerError, setLedgerError] = useState('');

  if (route.subpage === 'users_roles') {
    const roles: {
      id: UserRole;
      name: string;
      payrollTotals: string;
      wagesBank: string;
      prodApprove: string;
      cogsPnl: string;
    }[] = [
      {
        id: 'owner_admin',
        name: 'Owner / Admin',
        payrollTotals: 'Full Access & Approve',
        wagesBank: 'Visible',
        prodApprove: 'Approve & Reverse',
        cogsPnl: 'Full P&L & GL',
      },
      {
        id: 'accounts_officer',
        name: 'Accounts Officer',
        payrollTotals: 'View & Disburse',
        wagesBank: 'Visible',
        prodApprove: 'View Only',
        cogsPnl: 'Full P&L, COGS & AR',
      },
      {
        id: 'production_supervisor',
        name: 'Production Supervisor',
        payrollTotals: 'Hidden',
        wagesBank: 'Masked',
        prodApprove: 'Approve & Post',
        cogsPnl: 'Hidden',
      },
      {
        id: 'dispatch_clerk',
        name: 'Dispatch & Store Clerk',
        payrollTotals: 'Hidden',
        wagesBank: 'Masked',
        prodApprove: 'View Only',
        cogsPnl: 'Hidden',
      },
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          title="Users & permissions"
          subtitle={auth.enabled
            ? 'Add the people who sign in, choose their role, and see what each role can do.'
            : 'See what each role can view and which actions it can approve.'}
        />
        {auth.enabled && role === 'owner_admin' && <TeamMembers />}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-surface-2 dark:bg-surface text-[11.5px] text-fg-3 border-b border-line">
                <tr>
                  <th className="py-3 px-5 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Thursday Payroll Totals</th>
                  <th className="py-3 px-4 font-medium">Wages &amp; Bank IBAN</th>
                  <th className="py-3 px-4 font-medium">Production Posting</th>
                  <th className="py-3 px-4 font-medium">COGS &amp; P&amp;L</th>
                  {!auth.enabled && <th className="py-3 px-5 font-medium text-right">Preview As</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-line">
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-5 font-semibold text-fg dark:text-white">{r.name}</td>
                    <td className="py-3 px-4 text-xs">{r.payrollTotals}</td>
                    <td className="py-3 px-4 text-xs">
                      {r.wagesBank === 'Masked' ? (
                        <span className="inline-flex items-center gap-1 text-fg-3">
                          <Lock className="w-3 h-3" /> Masked
                        </span>
                      ) : (
                        <span className="text-[var(--erp-success)] font-medium">Visible</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">{r.prodApprove}</td>
                    <td className="py-3 px-4 text-xs">{r.cogsPnl}</td>
                    {!auth.enabled && <td className="py-3 px-5 text-right">
                      {role === r.id ? (
                        <StatusLabel status="active" label="Active View" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRole(r.id)}
                          className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                        >
                          Switch Role →
                        </button>
                      )}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  if (route.subpage === 'change_history') return <ChangeHistoryView />;

  if (route.subpage === 'approval_rules') {
    const rules = [
      {
        workflow: 'Sub-assembly & Final Assembly Posting',
        gate: 'Production Supervisor or Owner sign-off required before stock and Thursday Theka accrual post.',
        state: 'active',
      },
      {
        workflow: 'BOM Revision Activation',
        gate: 'Only one active revision per sub-assembly or product; activating archives previous revision automatically.',
        state: 'active',
      },
      {
        workflow: 'Thursday Theka Payroll Approval vs Disbursement',
        gate: 'Owner approves verified Thu–Wed totals after resolving missing rates & disputed counts; Accounts executes Cash/Bank payout.',
        state: 'active',
      },
      {
        workflow: 'Copper Variance Threshold',
        gate: 'Batches exceeding +2.5% copper weight variance flag for floor audit.',
        state: 'active',
      },
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          title="Approval rules"
          subtitle="See who must approve production batches and Thursday payroll."
        />
        <Card className="divide-y divide-line dark:divide-line">
          {rules.map((r) => (
            <div key={r.workflow} className="p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-fg dark:text-white">{r.workflow}</div>
                <div className="text-xs text-fg-3 mt-0.5">{r.gate}</div>
              </div>
              <StatusLabel status={r.state} label="Enforced" />
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (route.subpage === 'accounting_periods') {
    return <div className="space-y-5">
      <PageHeader title="Accounting periods" subtitle={data.accountingClosedThrough ? 'Closed through ' + data.accountingClosedThrough : 'All accounting dates are open'} />
      {role === 'owner_admin' && <Card className="p-5"><form className="space-y-3 max-w-lg" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const failure = closeAccountingThrough(String(values.get('date')), String(values.get('reason')));
        setCloseError(failure ?? '');
        if (!failure) showSaved();
      }}>
        <div className="space-y-2"><span id="close-through" className="block">Close through</span>
          <GlassDateReel mode="date" intro={false} name="date" aria-labelledby="close-through" locale="en-GB" required
            defaultValue={shiftDate(factoryDate().slice(0, 8) + '01', -1)} max={shiftDate(factoryDate(), -1)} /></div>
        <label className="block">Reason <textarea name="reason" className={inputClass} required /></label>
        <PrimaryButton type="submit" saved={saved}>Close accounting</PrimaryButton>
        {closeError && <p role="alert">{closeError}</p>}
      </form></Card>}
      {(data.accountingCloses ?? []).map(entry => <Card key={entry.at} className="p-4"><strong>{entry.date}</strong> · {entry.reason}</Card>)}
    </div>;

  }

  function showDefaults() {
    setPlantName(DEFAULT_FACTORY_DETAILS.name);
    setPlantAddress(DEFAULT_FACTORY_DETAILS.address);
    setCopperTol(DEFAULT_FACTORY_DETAILS.copperTolerance);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Factory setup"
        subtitle={sharedLedger ? 'Review factory details and Thursday payroll settings.' : 'Review factory details, Thursday payroll settings, and sample data.'}
        actions={sharedLedger ? undefined :
          <SecondaryButton type="button" onClick={() => setResetOpen(true)}>
            <RotateCcw className="w-4 h-4" />
            <span>Reset demo data</span>
          </SecondaryButton>
        }
      />

      {role === 'owner_admin' && <DummyDataCard />}

      {role === 'owner_admin' && <Card className="p-4 space-y-2">
        <h2 className="font-semibold">Ledger data</h2>
        {hasClearedLedgerBackup
          ? <SecondaryButton type="button" onClick={() => setLedgerError(restoreClearedLedger() ?? '')}>Restore previous ledger</SecondaryButton>
          : <SecondaryButton type="button" onClick={() => { setLedgerError(''); setClearOpen(true); }}>Start with an empty ledger</SecondaryButton>}
        {sharedLedger && browserLedgerAvailable && <div className="border-t border-line pt-3">
          <p className="mb-2 text-[13px] text-fg-3">This browser still has records saved before sign-in was set up. Copy them into the shared ledger to keep them.</p>
          <SecondaryButton type="button" onClick={() => { setLedgerError(''); setImportOpen(true); }}>Import records from this browser</SecondaryButton>
        </div>}
        {!clearOpen && !importOpen && ledgerError && <p role="alert">{ledgerError}</p>}
      </Card>}
      <ConfirmLedger open={importOpen} onOpenChange={setImportOpen} title="Import this browser's records?" cancel="Cancel" error={ledgerError}
        description="The shared ledger is replaced by the records saved in this browser. Everyone on the team will see them, and every change is kept in the change history."
        slide="Slide to import records" onConfirm={() => {
          const error = importBrowserLedger();
          if (error) { setLedgerError(error); throw new Error(error); }
        }} />

      <Card className="p-6 max-w-2xl space-y-4">
        <div>
          <label htmlFor="fs-name" className="block text-xs font-medium text-fg-2  mb-1">
            Factory Legal Name
          </label>
          <input
            id="fs-name"
            type="text"
            value={plantName}
            onChange={(e) => {
              setPlantName(e.target.value);
            }}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="fs-addr" className="block text-xs font-medium text-fg-2  mb-1">
            Plant Address
          </label>
          <input
            id="fs-addr"
            type="text"
            value={plantAddress}
            onChange={(e) => {
              setPlantAddress(e.target.value);
            }}
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <div className="text-xs font-medium text-fg-2  mb-1">Base Currency</div>
            <div className="px-3 py-2 rounded-xl bg-surface-3 dark:bg-surface-2 font-mono text-xs font-semibold">
              PKR (Pakistani Rupee)
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-fg-2  mb-1">Default Theka Cycle</div>
            <div className="px-3 py-2 rounded-xl bg-surface-3 dark:bg-surface-2 text-xs font-semibold">
              Thu – Wed (Pay Thu)
            </div>
          </div>
          <div>
            <label htmlFor="fs-tol" className="block text-xs font-medium text-fg-2  mb-1">
              Copper Tolerance (%)
            </label>
            <input
              id="fs-tol"
              type="number"
              step="0.5"
              value={copperTol}
              onChange={(e) => {
                setCopperTol(e.target.value);
              }}
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex items-center justify-between pt-2">
          <span />
          <PrimaryButton type="button" saved={saved} disabled={!plantName.trim()} onClick={() => {
            saveFactoryDetails({ name: plantName.trim(), address: plantAddress.trim(), copperTolerance: copperTol });
            showSaved();
          }}>Save factory details</PrimaryButton>
        </div>
      </Card>
      <ConfirmLedger open={clearOpen} onOpenChange={setClearOpen} title="Start with an empty ledger?" cancel="Cancel" error={ledgerError}
        description="Clear transactions, items, recipes, parties, and personnel from the active ledger. Keep a restorable copy in this browser."
        slide="Slide to clear the ledger" onConfirm={() => {
          const error = clearLedger();
          if (error) { setLedgerError(error); throw new Error(error); }
          showDefaults();
        }} />
      <ConfirmLedger open={resetOpen} onOpenChange={setResetOpen} title="Reset demo data?" cancel="Keep my changes"
        description="This restores the original sample data and removes changes saved in this browser."
        slide="Slide to reset demo data" onConfirm={() => { resetDemoData(); showDefaults(); }} />
    </div>
  );
}

/** A decision about the whole ledger: read it, then slide to go ahead. */
function ConfirmLedger({ open, onOpenChange, title, description, cancel, slide, error, onConfirm }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description: string; cancel: string; slide: string; error?: string; onConfirm: () => void;
}) {
  return <GlassDialog alert open={open} onOpenChange={onOpenChange}>
    <GlassDialogContent className="w-[min(25rem,calc(100vw-2rem))]!">
      <GlassDialogTitle>{title}</GlassDialogTitle>
      <GlassDialogDescription>{description}</GlassDialogDescription>
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <GlassSlideToConfirm size="md" fillClassName="bg-danger text-white" successLabel="Done" errorLabel="Not done, slide to retry"
        onConfirm={() => { onConfirm(); window.setTimeout(() => onOpenChange(false), 700); }}>{slide}</GlassSlideToConfirm>
      <GlassDialogFooter><GlassDialogClose>{cancel}</GlassDialogClose></GlassDialogFooter>
    </GlassDialogContent>
  </GlassDialog>;
}
