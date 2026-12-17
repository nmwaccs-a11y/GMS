# GMS Fans ERP: test plan (integrity, accuracy, reporting)

This plan covers the ERP from A to Z: item setup, recipes, buying, production, stock, costing, sales, returns, money in and out, expenses, ledgers, attendance, theka payroll, COGS, P&L and every report.

Run the automated checks with `bun run test`. The end-to-end month is in `lib/erp-acceptance.test.ts`. The other files under `lib/*.test.ts` cover individual modules in more depth.

## 1. How the checks work

An ERP is correct when four things hold after **every** posting, not only at month end:

1. **Double entry.** Every journal's debits equal its credits to the paisa, and each line uses an account that exists.
2. **Ledger = journals.** Each account's balance equals the sum of its journal lines, and the trial balance is zero.
3. **Sub-ledgers tie to control accounts.**
   - Customer balances = 1100 Receivable.
   - Supplier balances = 2010 Payable.
   - Item stock value = 1210 raw material, 1220 motors/WIP, 1230 finished fans and 1240 scrap.
4. **Perpetual stock.**
   - On-hand quantity = the sum of stock movements.
   - Quality-hold quantity = the hold log.
   - Stock never goes negative, and a hold never exceeds stock.

`assertBooksIntegrity` in the acceptance test checks all four after every step. It also checks:
- the balance sheet balances
- document numbers are unique (invoices, GRNs, POs, batches, journals)
- no invoice is paid more than its total

Then **hand-calculated figures** are compared at every point where a costing rule applies: weighted average, landed cost, batch cost, COGS, discount on returns and net profit. **Refusal tests** confirm the ERP blocks what it must block.

## 2. The scenario (one factory month, November 2026)

| # | Step | What is checked |
|---|------|-----------------|
| 1 | Create 8 items: copper wire, stator core, capacitor, blade set, carton, copper scrap, motor, ceiling fan | Codes CU-/PRT-/PKG-/SCR-/MTR-/FAN- issued in order. Roles are correct. Duplicate specification and wrong unit are refused |
| 2 | Motor recipe (level 1) and fan recipe (level 2) | Release checks pass. A motor recipe without wire, or a fan recipe without a motor, is refused |
| 3 | Opening stock 200,000. Supplier owed 20,000, customer owes 30,000. Owner capital 550,000 to bank and 50,000 to cash | Balances land in 1210 / 2010 / 1100 / 1020 / 1010 |
| 4 | PO for 200 capacitors @120 → GRN with 400 freight → bill | The PO posts nothing. Freight is in unit cost: 24,400 / 200 = **122** |
| 5 | Direct bill: wire 100 kg @3,300, blade sets 150 @300 | Weighted average of wire: (50×3,000 + 100×3,300) / 150 = **3,200** |
| 6 | Return 20 capacitors | Supplier credit at the bill rate (2,400). Stock leaves at landed cost (2,440). The 40 difference goes to 5130 |
| 7 | Pay supplier 10,000 | Over-payment refused. Double billing and double posting refused |
| 8 | Wind 100 motors: 51 kg issued, 0.5 kg returned, 0.3 kg scrap, rate 150 | Material = 50.5×3,200 + 100×400 = 201,600. Labour 15,000. Motor cost **2,166**. Theka payable accrued |
| 9 | Assemble 80 fans, rate 100 | Fan cost = 2,166 + 122 + 300 + 50 + 100 = **2,738** |
| 10 | Post a wrong batch, then reverse it | All stock and every account return exactly to their earlier values. Assembling more fans than motors in stock is refused |
| 11 | Count loss of 2 blade sets; quality hold of 3 fans | Loss goes to 5140. Held fans cannot be sold |
| 12 | Two employees: attendance, then Thursday theka | Theka = 100×150 + 80×100 = **23,000**, paid in cash. Payable back to 0. Double pay is refused. Attendance before the start date and in the future is refused |
| 13 | Sell 50 fans @6,000 less 5,000 discount | Invoice 295,000. COGS = 50 × 2,738 |
| 14 | 5 fans returned | Credit uses the discounted price: 5 × 5,900 = 29,500. Over-return refused |
| 15 | Receive 200,000 | Over-receipt refused |
| 16 | Second invoice, then void it | Stock and receivable restored |
| 17 | Electricity 18,000 (bank) and rent 25,000 (cash) | Posted to 6010 / 6020 |
| 18 | Customer cheque bounces (reversal), then is received again | Bank and receivable restored, then posted again |
| 19 | P&L | Net sales 265,500. Cost of sales = 45×2,738 + 600 count loss + 40 return difference. Net profit = sales − cost − 43,000 expenses |
| 20 | Close books through 20 Nov | Entries dated on or before the close are refused; later dates post |
| 21 | Run all 44 reports | Each statement ties to the ledger (table below) |

The integrity invariants are re-checked at five cut-off dates (2, 4, 10 and 16 Nov and month end). This proves the "as at" versions of the trial balance and reconciliations also hold.

## 3. Report tie-outs

| Report | Must equal |
|--------|-----------|
| Trial balance | Debits = credits, difference 0 |
| Balance sheet | Assets = cash + bank + receivables + stock; liabilities = 2010 + 2110; "Books balance: Yes" |
| Cash flow | Closing = 1010 + 1020 |
| Sales by customer / model / city, monthly trend, gross profit by model | Net sales = P&L net sales |
| Gross profit by model | Cost = fans sold × average cost |
| Sales invoice register | Balance = invoiced − returns − receipts |
| Customer balances, party ledger | = 1100 |
| Supplier balances | = 2010 |
| Customer collections | Excludes the bounced receipt |
| Stock summary, stock ledger (in − out) | = 1210 + 1220 + 1230 + 1240 |
| Expense register | = expense accounts |
| Purchases by supplier | Net of the return |
| Production summary, production cost | Posted batches only (the reversed batch is excluded) |
| Piecework pay by crew | Earned 23,000, unpaid 0 |
| Attendance summary | 1 present, 1 absent |
| Dispatch status | The voided invoice is not waiting to ship |

## 4. Findings from this run

| # | Area | Finding | Status |
|---|------|---------|--------|
| 1 | Reports → Dispatch status | A voided invoice's shipment still counted as "Ready to ship", and its cartons were in the total. The Sales screen already hid it. | **Fixed** |
| 2 | Money | There is no cash ↔ bank transfer (contra) entry. Taking cash out of the bank needs a workaround. | Open: needs a "Transfer" entry type |
| 3 | Payroll | Monthly-salary, daily-wage and fixed-weekly employees can be created, but there is no payroll run for them. Only theka crews get calculated pay; salaries must be entered as an expense, and attendance does not drive their pay. | Open: decide whether to build a salary run |
| 4 | Costing | Recovered scrap is valued at the scrap item's average cost. A new scrap item with no opening rate stays at 0, so scrap gives no credit to the batch. | Behaviour to confirm. Conservative and allowed, but set a scrap rate if you want the credit |
| 5 | Purchases | After a purchase return, the PO shows the returned quantity as still to receive (a replacement is expected). | Behaviour to confirm |
| 6 | Purchases | The bill register counts a return credit under "Paid". | Wording only; totals are correct |
| 8 | Production → crews | **Critical.** Production crews were the four demo crews built into the code, and no screen could put an employee in a crew. On a fresh live ledger, theka showed "This crew has no members assigned" and **Approve ready crews** stayed disabled, so piece-rate pay could never be approved or paid. | **Fixed:** the Employee form now has *Production crew* and *Share of crew pay (%)* for piece-rate workers. Production lists the crews that exist (winding crews for Motor Winding staff, assembly crews for the rest). Blank shares split the rest of 100% equally |
| 9 | Employees | Editing only an employee's crew fields was not saved: the store's change list left those fields out. | **Fixed** |
| 10 | Costing → purchase returns | A purchase return took the goods out at the item's running average, not at what that purchase cost. Example: 50 kg at 3,000 + 100 kg at 3,300 (average 3,200); returning 50 kg of the second lot left the rest at 3,200 instead of 3,150 and booked a false 5,000 gain to 5130. | **Fixed:** returns leave stock at their receipt's cost (bill rate + freight share); the freight share is written off to 5130. Cost corrections replayed after a return leave it at that cost. Tests: `lib/purchase-return-cost.test.ts` |
| 11 | Costing → manual supplier returns | A return not linked to a receipt left stock at the running average, the same false gain as #10. | **Fixed:** goods leave at the credited rate |
| 12 | Costing → manual customer returns | With no fans in stock the average is 0, so a manual customer return brought fans back at zero cost and did not reduce cost of sales. | **Fixed:** uses the last unit cost on record |
| 13 | Costing → scrap | Scrap credit priced from the scrap item's average fell to 0 once the scrap store was empty. | **Fixed:** uses the last unit cost on record (still 0 for scrap never stocked; see #4) |
| 14 | Costing → supplier returns | A return after the stock value had been used up while units remained threw an allocation error. | **Fixed** |
| 7 | Seed / demo data | Found earlier: the demo data's trial balance is off and some balances don't match their journals (see `supabase/README.md`). The live ledger starts empty, so this does not affect real data. | Do not use demo data for figures |

## 4a. Live UI run (every workflow through the screens)

The same scenario was then done by clicking through the real app: a production build, driven by Playwright. Every save went through the real Supabase functions (`commit_erp_changes`, `erp_snapshot`) on a local Postgres 16 that has this repo's migrations. Only the sign-in was stubbed. The real database was not touched. The run started from an empty ledger and was repeated from scratch after fix #8.

| Workflow (screen) | Result |
|---|---|
| Customers, suppliers with openings | DLR-001/002, SUP-001/002 created. Receivable 30,000 and payable 20,000 posted. Duplicate name refused |
| Items, opening stock | 8 items with correct codes. Opening stock 200,000 to 1210 / 3090 |
| BOMs | Motor recipe without wire refused; with 0.5 kg wire (2% allowance) activated. Fan recipe activated |
| PO → GRN → bill | PO-2026-001, GRN with 400 freight, capacitor cost 122, PINV-2026-001 |
| Direct bill | PINV-2026-002. Wire average cost 3,200 |
| Purchase return | DN-2026-001 for 20 blade sets (6,000). Returning more than received refused |
| Owner capital, supplier payment | 550,000 bank + 50,000 cash. Paying 400,000 refused (max 369,000); 100,000 paid (SPV-2026-001) |
| Employees, piece rates, crews | 2 theka workers in two crews, 1 salaried. Rates 150 (winding) and 100 (assembly) |
| Winding | WDG-2026-001: 100 motors at **2,166**; payable 15,000 |
| Assembly | 150 fans refused (not enough motors). ASM-2026-001: 80 fans at **2,738**; payable 23,000 |
| Reverse a batch | ASM-2026-002 reversed; stock and books returned exactly |
| Stock adjustments | Count loss of 2 blade sets → 5140 = 600. Hold of 3 fans. Removing more than on hand blocked |
| Sales invoice, void | Selling 78 refused (77 available). INV-2026-001: 295,000, COGS 136,900. INV-2026-002 voided (SCR-2026-001) |
| Dispatch | Ready → dispatched → delivered. A shipped invoice can't be voided |
| Sales return | Returning 51 of 50 blocked. 5 fans at 5,900 = 29,500 (SR-2026-001) |
| Customer receipts | RCP-001 200,000. Over-receipt blocked (max 65,500). RCP-002 30,000 cash against opening. RCP-001 reversed (REV-2026-001) |
| Expenses | Electricity 18,000 (bank), rent 25,000 (cash). A future date can't be picked |
| Attendance | Present / absent / present saved for the day |
| Theka approve and pay | Week to payday 24 Dec: 23,000 approved and paid in two crew payouts (8,000 and 15,000 cash). 2110 back to 0 |
| All 44 reports | Opened on payday. Every tie-out held (see below) |

Report figures at the end of the run:

- Trial balance: 1,388,900 debits = 1,388,900 credits.
- Balance sheet: assets 1,222,090 = liabilities 313,400 + equity 908,690. "Books balance: Yes".
- P&L for Oct–Dec: sales 265,500, COGS 123,810, gross profit 141,690, expenses 43,000, net profit **98,690**. That equals the growth in equity (908,690 − 600,000 − 200,000 − 10,000).
- Stock summary closing value 492,590 = 1210 + 1220 + 1230.
- Cash flow closing 464,000 = cash 32,000 + bank 432,000.
- Customer balances 265,500 = 1100. Supplier balances 313,400 = 2010.
- Piecework: earned 23,000, paid 23,000, unpaid 0. Dispatch status: 1 delivered, and the voided invoice is not listed.

Notes from the UI run:

- P&L, COGS, aging and stock value open on the last closed month. Pick the current period to see this month's figures.
- The "Paid" label in the bill register (finding #6) shows as Paid 106,000 = 100,000 payment + 6,000 return credit.

## 4b. Costing audit

Every place stock leaves and comes back was checked with stock bought at different prices:

| Flow | Cost used | Result |
|---|---|---|
| Supplier return from a receipt | That receipt's rate + freight share | Correct (fixed, #10) |
| Supplier return without a receipt | Credited rate | Correct (fixed, #11) |
| Customer return from an invoice | Cost the fans left at | Correct |
| Customer return without an invoice | Current average, or last cost when none in stock | Correct (fixed, #12) |
| Invoice void | Cost the fans left at | Correct |
| Document reversal (receipt, returns, payments) | Exact value of the reversed movement | Correct |
| Production issue, stock loss, sale | Running average | Correct |
| Production reversal | Exact batch values; refused if components moved since | Correct |
| Purchase price correction after use | Split between stock left and what was used | Correct |
| Freight across bill lines, discounts across invoice lines | Exact to the paisa | Correct |
| Theka crew split | Exact to the paisa | Correct |

`lib/cost-fuzz.test.ts` runs 300 random sequences (3,000 were run once) of bills, traced and manual supplier returns, stock losses and gains, sales, customer returns, voids and reversals. After every step it checks each item's value against an independent calculation, the movement log and the ledger.

## 4c. Multi-product phase 1 (product categories, departments, operations)

Unit tests: `lib/product-categories.test.ts` (3) and `lib/work-lists.test.ts` (3).

Live UI run, against a local copy of the database:

| Check | Result |
|---|---|
| Add category with the reserved prefix MTR | Refused: "The prefix MTR is used by another item type" |
| Add Washing machine (WM, capacity kg number, type list, colour), Room heater (HTR), Madhani (MDN) | Saved; codes WM-, HTR-, MDN- |
| Add a washing machine without its required capacity | Refused: "Enter capacity (kg)." |
| Add washing machine, heater, madhani and ceiling fan products | WM-000001, HTR-000001, MDN-000001, FAN-000001; details saved under each category |
| Item detail page | Shows the product category and its own details |
| Add department "Washing machine assembly" and operation "Drum fitting", both final assembly | Saved; drum fitting offered in piece rates for every finished product |
| BOM and production category pickers | List the fan categories and the new ones; washing machine category lists WM-000001 |
| Regression: parties, items, recipes, purchases, returns, payments, employees, rates, winding, assembly, theka, sales | Same results as the 4a run; crews matched by department stage; theka 15,000 + 8,000 |

Defect found and fixed: a dropdown inside a form label reopened right after you picked an option,
because the click reached the label, which clicked the dropdown again. This affected the new category
picker and other dropdowns wrapped in labels.

## 4d. Multi-product phase 2 (recipe rules and stage names)

Unit tests: `lib/recipe-rules.test.ts` (2). Stages are now called Sub-assembly and Final assembly on screen;
stored records keep `winding` and `assembly`.

Live UI run, against a local copy of the database:

| Check | Result |
|---|---|
| Sub-assembly recipe for a drum unit (not wound) with no wire | Activated |
| Motor recipe with no wire | Refused: "Add the actual winding wire SKU or SKUs" |
| Washing machine recipe without a sub-assembly (category has a motor) | Refused: "Add the motor or sub-assembly used by this washing machine" |
| Same recipe after adding the drum unit | Activated |
| Gas heater recipe (category without a motor) with only a burner plate | Activated |
| Drum unit batch, 20 on the Drum shop crew (sub-assembly department) at 40 | Unit cost 1,640 = 2 sheets × 800 + 40 |
| Washing machine batch, 10 on the Washer line crew, rates Fan Assembly 200 + Drum fitting 50 | Rate 250; unit cost 3,390 = body 1,500 + drum 1,640 + 250 |
| Gas heater batch, 5 at 90 | Unit cost 690 |
| Ledger | 1220 = 16,400, 1230 = 37,350, theka payable 2110 = 3,750 |
| Regression: the 4a fan run | Same balances as before |

## 4e. Multi-product phase 3 (accounts, wording, sales by category)

Unit tests: `lib/account-names.test.ts` (1); the new report is added to the sales tie-outs in
`lib/reports.test.ts` and `lib/erp-acceptance.test.ts`.

Account names: 1220 WIP & Sub-assemblies, 1230 Finished Goods Inventory, 4010 Wholesale Sales Revenue,
5010 Cost of Goods Sold. New books store the new names. Books that still hold the old fan names show the new
names on screen; stored accounts and posted journals are not rewritten, and a name the owner chose is kept.

Live UI run, against a local copy of the database:

| Check | Result |
|---|---|
| Sell 6 washing machines at 9,000 and 4 gas heaters at 1,500 | Posted; revenue 60,000, cost of goods sold 23,100 (6 × 3,390 + 4 × 690) |
| Type "washing" in the invoice product picker | Lists only the washing machine (category shown on each product) |
| Sales by product category report | Washing machine 54,000 / cost 20,340 / profit 33,660; Room heater 6,000 / 2,760 / 3,240; total 60,000 |
| General ledger on new books | Shows the new account names |
| Ledger after setting the old name "Fan Wholesale Sales Revenue" in the database | Shows "Wholesale Sales Revenue"; the stored name stays as it was |
| Regression: the 4a fan run, report and profit and loss scripts | Same balances as before |

## 4f. Multi-product phase 4 (full month: washing machine, heater, madhani)

Engine test: `lib/multi-product-acceptance.test.ts` runs categories, departments, operations, items, recipes, opening
stock, purchases (direct bill and PO → receipt → bill, including a bought washer motor held in 1220), sub-assembly,
final assembly, Thursday theka, sales, a return, a receipt and the reports, with the books-integrity checks
(`lib/books-integrity.ts`) after every posting.

Live UI run, against a local copy of the database, from a blank ledger:

| Step | Result |
|---|---|
| Categories WM, HTR, MDN; 10 items and 3 products | Codes WM-000001, HTR-000001, MDN-000001, MTR-000001 (drum unit), MTR-000002 (madhani motor) |
| Supplier bill HC-900 for six parts | Posted, 163,000 |
| Madhani motor recipe without wire; washing machine and madhani recipes without a sub-assembly | All refused; activated once the wire, drum unit and madhani motor were added. The heater activated with no motor |
| Batches: drum 20, madhani motor 30 (6 kg wire net), washer 15, heater 20, madhani 25 | Unit costs 1,640 / 880 / 3,510 / 1,710 / 1,760, each matching the hand calculation |
| Raw material stock 1210 | 69,300 = 41,000 opening + 163,000 bill − 134,700 used |
| Sales: 10 washers at 9,000, 12 heaters at 2,500, 20 madhanis at 2,800 less 2,000 | Posted; a sixth washer over stock refused |
| Dispatch and delivery of all three invoices; return of 2 madhanis | Credit 5,400 at the discounted 2,700 |
| Receipt of 90,000 | Receivables 108,600 = 30,000 opening + 174,000 − 5,400 − 90,000 |
| Thursday theka | Appliance line 7,050, drum crew 800, winding crew 900 = 8,750; approved and paid |
| Sales by product category | Washing machine 90,000 / 35,100 cost; Madhani 48,600 / 31,680; Room heater 30,000 / 20,520; total 168,600 / 87,300 |
| Stock summary and trial balance | Finished goods 43,550 = 5 × 3,510 + 8 × 1,710 + 7 × 1,760; debits equal credits |

Observation from this run, since fixed (4g): no payment checked the cash or bank balance first, so the theka payout,
with no cash put in, left Cash in Hand at −8,750.

## 4g. Cash check (`lib/cash-controls.test.ts`)

Every payment now checks the cash or bank account it draws from: supplier payments, expenses and other payments,
corrections to them, Thursday theka payouts, parchi payments to suppliers and customer refunds. A payment is refused
when it would take the account below zero on its date or on any later date, so a backdated payment cannot spend money
that only arrived later or that a later payment already used. Receipts are never refused, and reversing a receipt
(a bounced cheque) is still allowed.

| Case | Expected |
|---|---|
| Pay 5,000.01 with 5,000 in hand | Refused: "Cash in Hand — Factory Counter has PKR 5,000 left to spend on …. This would take it PKR 0.01 below zero." Paying exactly 5,000 is allowed |
| Backdate a payment before the money came in | Refused with PKR 0 left on that date |
| Backdate 500 when 1,000 came in and 800 was paid the next day | Refused: 200 left to spend through the later date |
| Raise a 600 payment to 1,200 with 1,000 received | Refused: 400 left to spend (the old 600 counts); raising it to 1,000 is allowed |
| Account already overdrawn by old data | Receipts post; any further payment is refused: "… is already PKR X below zero" |
| Supplier paid by bank with money only in cash | Refused on the bank account; paying by cash is allowed |
| Theka payout with no cash (multi-product month) | Refused until owner capital is received into Cash in Hand |

Checked in the app against the phase 4 ledger: an expense from the overdrawn cash account and one larger than the bank
balance were refused with these messages; after owner capital came in, the same expense posted.

## 5. Manual checks before going live (on the real site)

Automated tests run the engine. These checks cover the screens, sign-in and the database:

1. **Sign-in and roles.** For each role (owner, accounts, production, store), confirm the menu shows only allowed pages. Approving recipes, closing books and changing rates must be blocked for the wrong role.
2. **Two people at once.** Open the ERP in two browsers and enter on both. The second user must see the first user's entry within seconds. Editing the same record at the same moment must show the "changed by someone else" message, not silently overwrite.
3. **Change history.** Every entry, edit and delete must appear under Settings → Change history, with who, when and the field differences.
4. **Print and PDF.** For one purchase order, sales invoice and return note, check that the printed totals match the screen.
5. **Re-run the month on live data.** Enter the scenario in section 2 on a test day. Compare the trial balance, balance sheet and P&L with the hand figures. Then reverse the entries, or use a separate test login and database.
6. **Month end routine.** Review the trial balance, stock reconciliation and AR/AP reconciliation (all must show 0 difference), then close accounting through the month end.

## 6. Adding a new check

When a new feature posts money or stock:
- add a step to `lib/erp-acceptance.test.ts`
- call `assertBooksIntegrity` after it
- assert the figure you calculated by hand

If the invariants hold after every step, the books stay consistent.
