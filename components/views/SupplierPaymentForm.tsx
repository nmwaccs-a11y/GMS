'use client';

import { useState } from 'react';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { supplierInvoiceBalance } from '@/lib/party-ledger';
import { Card, inputClass, primaryBtnClass } from '@/components/ui/Primitives';
import { formatPKR } from '@/lib/erp-engine';

export function SupplierPaymentForm() {
  const { data, recordSupplierPayment } = useErp();
  const [error, setError] = useState('');
  const invoices = data.purchaseInvoices.map(invoice => ({ invoice, balance: supplierInvoiceBalance(data, invoice) })).filter(row => row.balance > 0);
  if (!invoices.length) return null;
  return <Card className="p-4"><form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const method = values.get('method') === 'Cash' ? 'Cash' : 'Bank Transfer';
    const result = recordSupplierPayment({ invoiceId: String(values.get('invoice')), amount: Number(values.get('amount')),
      method, date: String(values.get('date')) });
    if ('error' in result) setError(result.error);
    else { setError(''); form.reset(); }
  }}>
    <h2 className="font-semibold">Record supplier payment</h2>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label>Supplier invoice<select required name="invoice" className={inputClass} defaultValue=""><option value="">Choose an invoice</option>
        {invoices.map(({ invoice, balance }) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNumber} · {formatPKR(balance)}</option>)}
      </select></label>
      <label>Posting date<input required type="date" name="date" defaultValue={factoryDate()} max={factoryDate()} className={inputClass} /></label>
      <label>Amount<input required type="number" name="amount" min="0.01" step="0.01" className={inputClass} /></label>
      <label>Method<select name="method" className={inputClass}><option>Bank Transfer</option><option>Cash</option></select></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <button type="submit" className={primaryBtnClass}>Post supplier payment</button>
  </form></Card>;
}
