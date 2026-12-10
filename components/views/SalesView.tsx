'use client';

import { AddPartyButton } from './AddPartyButton';

import { CustomerPaymentsView } from './CustomerPaymentsView';

import { useMemo, useState } from 'react';
import {
  Truck,
} from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import { formatPKR } from '@/lib/erp-engine';
import { invoiceBalance } from '@/lib/sales';
import { agedBalances, partyActivity } from '@/lib/party-ledger';
import { factoryDate } from '@/lib/procurement';
import { SalesWorkspace } from './SalesWorkspace';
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

  // =========================================================================
  // SUBPAGE: CUSTOMERS & DEALERS
  // =========================================================================
  if (route.subpage === 'customers_dealers') {
    const dealers = route.selectedId ? data.dealers.filter((dealer) => dealer.id === route.selectedId) : data.dealers;
    const activity = partyActivity(data, 'ar');
    const today = factoryDate();
    return (
      <div className="space-y-5">
        <PageHeader
          title="Customers & dealers"
          subtitle="Find dealers, their credit limits, and how much they still owe."
          actions={
            <button
              type="button"
              onClick={() => navigate('sales', 'sales_invoices')}
              className={primaryBtnClass}
            >
              Open sales invoices
            </button>
          }
        />

        <AddPartyButton kind="customer" />
        {route.selectedId && (
          <button type="button" className={secondaryBtnClass} onClick={() => navigate('sales', 'customers_dealers')}>
            Show all dealers
          </button>
        )}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Dealer</th>
                  <th className="py-3 px-4 font-medium">Territory</th>
                  <th className="py-3 px-4 font-medium text-right">Credit Limit</th>
                  <th className="py-3 px-4 font-medium text-right">Balance due</th>
                  <th className="py-3 px-5 font-medium text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {dealers.map((d) => {
                  const aging = agedBalances(data.salesInvoices.filter(invoice => invoice.dealerId === d.id && invoice.status === 'posted'), activity.get(d.id) ?? [], today);
                  const overdue = aging.upTo30 + aging.over30;
                  return (
                  <tr key={d.id}>
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{d.code}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#111114] dark:text-white">{d.name}</div>
                      <div className="text-[11px] text-[#8A8A96]">
                        {d.city} · {d.phone}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                      {d.territory}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {formatPKR(d.creditLimit)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                      {formatPKR(aging.total)}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-xs">
                      {overdue > 0 ? (
                        <span className="text-[var(--erp-danger)] font-semibold">
                          {formatPKR(overdue)}
                        </span>
                      ) : (
                        <span className="text-[var(--erp-success)]">Current</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE: DISPATCH DESK
  // =========================================================================
  if (route.subpage === 'dispatch') {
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
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Dispatch number</th>
                  <th className="py-3 px-4 font-medium">Customer and invoice</th>
                  <th className="py-3 px-3 font-medium text-right">Fans</th>
                  <th className="py-3 px-4 font-medium">Vehicle and transport receipt</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {data.dispatches.filter(dsp => !data.salesInvoices.some(invoice => invoice.invoiceNumber === dsp.invoiceNumber && invoice.voidedDate)).map((dsp) => {
                  const dealer = dealersById[dsp.dealerId];
                  const invoice = data.salesInvoices.find(entry => entry.invoiceNumber === dsp.invoiceNumber);
                  const veh = vehicleMap[dsp.id] ?? (dsp.vehicleNumber === 'Pending Loading' ? '' : dsp.vehicleNumber);
                  const blt = biltyMap[dsp.id] ?? (dsp.biltyNumber === 'Pending Gate Pass' ? '' : dsp.biltyNumber);
                  return (
                    <tr key={dsp.id}>
                      <td className="py-3 px-5">
                        <div className="font-mono text-xs font-semibold">{dsp.dispatchNumber}</div>
                        <div className="text-[11px] text-[#8A8A96]">{dsp.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#111114] dark:text-white text-xs">
                          {dealer?.name}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--accent-ink)]">
                          {dsp.invoiceNumber} · {dealer?.city}
                        </div>
                        {dsp.driverName && <div className="text-xs text-[#52525B] dark:text-[#A1A1AA]">Driver: {dsp.driverName}</div>}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-xs">
                        {invoice?.lines.reduce((sum, line) => sum + line.qty, 0) ?? '—'}
                      </td>
                      <td className="py-3 px-4">
                        {dsp.status === 'ready_to_ship' ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              aria-label={`Vehicle for ${dsp.dispatchNumber}`}
                              placeholder="Vehicle number"
                              value={veh}
                              onChange={(e) => setVehicleMap((m) => ({ ...m, [dsp.id]: e.target.value }))}
                              className="w-36 rounded-lg bg-[#F8F8FA] dark:bg-[#1B1D26] border border-[#E4E4E9] dark:border-[#2C2F3C] px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              aria-label={`Transport receipt for ${dsp.dispatchNumber}`}
                              placeholder="Receipt number"
                              value={blt}
                              onChange={(e) => setBiltyMap((m) => ({ ...m, [dsp.id]: e.target.value }))}
                              className="w-28 rounded-lg bg-[#F8F8FA] dark:bg-[#1B1D26] border border-[#E4E4E9] dark:border-[#2C2F3C] px-2 py-1 text-xs font-mono"
                            />
                          </div>
                        ) : (
                          <div className="text-xs">
                            <div>{dsp.vehicleNumber}</div>
                            <div className="font-mono text-[11px] text-[#8A8A96]">{dsp.biltyNumber}</div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={dsp.status} />
                      </td>
                      <td className="py-3 px-5 text-right">
                        {dsp.status === 'ready_to_ship' && (
                          <button
                            type="button"
                            onClick={() => advanceDispatchStatus(dsp.id, veh, blt)}
                            className={primaryBtnClass}
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Mark Dispatched</span>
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
                        {dsp.status === 'delivered' && (
                          <span className="text-xs text-[#8A8A96]">Completed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  if (route.subpage === 'customer_receipts') return <CustomerPaymentsView />;

  return <SalesWorkspace />;
}
