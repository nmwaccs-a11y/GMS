'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, Circle } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { Modal } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion';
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
        <GlassAccordion variant="tiles" tint={1} className="w-full" defaultValue={WALKTHROUGH_STEPS.filter(s => !walkthrough[s.key]).slice(0, 1).map(s => s.key)}>
          {WALKTHROUGH_STEPS.map(s => {
            const done = walkthrough[s.key];
            return (
              <GlassAccordionItem key={s.key} value={s.key}>
                <GlassAccordionTrigger>
                  <span className="flex items-center gap-3">
                    {done ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-label="Done:" /> : <Circle className="size-5 shrink-0 opacity-50" aria-hidden="true" />}
                    {s.step}. {s.title}
                  </span>
                </GlassAccordionTrigger>
                <GlassAccordionContent>
                  <p>{s.detail}</p>
                  <PrimaryButton type="button" className="mt-3" onClick={() => { setWalkthroughOpen(false); navigate(s.section, s.subpage); }}>
                    {s.cta} <ArrowRight aria-hidden="true" />
                  </PrimaryButton>
                </GlassAccordionContent>
              </GlassAccordionItem>
            );
          })}
        </GlassAccordion>
      </Modal>

    </>
  );
}
