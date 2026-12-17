'use client';

import { PartyRegister } from './PartyRegister';

import { CustomerPaymentsView } from './CustomerPaymentsView';
import { PriceListsView } from './PriceListsView';

import { useMemo, useState } from 'react';
import {
  Truck,
} from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { formatPKR } from '@/lib/erp-engine';
import { invoiceBalance } from '@/lib/sales';
import { agedBalances, partyActivity } from '@/lib/party-ledger';
import { factoryDate } from '@/lib/procurement';
import { SalesWorkspace } from './SalesWorkspace';
import { DispatchNotesModal } from './DispatchNotesModal';
import {
  Card,
  PageHeader,
  StatusLabel,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';

export function SalesView() {
  const {
    data,
    route,
    navigate,
    advanceDispatchStatus,
  } = useErp();

  const dealersById = useMemo(
    () => Object.fromEntries(data.dealers.map((d) => [d.id, d])),
    [data.dealers]
  );

  // Dispatch inputs per row
  const [vehicleMap, setVehicleMap] = useState<Record<string, string>>({});
  const [biltyMap, setBiltyMap] = useState<Record<string, string>>({});
  const [openDispatchId, setOpenDispatchId] = useState<string | null>(null);

  // =========================================================================
  // SUBPAGE: CUSTOMERS & DEALERS
  // =========================================================================
  if (route.subpage === 'customers_dealers') return <PartyRegister kind="customer" />;
  if (route.subpage === 'price_lists') return <PriceListsView />;

  // =========================================================================
  // SUBPAGE: DISPATCH DESK
  // =========================================================================
  if (route.subpage === 'dispatch') {
    const openDispatch = data.dispatches.find(entry => entry.id === openDispatchId);
    const openInvoice = openDispatch && data.salesInvoices.find(entry => entry.invoiceNumber === openDispatch.invoiceNumber);
    const openVehicle = openDispatch ? vehicleMap[openDispatch.id] ?? (openDispatch.vehicleNumber === 'Pending Loading' ? '' : openDispatch.vehicleNumber) : '';
    const openReceipt = openDispatch ? biltyMap[openDispatch.id] ?? (openDispatch.biltyNumber === 'Pending Gate Pass' ? '' : openDispatch.biltyNumber) : '';
    const readyCount = data.dispatches.filter((d) => d.status === 'ready_to_ship' && !data.salesInvoices.some(invoice => invoice.invoiceNumber === d.invoiceNumber && invoice.voidedDate)).length;

    return (
      <div className="space-y-5">
        <PageHeader
          title="Dispatch"
          subtitle={`${readyCount} ${readyCount === 1 ? 'shipment is' : 'shipments are'} ready to leave the factory.`}
        />

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-surface-2 dark:bg-surface text-[11.5px] text-fg-3 border-b border-line dark:border-line">
                <tr>
                  <th className="py-3 px-5 font-medium">Dispatch number</th>
                  <th className="py-3 px-4 font-medium">Customer and invoice</th>
                  <th className="py-3 px-3 font-medium text-right">Units</th>
                  <th className="py-3 px-4 font-medium">Vehicle and transport receipt</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-line">
                {data.dispatches.filter(dsp => !data.salesInvoices.some(invoice => invoice.invoiceNumber === dsp.invoiceNumber && invoice.voidedDate)).map((dsp) => {
                  const dealer = dealersById[dsp.dealerId];
                  const invoice = data.salesInvoices.find(entry => entry.invoiceNumber === dsp.invoiceNumber);
                  const veh = vehicleMap[dsp.id] ?? (dsp.vehicleNumber === 'Pending Loading' ? '' : dsp.vehicleNumber);
                  const blt = biltyMap[dsp.id] ?? (dsp.biltyNumber === 'Pending Gate Pass' ? '' : dsp.biltyNumber);
                  return (
                    <tr key={dsp.id}>
                      <td className="py-3 px-5">
                        <div className="font-mono text-xs font-semibold">{dsp.dispatchNumber}</div>
                        <div className="text-[11px] text-fg-4">{dsp.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-fg dark:text-white text-xs">
                          {dealer?.name}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--accent-ink)]">
                          {dsp.invoiceNumber} · {dealer?.city}
                        </div>
                        {dsp.driverName && <div className="text-xs text-fg-2 dark:text-fg-3">Driver: {dsp.driverName}</div>}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-semibold text-xs">
                        {invoice?.lines.reduce((sum, line) => sum + line.qty, 0) ?? '—'}
                      </td>
                      <td className="py-3 px-4">
                        {dsp.status === 'ready_to_ship' ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              aria-label={`Vehicle for ${dsp.dispatchNumber}`}
                              placeholder="Vehicle (optional)"
                              value={veh}
                              onChange={(e) => setVehicleMap((m) => ({ ...m, [dsp.id]: e.target.value }))}
                              className="w-36 rounded-lg bg-surface-2 dark:bg-surface-2 border border-line dark:border-line px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              aria-label={`Transport receipt for ${dsp.dispatchNumber}`}
                              placeholder="Receipt (optional)"
                              value={blt}
                              onChange={(e) => setBiltyMap((m) => ({ ...m, [dsp.id]: e.target.value }))}
                              className="w-28 rounded-lg bg-surface-2 dark:bg-surface-2 border border-line dark:border-line px-2 py-1 text-xs font-mono"
                            />
                          </div>
                        ) : (
                          <div className="text-xs">
                            <div>{dsp.vehicleNumber && dsp.vehicleNumber !== 'Pending Loading' ? dsp.vehicleNumber : '—'}</div>
                            <div className="font-mono text-[11px] text-fg-4">{dsp.biltyNumber && dsp.biltyNumber !== 'Pending Gate Pass' ? dsp.biltyNumber : 'No transport receipt'}</div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={dsp.status} />
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {invoice && (
                            <button
                              type="button"
                              onClick={() => setOpenDispatchId(dsp.id)}
                              className={dsp.status === 'ready_to_ship' ? primaryBtnClass : secondaryBtnClass}
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>{dsp.status === 'ready_to_ship' ? 'Dispatch' : 'Dispatch note'}</span>
                            </button>
                          )}
                          {dsp.status === 'dispatched' && (
                            <button
                              type="button"
                              onClick={() => advanceDispatchStatus(dsp.id, veh, blt)}
                              className={secondaryBtnClass}
                            >
                              Confirm Delivered
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        {openDispatch && openInvoice && (
          <DispatchNotesModal
            invoice={openInvoice}
            onClose={() => setOpenDispatchId(null)}
            footer={openDispatch.status === 'ready_to_ship' ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    aria-label="Vehicle number"
                    placeholder="Vehicle number (optional)"
                    value={openVehicle}
                    onChange={(e) => setVehicleMap((m) => ({ ...m, [openDispatch.id]: e.target.value }))}
                    className={cn(inputClass, 'w-48')}
                  />
                  <input
                    type="text"
                    aria-label="Transport receipt number"
                    placeholder="Transport receipt (optional)"
                    value={openReceipt}
                    onChange={(e) => setBiltyMap((m) => ({ ...m, [openDispatch.id]: e.target.value }))}
                    className={cn(inputClass, 'w-52 font-mono')}
                  />
                </div>
                <button
                  type="button"
                  className={primaryBtnClass}
                  onClick={() => advanceDispatchStatus(openDispatch.id, openVehicle, openReceipt)}
                >
                  <Truck className="w-3.5 h-3.5" /> Mark dispatched
                </button>
              </div>
            ) : undefined}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  if (route.subpage === 'customer_receipts') return <CustomerPaymentsView />;

  return <SalesWorkspace />;
}
