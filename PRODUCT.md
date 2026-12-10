# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Factory owner / manager**, at a desktop or laptop in the office. Reviews the month's figures, approves production batches, checks cash, stock and overdue balances, and decides what needs attention today.
- **Accounts officer**, at a desktop all day. Posts purchase and sales documents, receipts, supplier payments, expenses and journals; heavy data entry and keyboard use.

Floor and dispatch roles exist in the role selector (production supervisor, dispatch clerk) but are not the primary design target.

## Product Purpose

GMS Fans ERP runs a ceiling/pedestal/exhaust fan factory end to end: raw material purchasing (copper winding wire, laminations, components), two-stage production (motor winding, then fan assembly) costed from versioned BOMs, finished-fan sales to dealers with dispatch and collection, weekly Thursday piecework ("theka") payroll, and the books (cashbook, general ledger, P&L, stock valuation, receivables and payables). Success: the owner sees what needs a decision within seconds, and accounts can post documents quickly and correctly without second-guessing the numbers.

## Positioning

Built around how a Pakistani fan factory actually works: copper measured in net kg per gauge, two-stage winding → assembly costing, crew-based Thursday theka pay that locks batch lists on approval, dealer credit and bilty-based dispatch, PKR and Pakistan dates throughout. Generic ERPs model none of this natively.

## Operating Context

- Documents and rituals: purchase orders, goods receipts, supplier bills, sales orders, invoices, dispatch with vehicle and bilty numbers, credit notes, payment vouchers, Thursday payday, month close.
- Terminology operators already use: SKU, batch number (WDG-/ASM-), BOM revision, SWG wire gauge, theka, dealer, bilty, PKR.
- Desktop, office lighting, long sessions.

## Capabilities and Constraints

- Next.js 15 / React 19 / TypeScript / Tailwind 4, Bun. Browser-local persistence; no backend or auth (demo scope).
- All existing workflows, fields, posting rules, calculations and data must keep working through any redesign. Redesigns change look, layout, motion and icons only.
- Light and dark themes both exist.
- Roles are UI-only demonstrations.

## Brand Commitments

- Name: **GMS Fans**. No logo asset beyond the current in-app mark.
- Voice: plain, operational, sentence case; uses the factory's own terms.

## Evidence on Hand

- Seeded demo data in `lib/erp-seed.ts` (items, batches, dealers, invoices). All figures are synthetic demo records.
- No real customers, testimonials, or screenshots of production use exist; do not invent them.

## Product Principles

1. Exceptions and next actions before trends: the owner should know what needs a decision first.
2. Numbers are the product: exact, aligned, stable, never ambiguous about unit, period or status.
3. Fast and familiar beats clever: standard controls, keyboard-friendly entry, motion that confirms state and never makes anyone wait.
4. Readable density: show enough to work without cramping; comfortable type at long-session sizes.
5. Distinct, not template: it should feel like this factory's tool, not a generic AI admin dashboard.

## Accessibility & Inclusion

Visible focus, keyboard operation for posting flows, reduced-motion support, WCAG AA contrast in both themes.
