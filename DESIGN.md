# GMS Fans ERP design

## Research and decisions

GMS operators need to find a record quickly, understand whether it needs attention, and post or review it with confidence. The primary workspace opens on an operational dashboard. The public-facing product overview lives at `/welcome`, with a direct link into the workspace.

| Reference | Pattern to carry forward | GMS application |
| --- | --- | --- |
| Apple | Motion communicates status, feedback, and where an action came from. Keep it optional where it is decorative. | The selected sidebar indicator moves between sections, the search overlay opens from its input, and KPI values enter briefly. [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/motion) |
| Notion | Linked databases let teams organize several focused views of the same underlying records. | Prioritize the exception queue and next actions. Give stock and production shortcuts direct links into their operational views. [Notion linked databases](https://www.notion.com/help/guides/using-linked-databases) |
| MUJI | Simplify forms and surfaces so their function is immediately apparent. | Warm backgrounds, quiet borders, limited decoration, and semantic accents. [MUJI design philosophy](https://www.muji.com/sg/about) |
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

| Role | Design token or rule |
| --- | --- |
| Workspace | Warm neutral surface `#f8f7f3` |
| Sidebar | Oat surface `#f1efe8` with a visible boundary |
| Action and selection | Pine accent `#24594f` on light surfaces |
| Status | Semantic text and icons using the existing success, warning, and danger tokens |
| Dark theme | Equivalent semantic roles on neutral dark surfaces |
| Type | Use the app's IBM Plex Sans for interface labels and JetBrains Mono where identifiers benefit from a monospace face. Use tabular figures for comparable totals. |
| Layout | Keep regular gaps between sibling elements, larger gaps between sections, and enough space around high-frequency actions. Reflow KPI cards as the viewport narrows. |

Use existing CSS custom properties in the application. Avoid placing raw hex colors in individual views. For new UI, check text contrast and visible focus in both themes. Aim for 44 CSS pixel touch targets on top-level controls and follow WCAG's minimum target-size requirements and exceptions for compact controls. [WCAG 2.2 target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## Motion and feedback

The [GMS ERP design skill](.agents/skills/gms-erp-design/SKILL.md) defines when to use all 18 principles. Keep normal feedback immediate, with short press or fade effects around 100–160 ms and entry effects around 180–240 ms. Treat those as application budgets. The dashboard reveals exact formatted values and keeps all links usable during entry. The lazy workspace skeleton preserves page structure while a view loads.

Disclose progress only when the application has meaningful work to report. Research on operational transparency used waiting experiences in consumer services. The application here is to show real stages during longer ERP jobs and return results as soon as they are ready. [Buell and Norton, The Labor Illusion](https://doi.org/10.1287/mnsc.1110.1376)

Support reduced motion with stable state changes and keep text, focus, and interaction outcomes available regardless of animation. Use native scrolling for inertia and boundaries. Keep morphing and scroll-linked effects for contexts where they clarify continuity and the regular reading order still works. [WCAG animation from interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)

Fitts's law motivates generous control sizes and placement close to the work. The Doherty threshold informs the feedback target. The Von Restorff effect motivates selective emphasis. The peak-end rule motivates clear, retrievable confirmation at the end of a posting. [Fitts's law](https://lawsofux.com/fittss-law/) · [Doherty threshold](https://lawsofux.com/doherty-threshold/) · [Von Restorff effect](https://lawsofux.com/von-restorff-effect/) · [Peak-end rule](https://lawsofux.com/peak-end-rule/)
