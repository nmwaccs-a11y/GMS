'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Card, EmptyState, FieldError, Modal, StatusLabel, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useAuth } from '@/lib/auth';
import { callStaffApi, supabase } from '@/lib/supabase-browser';
import type { Tables } from '@/lib/database.types';
import type { UserRole } from '@/lib/erp-types';
import { cn } from '@/lib/utils';
import { BusyLabel, ListSkeleton } from '@/components/ui/Loading';

type Member = Tables<'staff'>;

export const ROLE_OPTIONS: { value: UserRole; label: string; detail: string }[] = [
  { value: 'owner_admin', label: 'Owner / Admin', detail: 'Everything, including team and closing' },
  { value: 'accounts_officer', label: 'Accounts Officer', detail: 'Finance, payroll, sales and purchasing' },
  { value: 'production_supervisor', label: 'Production Supervisor', detail: 'Production, stock and recipes' },
  { value: 'dispatch_clerk', label: 'Dispatch & Store Clerk', detail: 'Store, dispatch and deliveries' },
];
const roleLabel = (role: string) => ROLE_OPTIONS.find(option => option.value === role)?.label ?? role;

/** A readable temporary password the owner can pass on: no look-alike characters. */
function makePassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const values = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(values, value => letters[value % letters.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[12.5px] font-medium text-fg-2">{label}</span>
      {children}
      {hint && <span className="block text-xs text-fg-3">{hint}</span>}
    </label>
  );
}

function PasswordField({ value, onChange, label, hint }: { value: string; onChange: (value: string) => void; label: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <input className={cn(inputClass, 'font-mono')} value={value} onChange={event => { onChange(event.target.value); setCopied(false); }}
          autoComplete="new-password" spellCheck={false} />
        <button type="button" className={secondaryBtnClass} onClick={() => { onChange(makePassword()); setCopied(false); }}>Generate</button>
        <button type="button" className={secondaryBtnClass} disabled={!value} aria-label="Copy password"
          onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true))}>
          <Copy aria-hidden="true" /> <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </Field>
  );
}

export function TeamMembers() {
  const { profile } = useAuth();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase().from('staff').select('*').order('created_at');
    if (error) { setLoadError(error.message); return; }
    setLoadError('');
    setMembers(data);
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function done(message: string) {
    setNotice(message);
    void load();
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">Team members</h2>
          <p className="mt-0.5 text-[13px] text-fg-3">People who can sign in to this ERP, and the role each one works as.</p>
        </div>
        <button type="button" className={primaryBtnClass} onClick={() => { setNotice(''); setAdding(true); }}><Plus aria-hidden="true" /> Add user</button>
      </div>
      {notice && <p role="status" className="border-b border-line bg-success-soft px-5 py-2.5 text-[13px] text-success">{notice}</p>}
      {loadError ? <p role="alert" className="px-5 py-6 text-[13px] text-danger">Could not load the team: {loadError}</p>
        : !members ? <ListSkeleton rows={3} label="Loading team…" />
          : !members.length ? <EmptyState title="No team members yet" description="Add the people who should sign in." />
            : <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3">
                  <tr>
                    <th className="px-5 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium">Access</th>
                    <th className="px-5 py-3 text-right font-medium"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {members.map(member => {
                    const isMe = member.user_id === profile?.userId;
                    return (
                      <tr key={member.user_id}>
                        <td className="px-5 py-3 font-semibold">{member.full_name}{isMe && <span className="ml-1.5 text-xs font-normal text-fg-3">(you)</span>}</td>
                        <td className="max-w-64 truncate px-4 py-3 text-fg-2">{member.email}</td>
                        <td className="whitespace-nowrap px-4 py-3">{roleLabel(member.role)}</td>
                        <td className="px-4 py-3">{member.active ? <StatusLabel status="active" /> : <StatusLabel status="inactive" label="Turned off" />}</td>
                        <td className="whitespace-nowrap px-5 py-2 text-right">
                          <button type="button" aria-label={`Edit ${member.full_name}`} title="Edit"
                            className="inline-grid size-8 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-surface-3 hover:text-fg"
                            onClick={() => { setNotice(''); setEditing(member); }}><Pencil className="size-4" aria-hidden="true" /></button>
                          {!isMe && <button type="button" aria-label={`Remove ${member.full_name}`} title="Remove"
                            className="inline-grid size-8 place-items-center rounded-lg text-fg-3 transition-colors hover:bg-danger-soft hover:text-danger"
                            onClick={() => { setNotice(''); setRemoving(member); }}><Trash2 className="size-4" aria-hidden="true" /></button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>}
      {adding && <AddMemberDialog onClose={() => setAdding(false)} onDone={message => { setAdding(false); done(message); }} />}
      {editing && <EditMemberDialog member={editing} isMe={editing.user_id === profile?.userId}
        onClose={() => setEditing(null)} onDone={message => { setEditing(null); done(message); }} />}
      {removing && <RemoveMemberDialog member={removing}
        onClose={() => setRemoving(null)} onDone={message => { setRemoving(null); done(message); }} />}
    </Card>
  );
}

function AddMemberDialog({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('accounts_officer');
  const [password, setPassword] = useState(makePassword);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await callStaffApi('/api/staff', { method: 'POST', body: { fullName, email, role, password } });
      onDone(`${fullName.trim()} can now sign in with ${email.trim()} and the password you set.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The user could not be added.');
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Add user" subtitle="They sign in with this email and password. Give them the password yourself."
      footer={<div className="flex justify-end gap-2">
        <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
        <button type="submit" form="add-member" className={primaryBtnClass} disabled={busy}><BusyLabel busy={busy} idle="Add user" working="Adding…" /></button>
      </div>}>
      <form id="add-member" onSubmit={submit} className="space-y-3.5">
        <Field label="Full name"><input className={inputClass} value={fullName} onChange={event => setFullName(event.target.value)} required /></Field>
        <Field label="Email"><input className={inputClass} type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="off" required /></Field>
        <Field label="Role">
          <SearchableDropdown aria-label="Role" value={role} onChange={value => setRole(value as UserRole)} options={ROLE_OPTIONS} />
        </Field>
        <PasswordField label="Temporary password" value={password} onChange={setPassword} hint="At least 8 characters. Copy it before you add the user." />
        <FieldError message={error} />
      </form>
    </Modal>
  );
}

function EditMemberDialog({ member, isMe, onClose, onDone }: { member: Member; isMe: boolean; onClose: () => void; onDone: (message: string) => void }) {
  const [fullName, setFullName] = useState(member.full_name);
  const [role, setRole] = useState<UserRole>(member.role);
  const [active, setActive] = useState(member.active);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { refreshProfile } = useAuth();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const body: Record<string, unknown> = {};
    if (fullName.trim() !== member.full_name) body.fullName = fullName;
    if (role !== member.role) body.role = role;
    if (active !== member.active) body.active = active;
    if (password) body.password = password;
    if (!Object.keys(body).length) { onClose(); return; }
    setBusy(true);
    setError('');
    try {
      await callStaffApi(`/api/staff/${member.user_id}`, { method: 'PATCH', body });
      if (isMe) await refreshProfile();
      onDone(password ? `Saved. ${fullName.trim()}'s new password works from their next sign-in.` : `Saved ${fullName.trim()}.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The changes could not be saved.');
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Edit ${member.full_name}`} subtitle={member.email}
      footer={<div className="flex justify-end gap-2">
        <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
        <button type="submit" form="edit-member" className={primaryBtnClass} disabled={busy}><BusyLabel busy={busy} idle="Save changes" working="Saving…" /></button>
      </div>}>
      <form id="edit-member" onSubmit={submit} className="space-y-3.5">
        <Field label="Full name"><input className={inputClass} value={fullName} onChange={event => setFullName(event.target.value)} required /></Field>
        <Field label="Role" hint={isMe ? 'You cannot change your own role.' : undefined}>
          <SearchableDropdown aria-label="Role" value={role} disabled={isMe} onChange={value => setRole(value as UserRole)} options={ROLE_OPTIONS} />
        </Field>
        <label className={cn('flex items-start gap-2.5 rounded-lg border border-line px-3 py-2.5', isMe && 'opacity-60')}>
          <input type="checkbox" className="mt-0.5" checked={active} disabled={isMe} onChange={event => setActive(event.target.checked)} />
          <span>
            <span className="block text-[13px] font-medium">Can sign in</span>
            <span className="block text-xs text-fg-3">Turn this off to block their login without deleting them.</span>
          </span>
        </label>
        <PasswordField label="Reset password" value={password} onChange={setPassword} hint="Leave empty to keep their current password." />
        <FieldError message={error} />
      </form>
    </Modal>
  );
}

function RemoveMemberDialog({ member, onClose, onDone }: { member: Member; onClose: () => void; onDone: (message: string) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await callStaffApi(`/api/staff/${member.user_id}`, { method: 'DELETE' });
      onDone(`Removed ${member.full_name}. They can no longer sign in.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The user could not be removed.');
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Remove ${member.full_name}?`} subtitle="Their login is deleted. To only block them for now, edit them and turn off Can sign in."
      footer={<div className="flex justify-end gap-2">
        <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
        <button type="button" className={cn(primaryBtnClass, 'bg-danger enabled:hover:bg-danger')} disabled={busy} onClick={remove}><BusyLabel busy={busy} idle="Remove user" working="Removing…" /></button>
      </div>}>
      <p className="text-[13px] text-fg-2">{member.email} · {roleLabel(member.role)}</p>
      <FieldError message={error} />
    </Modal>
  );
}
