# GMS Fans ERP design

## Research and decisions

GMS operators need to find a record quickly, understand whether it needs attention, and post or review it with confidence. The primary workspace opens on an operational dashboard. The public-facing product overview lives at `/welcome`, with a direct link into the workspace.

| Reference | Pattern to carry forward | GMS application |
| --- | --- | --- |
| Apple | Motion communicates status, feedback, and where an action came from. Keep it optional where it is decorative. | The selected sidebar indicator moves between sections, the search overlay opens from its input, and KPI values enter briefly. [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/motion) |
| Notion | Linked databases let teams organize several focused views of the same underlying records. | Prioritize the exception queue and next actions. Give stock and production shortcuts direct links into their operational views. [Notion linked databases](https://www.notion.com/help/guides/using-linked-databases) |
| MUJI | Simplify forms and surfaces so their function is immediately apparent. | Neutral grounds, quiet hairline borders, limited decoration, and semantic accents. [MUJI design philosophy](https://www.muji.com/sg/about) |
| Linear | Clarify hierarchy, align visual details, and preserve fast keyboard navigation in a dense work tool. | A compact sidebar with named workflow groups, visible selection, and a global search shortcut. [Linear's UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) |
| Pentagram | Use type hierarchy and composition to distinguish editorial context from supporting detail. | A prominent workspace title, sentence-case labels, and aligned figures with clear units. [Pentagram portfolio](https://www.pentagram.com/) |
| Stripe | Lead with a clear proposition and action. Use the product illustration to explain the workflow. | The welcome page pairs a direct headline and workspace link with a factory-to-finance workflow diagram. [Stripe homepage](https://stripe.com/) |
| Airbnb | Provide a common search entry and clearly labeled filters so users can narrow the results by intent. | Keep one workspace query with visible scopes for pages, items, batches, and customers. Combine scope with SKU, item name, batch number, or customer name. [Airbnb search filters](https://www.airbnb.com/help/article/479) |
| Dynamics 365 Business Central | Role Centers pair drill-down counts with actions that open common tasks. | KPI buttons lead to operating views, and the dashboard gives roles their available measures and shortcuts. [Business Central cues and action tiles](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-cues-action-tiles) |
| SAP Fiori | Task access, overview, and object search support distinct user intents in enterprise work. | Use the sidebar to start a known task, the dashboard to decide what needs attention, and global search to find a specific record. [SAP Fiori app overview](https://experience.sap.com/files/SAPFiori_AppOverviews.pdf#page=3) |

These are design decisions for GMS. The reference review used public documentation and product pages. Validation with GMS operators remains open.

## Workspace layout

1. **Navigation.** Keep the dashboard first, then group links by Factory, Business, and Administration. Expand a group when it contains the current view, show the current page title in the header, and keep common stock and production destinations directly reachable.
2. **Dashboard.** Show the reporting period, export, and key totals. Follow with approvals, stock and cash exceptions, and frequent tasks. Put trends and stock breakdowns below operational decisions. Keep the active period and number formatting consistent with the source report.
3. **Search.** Provide one query field with visible, single-select scopes. Support arrow keys, Enter, Escape, and `Ctrl/Cmd+K`. Show what matched, enough detail to distinguish similarly named records, and useful empty states. These scopes apply to the workspace search. Transaction-specific date, status, and warehouse filters belong alongside the corresponding records.
4. **Records and posting.** Place actions beside the records they apply to. Make drafts, posted transactions, reversals, and errors distinguishable using words. Keep quantities and costs stable during display and confirm committed actions with the document reference and a way to open it.

## Module layouts

- Use the shared page header for the current task and its actions. Place tabs and search immediately before the register, with scope labels that identify what is being filtered.
- Group entry forms by the order of work. Item creation uses identity, specifications, and stock settings. Production uses product and crew, output, and material issues. Purchase and sales documents pair entry fields with a line review and totals panel.
- Keep document actions in the dialog footer while the body scrolls. Start focus on the first editable field when one is available. Use a single column at narrow widths, and keep wide registers scrollable inside their cards.
- Use the same period control for related financial reports. Show reconciliation values in separate labeled columns or cells, and give a nonzero difference a visible emphasis.

## Visual system

Direction: the category standard executed precisely, with Linear as the craft bar (chosen December 2026). Restrained neutrals, one iris accent, hairline borders, and dense but readable type. The app should feel like a calm, fast tool, not a themed dashboard.

| Role | Token (CSS variable / Tailwind colour) | Light | Dark |
| --- | --- | --- | --- |
| Window chrome and sidebar | `--erp-workspace`, `--erp-navigation` / `bg-canvas`, `bg-chrome` | `#f4f4f6` | `#0b0b0e` |
| Workspace panel, cards | `--erp-surface` / `bg-surface` | `#ffffff` | `#131317` |
| Subtle fill, table heading | `--surface-2` / `bg-surface-2` | `#fafafb` | `#17171c` |
| Hover and track fill | `--surface-3` / `bg-surface-3` | `#f1f1f4` | `#1f1f26` |
| Hairline / strong border | `--erp-card-border`, `--line-strong` / `border-line`, `border-line-strong` | `#e7e7eb`, `#d9d9df` | `#25252d`, `#34343d` |
| Text: primary to faint | `--fg`, `--fg-2`, `--fg-3`, `--fg-4` / `text-fg` … `text-fg-4` | `#1b1b21` … `#73737f` | `#ededf1` … `#8a8a96` |
| Accent (primary action, selection, focus) | `--accent-fill`, `--accent-ink`, `--accent-soft` / `bg-accent`, `text-accent-ink`, `bg-accent-soft` | `#5b5bd6`, `#4343b5`, `#eeeefd` | `#5b5bd6`, `#b4b4ff`, `#1f1f3d` |
| Status | `success`, `warning`, `danger` (+ `-soft`) | `#18794e`, `#9a4f00`, `#c62a32` | `#4cc38a`, `#f0a830`, `#ff6b72` |
| Inverse (tooltips, toasts) | `--inverse` / `bg-inverse` | `#1b1b21` | `#2c2c35` |

- **Never write raw hex in views.** Use the Tailwind colour tokens above; they follow the theme, so a `dark:` colour override is rarely needed.
- **Type:** Inter Variable (self-hosted, `app/fonts/inter-latin-wght.woff2`) for all UI, 13px for controls and table cells, 22px semibold page titles, tabular figures for every comparable number. JetBrains Mono only for identifiers (SKUs, batch, voucher and journal numbers), never for amounts.
- **Layout:** the sidebar sits on the window chrome; the workspace is one raised, rounded panel (`--panel-shadow`) with a sticky, solid 56px header carrying breadcrumbs, search (⌘K), alerts and the role switcher. Group related figures in one divided strip rather than separate floating cards. Section panels use a 13px semibold title row above a hairline.
- **Controls:** buttons are 36px (`h-9`) pills: `PrimaryButton` (iris glass) for the main action, `SecondaryButton` (white glass) for every other one, both in `components/ui/Glass.tsx`. Their shadow lifts on hover and they sink in on the frame they are pressed, and a label that changes comes in letter by letter. `DangerButton` is the last step of removing, deleting or cancelling. The main button comes last in a header or dialog footer. An icon-only button is an `IconAction` (with a tooltip) or takes `iconButtonClass`; row icons share one quiet colour, and only one that removes something turns red. Dates use `DateField`: type the date, or open the reels. Register searches use `RegisterSearch`. Tabs are a segmented control whose glass indicator slides to the chosen tab. Checkboxes are `GlassCheckbox` and on/off settings `GlassSwitch`, both native inputs styled in CSS. Status is a soft tinted badge with an icon and a word, never colour alone.
- **Glass:** every panel is a `Card` (the kit's `GlassCard`); an element that cannot be one takes the `glass-card` class, with `glass-card-lift` if it is clickable. The glass is drawn in `app/globals.css` (`glass-card`, `glass-button`, `glass-badge`, `glass-track`, over the page's `erp-backdrop`) with CSS only. The page and card backgrounds are plain colours, never gradients; only buttons carry a slight sheen. Never add WebGL, a canvas or `backdrop-filter`: the kit's WebGL engine kept the main thread busy and made the ERP lag on ordinary PCs.
- **The kit:** `components/liquid-glass/` holds the Liquid Glass kit. `GLASS_ENGINE: 'off'` in `next.config.ts` turns its engine off and leaves the code out of the build; the few lines marked `GMS` are the only edits to the kit. Adjust the rest through props and classes, and do not use `controls/` or `glass-wave-renderer`, which start WebGL themselves. Menus, popovers, search, confirmations and toasts are the kit's, on solid surfaces. Previous and next steps sit in one `GlassButtonGroup`; ask before deleting with `useGlassConfirm`, never `window.confirm`. Slide to confirm is only for actions that replace or remove data.
- **Icons:** Phosphor, imported only through `components/ui/icons.tsx`. Concept icons render regular with a slightly heavier line, set in that file, because thin lines and duotone's pale fill look hazy at 16px. Small utility glyphs (check, close, carets, arrows, plus) render bold. Only the open section's menu icon is duotone, in the accent. Text sizes set as `text-[13px]` and the like get a line height of a whole, even number of pixels (end of `app/globals.css`), which keeps the icon beside them on the screen's pixels.
- **Browser surfaces:** themed selection, caret, focus ring (accent, 2px, offset), field focus ring (3px accent tint), thin neutral scrollbars.

Check text contrast and visible focus in both themes for new UI. Aim for generous targets on top-level controls and follow WCAG's minimum target-size requirements for compact ones. [WCAG 2.2 target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## Motion and feedback

The [GMS ERP design skill](.agents/skills/gms-erp-design/SKILL.md) defines when to use all 18 principles. Keep feedback immediate: a press shows on the same frame, hovers take about 120 ms, and menus, dialogs, tabs and pages 120–220 ms on a strong ease-out (`--ease-out-quint`, `cubic-bezier(0.23, 1, 0.32, 1)`), without a bounce. **Never scale or blur anything that holds words or icons**: the browser moves a picture of it, so it goes soft and then snaps clear. Fade it and slide it by a few pixels, or change its colour or shadow. A sliding highlight is a `SlidingMark`, which holds no text. Other pages are fetched while the browser is idle (`app/page.tsx`), so they open at once. The dashboard reveals exact formatted values and keeps all links usable during entry. The lazy workspace skeleton preserves page structure while a view loads.

Disclose progress only when the application has meaningful work to report. Research on operational transparency used waiting experiences in consumer services. The application here is to show real stages during longer ERP jobs and return results as soon as they are ready. [Buell and Norton, The Labor Illusion](https://doi.org/10.1287/mnsc.1110.1376)

Support reduced motion with stable state changes and keep text, focus, and interaction outcomes available regardless of animation. Use native scrolling for inertia and boundaries. Keep morphing and scroll-linked effects for contexts where they clarify continuity and the regular reading order still works. [WCAG animation from interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)

Fitts's law motivates generous control sizes and placement close to the work. The Doherty threshold informs the feedback target. The Von Restorff effect motivates selective emphasis. The peak-end rule motivates clear, retrievable confirmation at the end of a posting. [Fitts's law](https://lawsofux.com/fittss-law/) · [Doherty threshold](https://lawsofux.com/doherty-threshold/) · [Von Restorff effect](https://lawsofux.com/von-restorff-effect/) · [Peak-end rule](https://lawsofux.com/peak-end-rule/)

**Saving.** A save that worked always shows it on the button that was pressed: the label turns into a drawn check and one word ("Saved", "Posted"). In a `Modal` this needs nothing for a `type="submit"` button; mark any other button that saves and closes with `saves`. The dialog closes and the data is stored at once, and a picture of the dialog (`components/ui/saved.tsx`) stays for about half a second to show the check, without blocking clicks. Where the form stays on the page, use `useSaved` and pass `saved`. A refused save shows its error and never the check. Work that waits for the server disables its button and uses `BusyLabel`.

### Register and chart notes

- Production yield is shown as neutral stacked bars (accepted in fg-2, rejected in danger), not donuts.
- Repeat row actions in registers (reverse, adjust rate, edit) are icon buttons. Only the one decision a row is waiting on (for example "Approve & post") is a text button.
- Dialog sections (EntrySection) are flat, separated by a hairline rule, never nested cards.
