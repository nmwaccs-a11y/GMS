'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, Circle } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { Modal, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import type { NavSectionId, SubPageId } from '@/lib/erp-types';

const WALKTHROUGH_STEPS: {
  key: keyof ReturnType<typeof useErp>['walkthrough'];
  step: number;
  title: string;
  detail: string;
  section: NavSectionId;
  subpage: SubPageId;
  cta: string;
}[] = [
  {
    key: 'itemCreated',
    step: 1,
    title: 'Create a copper wire item',
    detail: 'Add Enamelled Copper Wire 24 SWG in kg as a Raw Material with reorder level.',
    section: 'master_data',
    subpage: 'items',
    cta: 'Open items',
  },
  {
    key: 'bomLinked',
    step: 2,
    title: 'Add copper wire to the motor recipe',
    detail: 'Choose the winding recipe and add 0.48 kg of copper per motor.',
    section: 'master_data',
    subpage: 'boms',
    cta: 'Open product recipes',
  },
  {
    key: 'wireReceived',
    step: 3,
    title: 'Receive the copper delivery',
    detail: 'Use the sample delivery to add 198.5 kg of copper to stock.',
    section: 'purchasing',
    subpage: 'goods_receipts',
    cta: 'Receive materials',
  },
  {
    key: 'windingPosted',
    step: 4,
    title: 'Record a sub-assembly batch',
    detail: 'Record 98 accepted motors, 49.2 kg of copper used, and 0.9 kg of recovered scrap.',
    section: 'production',
    subpage: 'motor_winding',
    cta: 'Open Sub-assembly',
  },
  {
    key: 'assemblyPosted',
    step: 5,
    title: 'Record a final assembly batch',
    detail: 'Imran Assembly Line B assembles GMS Royal Deluxe 56" fans from wound motors & parts.',
    section: 'production',
    subpage: 'fan_assembly',
    cta: 'Open Final assembly',
  },
  {
    key: 'thekaReviewed',
    step: 6,
    title: 'Review Thursday piecework pay',
    detail: 'Check the crews’ accepted units and pay rates before approving their pay.',
    section: 'hr_payroll',
    subpage: 'thursday_theka',
    cta: 'Open Thursday payroll',
  },
  {
    key: 'dealerInvoiced',
    step: 7,
    title: 'Invoice a dealer',
    detail: 'Use the sample invoice to sell 80 fans and send the order to dispatch.',
    section: 'sales',
    subpage: 'sales_invoices',
    cta: 'Open Sales Invoices',
  },
  {
    key: 'pnlReviewed',
    step: 8,
    title: 'Review profit and costs',
    detail: 'See the cost of fans sold and how it affects profit.',
    section: 'reports',
    subpage: 'profit_loss',
    cta: 'Open Profit & Loss',
  },
];

export function SitemapWalkthroughModals() {
  const {
    walkthrough,
    walkthroughOpen,
    setWalkthroughOpen,
    navigate,
  } = useErp();

  const completed = Object.values(walkthrough).filter(Boolean).length;

  return (
    <>
      {/* Guided PKR Walkthrough Modal */}
      <Modal
        open={walkthroughOpen}
        onClose={() => setWalkthroughOpen(false)}
        title="Getting started"
        subtitle={`Follow a sample copper delivery from the item catalog through production, payroll, and sales. ${completed} of ${WALKTHROUGH_STEPS.length} steps complete.`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-2.5">
          {WALKTHROUGH_STEPS.map((s) => {
            const done = walkthrough[s.key];
            return (
              <div
                key={s.key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5 dark:border-line dark:bg-surface"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {done ? (
                    <CheckCircle2 className="w-5 h-5 text-[var(--erp-success)] shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-fg-4 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-fg dark:text-white">
                      {s.step}. {s.title}
                    </div>
                    <div className="mt-0.5 text-sm text-fg-2 dark:text-fg-3">
                      {s.detail}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWalkthroughOpen(false);
                    navigate(s.section, s.subpage);
                  }}
                  className={done ? secondaryBtnClass : primaryBtnClass}
                >
                  <span>{s.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </Modal>

    </>
  );
}
