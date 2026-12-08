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

## Modules

- **Dashboard** — Review net sales, gross profit, stock movement, and finished output. Use a month or date range to review production and sales activity alongside current tasks and alerts.
- **Catalog** — Maintain materials, wound motors, finished fan models, and recoverable scrap. Product recipes (bills of materials) define the components for winding and assembly.
- **Purchasing** — Manage suppliers and purchase orders. Record inward deliveries against open orders or manually with an older reference. Match supplier invoices to receipts and record purchase returns.
- **Inventory** — Review stock on hand, average costs, low stock, and movement history. Post counted-stock adjustments with a reason.
- **Production** — Record motor winding and fan assembly in separate batch registers. Preview material consumption, shortages, accepted output, rejects, recovered scrap, and unit costs before posting. Review drafts, approval requests, and eligible corrections.
- **Sales** — Create customer orders and direct invoices, track dispatch, issue credit notes for returns, and record customer receipts. Review finished fans dispatched and returned by customer and date.
- **People & Payroll** — Maintain employee information, shifts, attendance, pay agreements, and effective piece rates. Review salary and wage agreements and run weekly Thursday piecework approvals and payouts.
- **Finance & Reports** — Organize ledger accounts by category. Use Cashbook to post expenses and funding receipts and review daily cash or bank balances. Review payment vouchers, the general ledger, profit and loss, stock value, cost of fans sold, and outstanding customer and supplier balances.
- **Settings** — Review factory details, demo roles, approval rules, and accounting periods. The role selector demonstrates how different factory roles see and operate the workspace.

## Workflows

### Purchase materials and build fans

1. Set up suppliers, materials, output items, and active product recipes in the catalog.
2. Create a purchase order when needed. Post an inward delivery to receive materials, then record the supplier invoice to recognize the bill. Use a purchase return for materials sent back to the supplier.
3. Record a motor winding batch with the crew, copper consumption, accepted and rejected quantities, and any recovered scrap. The ERP assigns the batch number. Save the batch as a draft, submit it for approval, or post it with the appropriate role.
4. Record fan assembly against the applicable recipe. Posting issues wound motors and components, adds accepted fans to inventory, and records material and piecework costs. Check the stock ledger for the movements linked to each batch.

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
