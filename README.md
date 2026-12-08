# GMS Fans ERP

GMS Fans ERP is a browser-based manufacturing and operations demo for a fan factory. It follows raw materials from purchasing through motor winding and fan assembly, then finished fans through invoicing, dispatch, and customer payment. The same workspace covers stock valuation, attendance, Thursday piecework pay, cash and bank movements, and management reporting.

The demo uses Pakistani rupees (PKR), Pakistan local dates and times, and factory units such as kilograms, pieces, units, and sets. Start with the included sample records to explore the workflows.

## Run locally

Install Node.js 20 or later and Bun. From a terminal:

```sh
git clone https://github.com/shahzaibdev-bit/GMS.git
cd GMS
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000). The ERP workflows run without API keys or a database.

If the Codex terminal opens in the parent `A:\GMS FANS` folder, run `npm.cmd --prefix .\GMS run dev` from there. The app's `package.json` is inside the `GMS` folder.

## Modules

- **Dashboard** — Review net sales, gross profit, stock movement, and finished output. Use a month or date range to review production and sales activity alongside current tasks and alerts.
- **Catalog** — Create fans, motors and stators, winding wire, components, consumables, packaging, and scrap with generated item codes and category-specific fields. Use the separate winding and assembly tabs to approve and version product recipes.
- **Purchasing** — Manage suppliers and purchase orders. Record inward deliveries against open orders or manually with an older reference. Match supplier invoices to receipts and record purchase returns.
- **Inventory** — Review available stock, stock on quality hold, moving average costs, and movement history. Open production movements to see the source batch and recipe revision.
- **Production** — Record motor winding and fan assembly in separate batch registers. Preview material consumption, shortages, accepted output, rejects, recovered scrap, and unit costs before posting. Review drafts, approval requests, and eligible corrections.
- **Sales** — Create customer orders and direct invoices, track dispatch, issue credit notes for returns, and record customer receipts. Review finished fans dispatched and returned by customer and date.
- **People & Payroll** — Maintain employee information, shifts, attendance, pay agreements, and effective piece rates. Review salary and wage agreements and run weekly Thursday piecework approvals and payouts.
- **Finance & Reports** — Organize ledger accounts by category. Use Cashbook to post expenses and funding receipts and review daily cash or bank balances. Review payment vouchers, the general ledger, profit and loss, stock value, cost of fans sold, and outstanding customer and supplier balances.
- **Settings** — Review factory details, demo roles, approval rules, and accounting periods. The role selector demonstrates how different factory roles see and operate the workspace.

## Workflows

### Purchase materials and build fans

1. Create the actual material and output items in Item Master. Identify whether the winding shop delivers a wound stator or a complete motor. Create a draft recipe for each manufactured SKU, enter the verified quantities, then approve it. Demo quantities are examples.
2. Receive materials against a purchase order or direct delivery and match the supplier bill. Enter copper in measured net kg and record the supplier lot or spool reference when available.
3. Record winding against the selected motor recipe. Enter issued and returned wire per gauge, accepted and rejected output, and recovered scrap. Drafts and approval requests leave stock untouched.
4. Select the family and exact fan model in Fan Assembly. Posting issues BOM components, receives accepted fans, and records material and piecework costs. If a posted batch needs correction, reverse it before posting a replacement. Later movements and locked payroll may block a reversal.

### Sell, deliver, and collect

1. Create a sales order or a direct invoice. An invoice can pull lines from recorded orders or accept manually entered items and older order references.
2. Post the invoice and follow the dispatch queue. Use the invoice and dispatch documents for the delivery.
3. Record the customer's payment against a recorded invoice or enter an older invoice reference. Post sales returns to restock returned fans and issue the customer credit.

### Run Thursday piecework pay

1. Set effective rates by operation and model. Posted winding and assembly batches contribute their recorded labour cost to the crew's pay cycle.
2. Select a Thursday payday to review work from the preceding Thursday through Wednesday. Review the linked batches and crew split, and record any bonus or deduction with a reason.
3. Approve eligible crews to lock their batch list, pay amount, and member split. After disbursement, record the cash or bank payout to generate a Finance voucher and journal entry. Reconcile the voucher in Finance.

### Track day-to-day cash and bank activity

1. Create an account category and add its accounts. The ERP assigns each new account an internal code.
2. In **Finance & Reports → Cashbook**, choose a date and account to review opening balance, receipts, payments, and closing balance.
3. Post expenses against an expense account or record a funding receipt. Use the relevant Sales or Payroll workflow for customer collections or crew payouts. Posted cash and bank journal activity feeds the daily Cashbook.

## Data and deployment scope

The app is a demo with seeded records and browser-local persistence. The same browser and origin retain changes on reload. Other browsers and devices start with their own demo records. Resetting demo data or clearing site storage removes local changes. The role selector demonstrates permissions in the UI. Shared storage, authenticated users, server-enforced permissions, and backups would be needed for live factory use.

## Development

The project uses Next.js, React, TypeScript, Tailwind CSS, and Bun. UI views and dialogs live in `components/`, while the data model, posting rules, browser store, and tests live in `lib/`. The application shell and global styles live in `app/`.

```sh
bun test lib
bun run lint
bun run build
```

After a build, run `bun run start` to serve it locally.
