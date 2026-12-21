'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { EntrySection, FieldError, Modal, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { Select } from '@/components/ui/Select';
import { IconAction } from '@/components/ui/IconAction';
import { Pencil, Plus } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { formatPKR } from '@/lib/erp-engine';
import type { CustomerType, Dealer, Supplier } from '@/lib/erp-types';
import { CUSTOMER_TYPES, PROVINCES, nextPartyCode, openingSettled, partyFieldError, partyOpening, type PartyKind } from '@/lib/party-master';

type Party = Dealer | Supplier;

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={'block min-w-0 space-y-1 text-sm font-medium' + (wide ? ' sm:col-span-2' : '')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

const grid = 'grid gap-x-3 gap-y-3.5 sm:grid-cols-2';

const COLLECTION_CHOICES = [0, 7, 15, 30, 45, 60];

/** How many days after each sales invoice the payment is collected; sets the invoice due date. */
function CollectionPeriodField({ initial }: { initial: number }) {
  const [days, setDays] = useState(String(initial));
  const value = Number(days);
  return <div className="min-w-0 space-y-1 text-sm font-medium sm:col-span-2">
    <label htmlFor="party-collection-days" className="block">Collect payment after</label>
    <div className="flex flex-wrap items-center gap-2">
      <span className="relative block w-32">
        <input id="party-collection-days" name="terms" type="number" min="0" max="365" step="1" value={days} onChange={event => setDays(event.target.value)}
          aria-describedby="party-collection-hint" className={inputClass + ' pr-12 tabular-nums'} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-normal text-fg-3">days</span>
      </span>
      <div role="group" aria-label="Common collection periods" className="flex flex-wrap gap-1.5">
        {COLLECTION_CHOICES.map(choice => <button key={choice} type="button" onClick={() => setDays(String(choice))} aria-pressed={value === choice}
          className={'h-8 rounded-full border px-3 text-xs font-medium tabular-nums transition-colors ' + (value === choice && days !== ''
            ? 'border-[var(--accent-fill)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-line text-fg-2 hover:bg-surface-2')}>
          {choice === 0 ? 'Cash' : choice + ' days'}</button>)}
      </div>
    </div>
    <span id="party-collection-hint" className="block text-xs font-normal text-fg-3">
      {days !== '' && Number.isSafeInteger(value) && value >= 0
        ? value === 0 ? 'Each sales invoice is due on its own date.' : 'Each sales invoice is due ' + value + (value === 1 ? ' day' : ' days') + ' after its date and shows on Payment collections until paid.'
        : 'Enter whole days from 0 to 365.'}
    </span>
  </div>;
}

/** Direction labels for an opening balance, from the factory's point of view. */
export function openingDirections(kind: PartyKind) {
  return kind === 'customer'
    ? [{ value: 'normal', label: 'Customer owes us' }, { value: 'advance', label: 'Customer paid us in advance' }]
    : [{ value: 'normal', label: 'We owe the supplier' }, { value: 'advance', label: 'We paid the supplier in advance' }];
}

export function canManageParties(role: string) {
  return role === 'owner_admin' || role === 'accounts_officer';
}

/** One form for adding and editing a customer or supplier, opening balance included. */
export function PartyFormDialog({ kind, party, onClose }: { kind: PartyKind; party?: Party; onClose: () => void }) {
  const { createParty, updateParty, data } = useErp();
  const [error, setError] = useState('');
  const customer = kind === 'customer';
  const dealer = customer ? party as Dealer | undefined : undefined;
  const supplier = customer ? undefined : party as Supplier | undefined;
  const parties = customer ? data.dealers : data.suppliers;
  const code = party?.code ?? nextPartyCode(kind, parties.map(entry => entry.code));
  const opening = party ? partyOpening(data, customer ? 'ar' : 'ap', party.id) : undefined;
  const locked = opening ? openingSettled(data, opening) : false;
  const today = factoryDate();
  const formId = (party ? 'edit-' : 'new-') + kind;
  const noun = customer ? 'customer' : 'supplier';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    for (const key of ['phone', 'mobile', 'email', 'ntn', 'strn', 'cnic', 'iban']) {
      const message = partyFieldError(key, value(key));
      if (message) { setError(message); return; }
    }
    const amount = Number(value('openingAmount') || 0);
    if (!Number.isFinite(amount) || amount < 0) { setError('Enter the opening balance as a positive amount and choose its type.'); return; }
    const signed = value('openingDirection') === 'advance' ? -amount : amount;
    const input = {
      name: value('name'), city: value('city'), phone: value('phone'), urduName: value('urduName'),
      contactPerson: value('contactPerson'), mobile: value('mobile'), email: value('email'), address: value('address'),
      province: value('province') || undefined, ntn: value('ntn'), strn: value('strn'), cnic: value('cnic'),
      status: value('status') === 'inactive' ? 'inactive' as const : 'active' as const, notes: value('notes'),
      paymentTermsDays: Number(value('terms') || 0),
      ...(customer
        ? { customerType: (value('customerType') || 'dealer') as CustomerType, creditLimit: Number(value('creditLimit') || 0), territory: value('territory') }
        : { specialty: value('specialty'), bankName: value('bankName'), bankAccountTitle: value('bankAccountTitle'), iban: value('iban') }),
      // When editing, an unchanged or locked opening balance is left alone.
      opening: locked ? undefined : party
        ? (opening || signed ? { amount: signed, date: value('openingDate') || opening?.date || today } : undefined)
        : (signed ? { amount: signed, date: value('openingDate') || today } : undefined),
    };
    const result = party ? updateParty(kind, party.id, input) : createParty(kind, input);
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open expandable maxWidth="max-w-3xl" onClose={onClose}
    title={party ? 'Edit ' + noun : 'Add ' + noun}
    subtitle={party ? code + ' · ' + party.name : 'Code ' + code + ' is assigned when you save.'}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
      <PrimaryButton type="submit" form={formId}>{party ? 'Save changes' : 'Save ' + noun}</PrimaryButton>
    </div>}>
    <form id={formId} key={party?.id ?? 'new'} className="space-y-4" onSubmit={submit} noValidate>
      {error && <FieldError message={error} />}
      <EntrySection title="Identity">
        <div className={grid}>
          <Field label={customer ? 'Customer code' : 'Supplier code'} hint={party ? 'Codes never change.' : 'Assigned automatically.'}>
            <p className="flex min-h-9 items-center rounded-lg bg-surface-2 px-2.5 font-mono text-[13px] font-semibold text-accent-ink">{code}</p>
          </Field>
          <Field label={customer ? 'Business / customer name *' : 'Supplier name *'}>
            <input name="name" defaultValue={party?.name} className={inputClass} required maxLength={120} autoComplete="organization" />
          </Field>
          {customer && <Field label="Name in Urdu" hint="Read out by the overdue voice reminders. Leave empty to use the English name.">
            <input name="urduName" defaultValue={party?.urduName} dir="rtl" lang="ur" placeholder="انڈس فینز" className={inputClass}
              style={{ fontFamily: "'GMS Urdu', var(--font-sans), sans-serif" }} maxLength={120} />
          </Field>}
          {customer
            ? <Field label="Customer type"><Select name="customerType" defaultValue={dealer?.customerType ?? 'dealer'}
                options={Object.entries(CUSTOMER_TYPES).map(([value, label]) => ({ value, label }))} /></Field>
            : <Field label="Materials supplied" hint="For example: copper wire, laminations, blades">
                <input name="specialty" defaultValue={supplier?.specialty} className={inputClass} maxLength={120} /></Field>}
          <Field label="Status"><Select name="status" defaultValue={party?.status ?? 'active'}
            options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></Field>
        </div>
      </EntrySection>

      <EntrySection title="Opening balance">
        {locked && opening ? <p className="rounded-lg bg-surface-2 px-3 py-2.5 text-sm">
          <span className="font-mono font-semibold">{opening.number}</span> · {opening.amount < 0 ? 'Advance' : 'Balance'} {formatPKR(Math.abs(opening.amount))} as of {opening.date}.
          <span className="mt-1 block text-xs text-fg-3">Payments are already applied to it, so it can no longer be changed here. Reverse those payments first to correct it.</span>
        </p> : <>
          <div className={grid}>
            <Field label="Amount (PKR)" hint={opening ? 'Change it to correct the balance, or clear it to remove it.' : 'Leave blank if nothing is owed either way.'}>
              <input name="openingAmount" type="number" min="0" step="0.01" inputMode="decimal" className={inputClass} placeholder="0.00"
                defaultValue={opening ? Math.abs(opening.amount) : undefined} />
            </Field>
            <Field label="Balance type">
              <Select name="openingDirection" defaultValue={opening && opening.amount < 0 ? 'advance' : 'normal'} options={openingDirections(kind)} />
            </Field>
            <Field label="Balance as of" hint="Usually the day before you started using the ERP.">
              <DateField name="openingDate" max={today} defaultValue={opening?.date ?? today} className={inputClass} />
            </Field>
            {opening && <Field label="Reference"><p className="flex min-h-9 items-center rounded-lg bg-surface-2 px-2.5 font-mono text-[13px]">{opening.number}</p></Field>}
          </div>
          <p className="text-xs text-fg-3">Posted to the books against Opening Customer &amp; Supplier Balances. It shows on statements and aging and can be paid like an invoice. Corrections are posted as a reversal, never deleted.</p>
        </>}
      </EntrySection>

      <EntrySection title="Contact">
        <div className={grid}>
          <Field label="Phone *"><input name="phone" defaultValue={party?.phone} type="tel" className={inputClass} required maxLength={20} placeholder="042-35712345" autoComplete="tel" /></Field>
          <Field label="City *"><input name="city" defaultValue={party?.city} className={inputClass} required maxLength={100} /></Field>
          <Field label="Contact person"><input name="contactPerson" defaultValue={party?.contactPerson} className={inputClass} maxLength={100} autoComplete="name" /></Field>
          <Field label="Mobile / WhatsApp"><input name="mobile" defaultValue={party?.mobile} type="tel" className={inputClass} maxLength={20} placeholder="0300-1234567" /></Field>
          <Field label="Email"><input name="email" defaultValue={party?.email} type="email" className={inputClass} maxLength={120} autoComplete="email" /></Field>
          <Field label="Province"><Select name="province" defaultValue={party?.province} placeholder="Choose a province" options={PROVINCES.map(value => ({ value, label: value }))} /></Field>
          <Field label="Address" wide><input name="address" defaultValue={party?.address} className={inputClass} maxLength={200} autoComplete="street-address" /></Field>
          {customer && <Field label="Sales territory" hint="Area or route this customer belongs to"><input name="territory" defaultValue={dealer?.territory} className={inputClass} maxLength={100} /></Field>}
        </div>
      </EntrySection>

      <EntrySection title={customer ? 'Credit and collection' : 'Payment terms'}>
        <div className={grid}>
          {customer && <Field label="Credit limit (PKR)"><input name="creditLimit" type="number" min="0" step="0.01" defaultValue={dealer?.creditLimit ?? 0} className={inputClass} /></Field>}
          {customer ? <CollectionPeriodField initial={party?.paymentTermsDays ?? 30} /> : <Field label="Payment terms (days)" hint="Days allowed before an invoice is due">
            <input name="terms" type="number" min="0" max="365" step="1" defaultValue={party?.paymentTermsDays ?? 30} className={inputClass} /></Field>}
        </div>
      </EntrySection>

      <EntrySection title="Tax registration (FBR)">
        <div className={grid}>
          <Field label="NTN" hint="7 digits and a check digit"><input name="ntn" defaultValue={party?.ntn} className={inputClass} inputMode="numeric" placeholder="1234567-8" maxLength={9} /></Field>
          <Field label="STRN (sales tax)" hint="13 digits, if registered for sales tax"><input name="strn" defaultValue={party?.strn} className={inputClass} inputMode="numeric" maxLength={17} /></Field>
          <Field label="CNIC" hint="For individuals without an NTN"><input name="cnic" defaultValue={party?.cnic} className={inputClass} inputMode="numeric" placeholder="35202-1234567-1" maxLength={15} /></Field>
        </div>
      </EntrySection>

      {!customer && <EntrySection title="Bank details">
        <div className={grid}>
          <Field label="Bank name"><input name="bankName" defaultValue={supplier?.bankName} className={inputClass} maxLength={100} /></Field>
          <Field label="Account title"><input name="bankAccountTitle" defaultValue={supplier?.bankAccountTitle} className={inputClass} maxLength={100} /></Field>
          <Field label="IBAN" wide hint="24 characters, starting with PK"><input name="iban" defaultValue={supplier?.iban} className={inputClass} maxLength={34} placeholder="PK36SCBL0000001123456702" /></Field>
        </div>
      </EntrySection>}

      <EntrySection title="Notes">
        <textarea name="notes" defaultValue={party?.notes} rows={2} className={inputClass} maxLength={500} />
      </EntrySection>
    </form>
  </Modal>;
}

export function AddPartyButton({ kind }: { kind: PartyKind }) {
  const { role } = useErp();
  const [open, setOpen] = useState(false);
  if (!canManageParties(role)) return null;
  return <>
    <PrimaryButton type="button" onClick={() => setOpen(true)}>
      <Plus className="size-4" aria-hidden="true" /> Add {kind}
    </PrimaryButton>
    {open && <PartyFormDialog kind={kind} onClose={() => setOpen(false)} />}
  </>;
}

/** Row action: opens the edit form for this customer or supplier (the register renders the dialog outside the table). */
export function EditPartyButton({ party, onEdit }: { party: Party; onEdit: () => void }) {
  return <IconAction icon={Pencil} label={'Edit ' + party.name} hint="Edit" onClick={onEdit} />;
}
