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
| 7 | Seed / demo data | Found earlier: the demo data's trial balance is off and some balances don't match their journals (see `supabase/README.md`). The live ledger starts empty, so this does not affect real data. | Do not use demo data for figures |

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
