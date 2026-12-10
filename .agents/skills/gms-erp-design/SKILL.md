---
name: gms-erp-design
description: Design, implement, or review GMS Fans ERP screens. Use for navigation, dashboards, landing pages, tables, search, filters, motion, or accessibility in factory, inventory, purchasing, sales, and finance workflows.
---

# GMS ERP design

Read the repository's [design research and interaction rules](../../../DESIGN.md) before making UI changes. Follow the palette and hierarchy used by `app/globals.css`, the application shell in `components/shell/AppShell.tsx`, and the dashboard in `components/views/DashboardView.tsx`.

1. Identify who is doing the work, their next action, the records they need, and the consequence of a wrong action. Use the language operators already see on documents and screens.
2. Put exceptions and next actions above trends. Give each page one clear primary action. Keep status, unit, date scope, branch scope, and source record visible wherever they affect interpretation.
3. Keep navigation stable. Group work into Factory, Business, and Administration. Label destinations in plain language and mark the current page. Keep search keyboard-operable and show the selected scope beside the query.
4. Use the GMS surface and text tokens, clear type hierarchy, and tabular figures. Use text or an icon alongside semantic color. Keep labels attached to their fields and place exact totals on a stable baseline.
5. Choose motion for a specific interaction from the table below. Make reduced-motion mode equivalent and give input immediate feedback. Keep data, focus, and layout stable while the motion runs.
6. Check narrow and wide layouts, keyboard navigation, focus after dialogs or search, empty and error states, reduced motion, and both themes. For postings and financial reports, also check status and displayed totals against their source.

| Principle | Apply in GMS |
| --- | --- |
| Rolling numbers | Reveal the exact KPI value in a clipped, fixed-height line. Expose the final value immediately to assistive technology. |
| Staggering | Offset the entry of a small related KPI group by 25–35 ms. Make every control usable immediately. |
| Exaggeration | Reserve stronger emphasis for a material exception. Use a clear label and a restrained accent. |
| Shared element transitions | Carry the selected indicator or an identified entity across related views. Keep its identity stable. |
| Origin awareness | Align dropdowns and menus to their triggers. Return focus to the trigger when dismissing an overlay. |
| Morph | Change shape only when both states represent the same control or entity. Retain the label and focus. |
| Scroll swap | Use optional scroll-linked explanation on long overview pages with a normal reading order. Keep ERP records at stable scroll positions. |
| Squash and stretch | Use a subtle press response on a control with a stable hit area. Keep financial values and table rows stable. |
| Rubber banding | Use native boundary feedback where available. Keep sticky totals and posting controls still. |
| Labor illusion | Show only real work, such as an active validation or export stage. Reveal the result as soon as it is ready. |
| Doherty threshold | Acknowledge input immediately, aim for visible response within 400 ms, and show progress during longer work. |
| Anticipation | Use a pressed or pending state to acknowledge consequential actions and guard against repeat posting. |
| Skeleton screens | Reserve the space needed by a loading view and provide a short status label. Display real content as soon as it resolves. |
| Fitts's law | Give frequent controls generous targets and place them near the applicable records. Aim for 44 CSS pixels for primary and touch controls. |
| Von Restorff effect | Give the primary action or most urgent exception visual priority. Use accents sparingly. |
| Change blindness | Keep rows in place during updates. Communicate changed quantity, status, or scope with text and an accessible announcement when appropriate. |
| Peak-end rule | End a posting with the outcome, document reference, and a route to its detail. Give errors a specific recovery action. |
| Fling | Use native inertial scrolling where available. Keep transaction actions available as explicit keyboard and touch controls. |
