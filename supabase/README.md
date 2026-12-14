# GMS Fans ERP — database schema (Supabase / Postgres 17)

The eight migrations in `supabase/migrations/` are applied to the Supabase project. Generated
TypeScript types for the schema are in `lib/database.types.ts`. The app still runs on browser
`localStorage`; nothing reads this database yet (see "Moving the app onto the database").

| File | Contents |
| --- | --- |
| `…0100_foundation` | `private` schema, `uuid_v7()`, enums, `company_settings`, `staff` (users ↔ role), role helpers, gap-free document numbering |
| `…0200_master_data` | chart of accounts, items, BOMs, customers, suppliers, opening balances, shifts, crews, employees (+ private pay details), piece rates |
| `…0300_purchasing` | purchase orders + lines, goods receipts + lines, supplier bills (+ receipts covered), purchase returns |
| `…0400_production` | winding/assembly runs, material consumption, scrap |
| `…0500_inventory_ledger` | stock movements (append-only), cost adjustments |
| `…0600_sales` | sales orders, invoices + lines, price notes, returns, dispatches, customer receipts, refunds, parchis + settlements |
| `…0700_payroll_finance` | attendance, leave, theka pay lines/splits/exceptions, period close, journal entries + lines, payment vouchers, audit log, balance views, chart-of-accounts seed |
| `…0800_security` | row-level security and grants for every table |

## Design decisions

**One source of truth: the ledgers.** The app keeps cached totals on records (`onHand`,
`weightedAvgCost`, `outstandingBalance`, `payableBalance`, `paidAmount`, account `balance`). Those
are the numbers that drift (see the findings below). In the database they are not columns. They are
computed from two append-only ledgers:
- `journal_lines`: money.
- `stock_movements`: quantity and cost.

The views below expose the derived figures:
- `account_balances`, `customer_balances`, `supplier_balances`
- `item_stock`
- `sales_invoice_balances`, `purchase_invoice_balances`
- `purchase_order_line_progress`
- `expenses`

All views use `security_invoker`, so they obey the same access rules as their tables.

**Integrity enforced by the database, not just the UI:**
- Every journal entry must balance (debits = credits, at least two lines). The check runs at COMMIT, so a header and its lines can be written in one transaction. `post_journal_entry()` does this in a single call.
- Ledgers cannot be edited or deleted, by anyone. A correction is a reversing entry (`reverses_entry_id` / `reverses_movement_id`, each unique so nothing is reversed twice).
- Nothing can be posted on or before the closed-through date (`accounting_closes`).
- Document numbers (`INV-2026-001`…) come from `next_document_number()`. It is row-locked, so two users never get the same number, and it is rolled back with a failed posting, so there are no gaps.
- The constraints the app only checked in forms are now database rules:
  - A production batch can be paid in theka only once.
  - A supplier bill reference can't be entered twice.
  - Only one BOM per product can be active.
  - An invoice can't list the same item twice.
  - Receipts target exactly one invoice, opening balance or paper reference.
  - Dispatch status is derived from its dates.
  - Formats are checked for NTN, STRN, CNIC and IBAN.

**Speed:**
- Primary keys are time-ordered UUIDv7. They can be made on the client (offline/optimistic saves), yet insert in order like a sequence. Random UUIDs scatter writes across the index.
- `journal_lines` keeps a copy of the entry date and party, filled in by a trigger. Covering indexes (`account_code, entry_date INCLUDE (debit, credit)`, the same per customer and per supplier) answer statements and balances from the index alone, with no join.
- `stock_movements` stores signed quantity and value as generated columns. On-hand is a plain `SUM` over the covering index `(item_id, movement_date) INCLUDE (signed_qty, signed_value_paise)`.
- Every foreign key has an index. Partial indexes cover the hot filters: open runs, unpaid theka, open parchis, pending leave, undelivered dispatches.
- The chart of accounts uses the account code as its key, so every journal line refers to a 4-character code rather than a 16-byte UUID.
- Money is `numeric(14,2)` (exact). Inventory cost splits are integer paise, as in `lib/inventory-cost.ts`.

**Normalised where the app duplicated data:**
- Crews are one table instead of `crewId`/`crewName` copied onto every record.
- Attendance is one row per employee per day instead of a nested map.
- Bill ↔ receipt links and theka line ↔ batch links are junction tables.
- Sales invoice lines don't repeat COGS; it's the value of the linked stock movement.
- Account names are not copied onto journal lines.

## Access control

Anonymous visitors get nothing. A signed-in Supabase user needs an active row in `public.staff`, and
that row's role decides access, mirroring `getRolePermissions()`:

| | Reads | Writes |
| --- | --- | --- |
| Owner | everything | everything; the only role that deletes, closes periods, manages staff |
| Accounts officer | everything | finance, payroll, master data, purchasing, sales |
| Production supervisor | master data, purchasing, production, stock & costs, attendance | items/BOMs, purchasing (not bills), production, attendance |
| Dispatch clerk | master data, sales documents, dispatch, attendance — **not** costs, ledger, payroll or bank details | customers, sales orders/invoices/returns, dispatch |

Wage, CNIC and bank details live in `employee_private`, so floor roles can see the employee list
without them. Policies call the role helpers as `(select private.has_role(...))`. Postgres then
evaluates them once per query rather than once per row, as Supabase's RLS performance guide recommends.

**First user:** sign up in Supabase Auth, then in the SQL editor run:
`insert into public.staff (user_id, full_name, role) values ('<auth user id>', 'Your name', 'owner_admin');`

## What the check found in the current app

Run against the app's built-in data (`createInitialSeedData`):

1. **The books don't balance.** Debit balances exceed credit balances by **PKR 752,810**. The account balances are typed-in figures, not the sum of the journals. For example, Revenue shows 4,328,000 but its journals total 1,341,000, and Cash shows 685,000 with no journal behind it. Nothing posts the opening position.
2. **Raw-material stock doesn't match the ledger.** Account 1210 is 1,882,400 but the items' value is 1,975,500 (a gap of 93,100).
3. **On-hand quantities don't match stock movements** for 4 items. For example, the copper wire shows 112.5 kg on hand but its movements net to −58.2 kg. There are no opening-stock movements.
4. **An invoice is marked paid with no receipt.** INV-2026-307 shows PKR 227,000 paid, but no customer receipt exists.
5. **There is no real login.** Anyone using the app can switch themselves to "Owner admin" from the role menu. The role checks are display-only, and all data is in that one browser's storage, readable and editable by anyone on the machine.
6. **Data lives in one browser only.** Clearing the browser loses it, and two people can't work on the same books.

The database design fixes 1–4 by deriving every balance from the ledgers. Opening positions must be
loaded as journal entries (accounts 3090/3091) and `opening_balance` stock movements. It fixes 5–6
with Supabase Auth plus the access rules above.

## Sign-in and team management (connected)

The app signs people in with Supabase Auth, and the owner manages the team inside the ERP
(Settings → Users & permissions). Nobody needs to open the Supabase dashboard to add users.

- `app/api/setup` creates the first owner, once, and only for the email in `ERP_OWNER_EMAIL`.
- `app/api/staff` and `app/api/staff/[userId]` let an active owner add users, change their name or
  role, turn their login off or on (an Auth ban), reset their password, or remove them.
- These routes use `SUPABASE_SECRET_KEY` on the server only. Migration `..._000900_staff_management`
  adds `staff.email` and a trigger that always keeps at least one active owner.
- Without the `NEXT_PUBLIC_SUPABASE_*` variables (local development) the app runs in demo mode with
  the role switcher.

Vercel variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`SUPABASE_SECRET_KEY` (server-only, never `NEXT_PUBLIC_`), `ERP_OWNER_EMAIL`.

## Live ledger (connected)

Every record the ERP keeps is now stored in Supabase and shared by all signed-in users
(migration `..._001000_erp_live_records`).

- `erp_records` holds one row per record: `(collection, record_key)` with the record as `jsonb`
  and a `position` so lists keep their order. Plain values (factory details, closing dates) are rows in
  the `_settings` collection. Deleted records stay as tombstones so other browsers learn of the delete.
- `commit_erp_changes(base, changes)` is the only way to write. It applies one business action's
  changes atomically and only if `base` is still the latest revision (`erp_revision`), so two users
  cannot overwrite each other's balances: the later save is refused and that browser reloads.
- `erp_record_history` gets a row for every insert, update and delete, with the user, role, time and
  the record before and after. It is append-only; the owner reads it in Settings → Change history.
- `erp_snapshot(since)` returns the records changed after a revision. Browsers hear about new
  revisions through Realtime on `erp_revision` (and poll every 20 seconds as a fallback).
- App side: `lib/erp-sync.ts` turns the ledger into row changes and back; `lib/erp-live.ts` saves,
  retries while offline and pulls other users' changes.

The normalized tables from the first migrations are not used by the app yet. The business rules still
run in the app, so any active staff member can write any record through the API; the role checks are
the ones the screens apply.

## Moving to the normalized tables (later)

1. Add `@supabase/supabase-js`, a sign-in screen, and read the role from `staff` instead of the role switcher.
2. Move each posting engine in `lib/` (sales, receipts, GRN, production, payroll…) into a Postgres function. Each would write its document, stock movements and journal in one transaction, as `post_journal_entry()` does for journals. Roles such as the dispatch clerk can post but not read the ledger, so they must post through these functions.
3. Load real opening balances (cash, bank, stock, customer and supplier balances) as opening journal entries and stock movements.
