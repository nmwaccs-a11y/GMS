'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { EntrySection, FieldError, Modal, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { Select } from '@/components/ui/Select';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { Plus } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { formatPKR } from '@/lib/erp-engine';
import type { CustomerType } from '@/lib/erp-types';
import { CUSTOMER_TYPES, PROVINCES, nextPartyCode, partyFieldError, partyOpening, type PartyKind } from '@/lib/party-master';

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={'block space-y-1 text-sm font-medium' + (wide ? ' sm:col-span-2' : '')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

const grid = 'grid gap-3 sm:grid-cols-2';

/** Direction labels for an opening balance, from the factory's point of view. */
export function openingDirections(kind: PartyKind) {
  return kind === 'customer'
    ? [{ value: 'normal', label: 'Customer owes us' }, { value: 'advance', label: 'Customer paid us in advance' }]
    : [{ value: 'normal', label: 'We owe the supplier' }, { value: 'advance', label: 'We paid the supplier in advance' }];
}

function OpeningFields({ kind }: { kind: PartyKind }) {
  const today = factoryDate();
  return <div className={grid}>
    <Field label="Opening balance (PKR)" hint="Leave blank if nothing is owed either way.">
      <input name="openingAmount" type="number" min="0" step="0.01" inputMode="decimal" className={inputClass} placeholder="0.00" />
    </Field>
    <Field label="Balance type">
      <Select name="openingDirection" defaultValue="normal" options={openingDirections(kind)} />
    </Field>
    <Field label="Balance as of" hint="Usually the day before you started using the ERP.">
      <input name="openingDate" type="date" max={today} defaultValue={today} className={inputClass} />
    </Field>
  </div>;
}

export function AddPartyButton({ kind }: { kind: PartyKind }) {
  const { createParty, role, data } = useErp();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  if (role !== 'owner_admin' && role !== 'accounts_officer') return null;
  const customer = kind === 'customer';
  const parties = customer ? data.dealers : data.suppliers;
  const code = nextPartyCode(kind, parties.map(party => party.code));
  const formId = 'new-' + kind;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    for (const key of ['phone', 'mobile', 'email', 'ntn', 'strn', 'cnic', 'iban']) {
      const message = partyFieldError(key, value(key));
      if (message) { setError(message); return; }
    }
    const openingAmount = Number(value('openingAmount') || 0);
    if (!Number.isFinite(openingAmount) || openingAmount < 0) { setError('Enter the opening balance as a positive amount and choose its type.'); return; }
    const result = createParty(kind, {
      name: value('name'), city: value('city'), phone: value('phone'),
      contactPerson: value('contactPerson'), mobile: value('mobile'), email: value('email'), address: value('address'),
      province: value('province') || undefined, ntn: value('ntn'), strn: value('strn'), cnic: value('cnic'),
      status: value('status') === 'inactive' ? 'inactive' : 'active', notes: value('notes'),
      paymentTermsDays: Number(value('terms') || 0),
      ...(customer
        ? { customerType: (value('customerType') || 'dealer') as CustomerType, creditLimit: Number(value('creditLimit') || 0), territory: value('territory') }
        : { specialty: value('specialty'), bankName: value('bankName'), bankAccountTitle: value('bankAccountTitle'), iban: value('iban') }),
      opening: openingAmount ? { amount: value('openingDirection') === 'advance' ? -openingAmount : openingAmount, date: value('openingDate') } : undefined,
    });
    if ('error' in result) setError(result.error);
    else setOpen(false);
  }

  return <>
    <button type="button" className={primaryBtnClass} onClick={() => { setError(''); setOpen(true); }}>
      <Plus className="size-4" aria-hidden="true" /> Add {kind}
    </button>
    {open && <Modal open expandable maxWidth="max-w-3xl" title={'Add ' + kind} subtitle={'Code ' + code + ' is assigned when you save.'} onClose={() => setOpen(false)}
      footer={<div className="flex justify-end gap-2">
        <button type="button" className={secondaryBtnClass} onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" form={formId} className={primaryBtnClass}>Save {kind}</button>
      </div>}>
      <form id={formId} className="space-y-4" onSubmit={submit} noValidate>
        {error && <FieldError message={error} />}
        <EntrySection title="Identity">
          <div className={grid}>
            <Field label={customer ? 'Customer code' : 'Supplier code'}>
              <p className="flex min-h-9 items-center rounded-lg bg-surface-2 px-2.5 font-mono text-[13px] font-semibold text-accent-ink">{code}</p>
            </Field>
            <Field label={customer ? 'Business / customer name *' : 'Supplier name *'}>
              <input name="name" className={inputClass} required maxLength={120} autoComplete="organization" />
            </Field>
            {customer
              ? <Field label="Customer type"><Select name="customerType" defaultValue="dealer"
                  options={Object.entries(CUSTOMER_TYPES).map(([value, label]) => ({ value, label }))} /></Field>
              : <Field label="Materials supplied" hint="For example: copper wire, laminations, blades">
                  <input name="specialty" className={inputClass} maxLength={120} /></Field>}
            <Field label="Status"><Select name="status" defaultValue="active"
              options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></Field>
          </div>
        </EntrySection>

        <EntrySection title="Contact">
          <div className={grid}>
            <Field label="Contact person"><input name="contactPerson" className={inputClass} maxLength={100} autoComplete="name" /></Field>
            <Field label="Phone *"><input name="phone" type="tel" className={inputClass} required maxLength={20} placeholder="042-35712345" autoComplete="tel" /></Field>
            <Field label="Mobile / WhatsApp"><input name="mobile" type="tel" className={inputClass} maxLength={20} placeholder="0300-1234567" /></Field>
            <Field label="Email"><input name="email" type="email" className={inputClass} maxLength={120} autoComplete="email" /></Field>
            <Field label="Address" wide><input name="address" className={inputClass} maxLength={200} autoComplete="street-address" /></Field>
            <Field label="City *"><input name="city" className={inputClass} required maxLength={100} /></Field>
            <Field label="Province"><Select name="province" placeholder="Choose a province" options={PROVINCES.map(value => ({ value, label: value }))} /></Field>
            {customer && <Field label="Sales territory" hint="Area or route this customer belongs to"><input name="territory" className={inputClass} maxLength={100} /></Field>}
          </div>
        </EntrySection>

        <EntrySection title="Tax registration (FBR)">
          <div className={grid}>
            <Field label="NTN" hint="7 digits and a check digit"><input name="ntn" className={inputClass} inputMode="numeric" placeholder="1234567-8" maxLength={9} /></Field>
            <Field label="STRN (sales tax)" hint="13 digits, if registered for sales tax"><input name="strn" className={inputClass} inputMode="numeric" maxLength={17} /></Field>
            <Field label="CNIC" hint="For individuals without an NTN"><input name="cnic" className={inputClass} inputMode="numeric" placeholder="35202-1234567-1" maxLength={15} /></Field>
          </div>
        </EntrySection>

        <EntrySection title={customer ? 'Credit terms' : 'Payment terms'}>
          <div className={grid}>
            {customer && <Field label="Credit limit (PKR)"><input name="creditLimit" type="number" min="0" step="0.01" defaultValue={0} className={inputClass} /></Field>}
            <Field label="Payment terms (days)" hint="Days allowed before an invoice is due">
              <input name="terms" type="number" min="0" max="365" step="1" defaultValue={customer ? 30 : 30} className={inputClass} /></Field>
          </div>
        </EntrySection>

        {!customer && <EntrySection title="Bank details">
          <div className={grid}>
            <Field label="Bank name"><input name="bankName" className={inputClass} maxLength={100} /></Field>
            <Field label="Account title"><input name="bankAccountTitle" className={inputClass} maxLength={100} /></Field>
            <Field label="IBAN" wide hint="24 characters, starting with PK"><input name="iban" className={inputClass} maxLength={34} placeholder="PK36SCBL0000001123456702" /></Field>
          </div>
        </EntrySection>}

        <EntrySection title="Opening balance">
          <OpeningFields kind={kind} />
          <p className="text-xs text-fg-3">Posted to the books with its own OB number, against the Opening Customer &amp; Supplier Balances account. It appears on statements and aging, and can be paid like an invoice.</p>
        </EntrySection>

        <EntrySection title="Notes">
          <textarea name="notes" rows={2} className={inputClass} maxLength={500} />
        </EntrySection>
      </form>
    </Modal>}
  </>;
}

/** Adds an opening balance to an existing customer or supplier that does not have one yet. */
export function OpeningBalanceButton({ kind }: { kind: PartyKind }) {
  const { data, role, postOpeningBalance } = useErp();
  const [open, setOpen] = useState(false);
  const [partyId, setPartyId] = useState('');
  const [error, setError] = useState('');
  if (role !== 'owner_admin' && role !== 'accounts_officer') return null;
  const side = kind === 'customer' ? 'ar' : 'ap';
  const parties = (kind === 'customer' ? data.dealers : data.suppliers).filter(party => !partyOpening(data, side, party.id));
  const formId = 'opening-' + kind;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get('openingAmount') || 0);
    if (!partyId) { setError('Choose a ' + kind + '.'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { setError('Enter the opening balance amount.'); return; }
    const result = postOpeningBalance({ side, partyId, date: String(form.get('openingDate')),
      amount: form.get('openingDirection') === 'advance' ? -amount : amount });
    if ('error' in result) setError(result.error);
    else setOpen(false);
  }

  return <>
    <button type="button" className={secondaryBtnClass} disabled={!parties.length}
      title={parties.length ? undefined : 'Every ' + kind + ' already has an opening balance'}
      onClick={() => { setError(''); setPartyId(''); setOpen(true); }}>Add opening balance</button>
    {open && <Modal open title={'Opening balance for a ' + kind} subtitle="For amounts carried in from before the ERP." onClose={() => setOpen(false)}
      footer={<div className="flex justify-end gap-2">
        <button type="button" className={secondaryBtnClass} onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" form={formId} className={primaryBtnClass}>Post opening balance</button>
      </div>}>
      <form id={formId} className="space-y-4" onSubmit={submit} noValidate>
        {error && <FieldError message={error} />}
        <div className="space-y-1">
          <label htmlFor={formId + '-party'} className="block text-sm font-medium">{kind === 'customer' ? 'Customer' : 'Supplier'}</label>
          <SearchableDropdown id={formId + '-party'} value={partyId} onChange={setPartyId} placeholder={'Choose a ' + kind}
            options={parties.map(party => ({ value: party.id, label: party.name, detail: party.code + ' · ' + party.city }))} />
        </div>
        <OpeningFields kind={kind} />
      </form>
    </Modal>}
  </>;
}

export function OpeningBalanceNote({ amount }: { amount: number }) {
  return <span className="text-xs text-fg-3">{amount < 0 ? 'Advance ' : 'Opening '}{formatPKR(Math.abs(amount))}</span>;
}
