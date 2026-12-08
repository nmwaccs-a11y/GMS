'use client';

import React, { useState } from 'react';
import { CheckCircle2, Lock, RotateCcw } from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import type { UserRole } from '@/lib/erp-types';
import {
  Card,
  Modal,
  PageHeader,
  StatusLabel,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';

export function SettingsView() {
  const { data, route, role, setRole, resetDemoData, saveFactoryDetails } = useErp();
  const details = data.factoryDetails ?? DEFAULT_FACTORY_DETAILS;

  const [plantName, setPlantName] = useState(details.name);
  const [plantAddress, setPlantAddress] = useState(details.address);
  const [copperTol, setCopperTol] = useState(details.copperTolerance);
  const [savedNotice, setSavedNotice] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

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
          subtitle="See what each role can view and which actions it can approve."
        />
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Thursday Payroll Totals</th>
                  <th className="py-3 px-4 font-medium">Wages &amp; Bank IBAN</th>
                  <th className="py-3 px-4 font-medium">Production Posting</th>
                  <th className="py-3 px-4 font-medium">COGS &amp; P&amp;L</th>
                  <th className="py-3 px-5 font-medium text-right">Preview As</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-5 font-semibold text-[#111114] dark:text-white">{r.name}</td>
                    <td className="py-3 px-4 text-xs">{r.payrollTotals}</td>
                    <td className="py-3 px-4 text-xs">
                      {r.wagesBank === 'Masked' ? (
                        <span className="inline-flex items-center gap-1 text-[#71717A]">
                          <Lock className="w-3 h-3" /> Masked
                        </span>
                      ) : (
                        <span className="text-[var(--erp-success)] font-medium">Visible</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">{r.prodApprove}</td>
                    <td className="py-3 px-4 text-xs">{r.cogsPnl}</td>
                    <td className="py-3 px-5 text-right">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  if (route.subpage === 'approval_rules') {
    const rules = [
      {
        workflow: 'Motor Winding & Fan Assembly Posting',
        gate: 'Production Supervisor or Owner sign-off required before stock and Thursday Theka accrual post.',
        state: 'active',
      },
      {
        workflow: 'BOM Revision Activation',
        gate: 'Only one active revision per motor/fan model; activating archives previous revision automatically.',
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
        <Card className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
          {rules.map((r) => (
            <div key={r.workflow} className="p-5 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#111114] dark:text-white">{r.workflow}</div>
                <div className="text-xs text-[#71717A] mt-0.5">{r.gate}</div>
              </div>
              <StatusLabel status={r.state} label="Enforced" />
            </div>
          ))}
        </Card>
      </div>
    );
  }

  if (route.subpage === 'accounting_periods') {
    const periods = [
      { name: 'September 2026', range: '2026-09-01 – 2026-09-30', status: 'inactive', label: 'Closed' },
      { name: 'October 2026', range: '2026-10-01 – 2026-10-31', status: 'inactive', label: 'Closed' },
      { name: 'November 2026', range: '2026-11-01 – 2026-11-30', status: 'active', label: 'Open (Current)' },
      { name: 'December 2026', range: '2026-12-01 – 2026-12-31', status: 'draft', label: 'Upcoming' },
    ];
    return (
      <div className="space-y-5">
        <PageHeader
          title="Accounting Periods"
          subtitle="Check which months are open for recording transactions."
        />
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Period</th>
                  <th className="py-3 px-4 font-medium">Date Range</th>
                  <th className="py-3 px-5 font-medium">Posting Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {periods.map((p) => (
                  <tr key={p.name}>
                    <td className="py-3 px-5 font-semibold">{p.name}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#71717A]">{p.range}</td>
                    <td className="py-3 px-5">
                      <StatusLabel status={p.status} label={p.label} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Factory Setup"
        subtitle="Review factory details, Thursday payroll settings, and sample data."
        actions={
          <button type="button" onClick={() => setResetOpen(true)} className={secondaryBtnClass}>
            <RotateCcw className="w-4 h-4" />
            <span>Reset demo data</span>
          </button>
        }
      />

      <Card className="p-6 max-w-2xl space-y-4">
        <div>
          <label htmlFor="fs-name" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
            Factory Legal Name
          </label>
          <input
            id="fs-name"
            type="text"
            value={plantName}
            onChange={(e) => {
              setPlantName(e.target.value);
              setSavedNotice(false);
            }}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="fs-addr" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
            Plant Address
          </label>
          <input
            id="fs-addr"
            type="text"
            value={plantAddress}
            onChange={(e) => {
              setPlantAddress(e.target.value);
              setSavedNotice(false);
            }}
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <div className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">Base Currency</div>
            <div className="px-3 py-2 rounded-xl bg-[#F4F4F6] dark:bg-[#1D1F28] font-mono text-xs font-semibold">
              PKR (Pakistani Rupee)
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">Default Theka Cycle</div>
            <div className="px-3 py-2 rounded-xl bg-[#F4F4F6] dark:bg-[#1D1F28] text-xs font-semibold">
              Thu – Wed (Pay Thu)
            </div>
          </div>
          <div>
            <label htmlFor="fs-tol" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
              Copper Tolerance (%)
            </label>
            <input
              id="fs-tol"
              type="number"
              step="0.5"
              value={copperTol}
              onChange={(e) => {
                setCopperTol(e.target.value);
                setSavedNotice(false);
              }}
              className={inputClass}
            />
          </div>
        </div>
        <div className="flex items-center justify-between pt-2">
          {savedNotice ? (
            <span role="status" className="text-sm text-[var(--erp-success)] flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-4 h-4" /> Saved on this browser
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => {
              saveFactoryDetails({ name: plantName.trim(), address: plantAddress.trim(), copperTolerance: copperTol });
              setSavedNotice(true);
            }}
            disabled={!plantName.trim()}
            className={primaryBtnClass}
          >
            Save factory details
          </button>
        </div>
      </Card>
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset demo data?" subtitle="This restores the original sample data and removes changes saved in this browser.">
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryBtnClass} onClick={() => setResetOpen(false)}>Keep my changes</button>
          <button type="button" className={primaryBtnClass} onClick={() => {
            resetDemoData();
            setPlantName(DEFAULT_FACTORY_DETAILS.name);
            setPlantAddress(DEFAULT_FACTORY_DETAILS.address);
            setCopperTol(DEFAULT_FACTORY_DETAILS.copperTolerance);
            setSavedNotice(false);
            setResetOpen(false);
          }}>Reset demo data</button>
        </div>
      </Modal>
    </div>
  );
}
