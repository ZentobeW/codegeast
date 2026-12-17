# FigCraft prompt: SIMOPS Guard redesign

Copy everything below the line into a session that has the FigCraft tools.

---

You are the lead product designer for **SIMOPS Guard**. Use the FigCraft tools to design its interface again from the ground up: tokens, a component library, every screen and state, and a clickable prototype. Build real, editable layers with auto layout, variables, and component instances. Do not draw flat pictures of a UI.

## 1. The product

SIMOPS Guard is a Jira app for sites where several dangerous jobs run at once: cleanrooms, refineries, data centers, biotech labs. Each job is a Jira ticket with a **bay**, a **hazard class**, and a **start and end time**. Two jobs that look fine alone can be lethal together, such as welding in Bay 2 while solvent vents next door in Bay 1. The app finds those overlaps and stops the ticket from moving to In Progress.

- **Users:** a shift coordinator who resolves conflicts, a safety officer who can waive a block or change the rules, and crew members who only check their own permit.
- **The decision this UI serves:** "Which jobs cannot run together, and what do I change so they can?"
- **Where it runs:** inside Jira, in an iframe. Jira already supplies the top bar and sidebar, so never draw app-level navigation, a logo bar, or a user menu.
- **It should feel:** exact, calm, physical, accountable.

### Vocabulary

| Term | Meaning |
|---|---|
| Permit | One scheduled job, shown by its Jira key such as `OPS-8` |
| Bay | A physical zone. There are always six, `BAY-1` to `BAY-6` |
| Wall | A shared barrier that makes two bays adjacent |
| Conflict | Two permits that overlap in time, in the same or adjacent bays, with incompatible hazards |
| Safe slot | The earliest time a permit can run with no conflict |
| Override | A safety officer's signed waiver. It expires by itself if the conflict changes |
| Gate | The Jira workflow rule that rejects a blocked permit |

## 2. What is wrong today

The current UI is a cream page with monospaced capitals everywhere, section labels numbered 01 to 06, five status pills, and a floorplan, timeline, conflict list, and five tabs stacked on one page. One conflict appears in four places, and none of them shows *where* and *when* together. Do not restyle that layout. Replace it.

## 3. Design direction: the interlocking panel

Borrow from a specific thing: the **railway signal box panel**, where interlocking was invented to stop two trains from being given the same track. Take its structure as well as its colours: parallel tracks, time running left to right, and a physical link drawn wherever two movements conflict.

**Signature element: the Interlock Board.** Each bay is a horizontal track and time runs across. Permits are blocks on their track. Where two permits conflict, an **interlock** crosses the wall between the tracks, exactly as wide as the overlap. One drawing answers which jobs, which bays, when, and for how long.

Commit to this fully:

- The board is the hero of the main screen, at full width. It is not one card among many.
- Panels are flat enamel plates with a defined edge. No drop shadows except on overlays.
- Colour is reserved for signals. Everything that is not a signal stays neutral.
- Monospace is only for machine data: ticket keys, times, durations, bay IDs.
- Sentence case everywhere.

Avoid: cream or beige backgrounds, numbered section labels, small label text above headings, rows of metric cards, coloured left borders on cards, cards inside cards, gradients, glows, emoji, pill-shaped everything, all-capitals text, and purple.

## 4. Tokens

Create these as FigCraft variables **before any layer**, and bind every fill, stroke, text colour, gap, padding, and radius to them.

**Collection `Theme`, modes `Light` and `Dark`.** The text pairs below were checked at 4.5:1 or better.

| Variable | Light | Dark | Use |
|---|---|---|---|
| `surface/canvas` | `#E6ECE7` | `#0F1613` | Page |
| `surface/panel` | `#F7FAF7` | `#18211D` | Plates |
| `surface/raised` | `#FFFFFF` | `#212C27` | Dialogs, menus, inputs |
| `surface/sunken` | `#D9E2DB` | `#0B110E` | Track beds, table headers |
| `line/subtle` | `#B4C2B8` | `#35433C` | Separators |
| `line/strong` | `#6A7B71` | `#7C8E84` | Input and control edges, walls |
| `text/primary` | `#16211B` | `#E9F0EB` | Text |
| `text/muted` | `#4C5C53` | `#A5B5AB` | Secondary text |
| `action/fill` | `#16211B` | `#E9F0EB` | Primary button |
| `action/on-fill` | `#F7FAF7` | `#0F1613` | Text on it |
| `focus/ring` | `#0B5CAD` | `#8AB8FF` | Focus and selection |
| `stop/solid` · `stop/on-solid` | `#B3261E` · `#FFFFFF` | `#E5645A` · `#1A0503` | Blocked |
| `stop/text` · `stop/tint` | `#9A1B14` · `#F9E1DD` | `#FFA79E` · `#3A1714` | |
| `caution/solid` · `caution/on-solid` | `#F2B705` · `#16211B` | `#E8B93A` · `#1D1500` | Needs controls |
| `caution/text` · `caution/tint` | `#6B4A00` · `#FBEFC8` | `#F2CF73` · `#33280B` | |
| `caution/edge` | `#8A5F00` | `#E8B93A` | Outline for any amber shape |
| `clear/solid` · `clear/on-solid` | `#1E7A46` · `#FFFFFF` | `#4FB47C` · `#04150C` | Clear |
| `clear/text` · `clear/tint` | `#15613A` · `#D8EFE0` | `#8CDCAE` · `#14301F` | |
| `override/solid` · `override/on-solid` | `#1F4E9E` · `#FFFFFF` | `#7FA8EC` · `#06122A` | Signed waiver |
| `override/text` · `override/tint` | `#1B4488` · `#DEE8F8` | `#A9C6F7` · `#17284A` | |

Solid amber is too faint against light surfaces by itself, so always outline it with `caution/edge`.

**Collection `Size`, one mode:** `space/1` 4, `space/2` 8, `space/3` 12, `space/4` 16, `space/6` 24, `space/8` 32, `space/12` 48; `radius/none` 0, `radius/control` 4. Plates and permit blocks use radius 0. Controls, tags, and dialogs use 4.

**Type.** `Barlow` for the interface and `B612 Mono` for machine data. B612 was drawn for aircraft cockpit displays, which suits this job. Check each with `text.fonts` and install missing ones with `font.download`. If that is refused, stop and tell me instead of substituting. New text defaults to Inter, so set the family on every text layer.

| Text style | Font | Size / line | Weight |
|---|---|---|---|
| `display` | Barlow | 28 / 32 | 600 |
| `title` | Barlow | 20 / 28 | 600 |
| `heading` | Barlow | 16 / 24 | 600 |
| `body` · `label` | Barlow | 14 / 20 | 400 · 600 |
| `caption` | Barlow | 12 / 16 | 500 |
| `data` · `data-strong` | B612 Mono | 14 / 20 | 400 · 700 |
| `data-small` | B612 Mono | 12 / 16 | 400 |

## 5. The signal system

Every status must read in greyscale. Each one has its own shape, texture, and word.

| Status in the app | Label | Block treatment | Icon shape |
|---|---|---|---|
| `PROHIBITED` | Blocked | `stop/tint` with diagonal hatch, solid edge | Circle with a horizontal bar |
| `MITIGATION_REQUIRED` | Needs controls | `caution/tint`, solid edge, no hatch | Triangle |
| `CLEAR` | Clear | `surface/raised`, plain edge, no colour fill | Small open circle |
| `OVERRIDDEN` | Override signed | `override/tint`, double edge | Pen stroke |
| `INVALID` | Fix details | `surface/raised`, dashed edge | Question mark |

Clear is deliberately quiet, so conflicts are what people notice.

## 6. Components to build

Put them on the `Components` page, grouped in sections. Build each once, then place instances everywhere else. Name variants `Property=Value`. Expose text, booleans, and icon swaps as component properties.

### Icons

Icon library downloads are off in this setup, so draw the set yourself on a 20 px grid: 1.5 px stroke, square joins, no fills except status shapes.

- **Status (5):** as in section 5.
- **Hazards (6):** hot work, flammable venting, confined space, high voltage, overhead lift, radiography.
- **Interface (12):** close, chevron, more, search, calendar, clock, copy, download, external link, lock, check, plus.

### Controls

| Component | Variants and properties |
|---|---|
| Button | `Kind` Primary, Secondary, Quiet · `Size` 32, 40 · `State` Default, Hover, Pressed, Focus, Disabled, Loading · text, optional icon |
| Icon button | Same states, 32 px |
| Field | `Type` Text, Select, Date and time, Text area · `State` Default, Focus, Filled, Error, Disabled · label, help text, error text |
| Checkbox row | `Checked` Yes, No · `State` Default, Focus, Disabled |
| View tab | `Selected` Yes, No · `State` Default, Hover, Focus · optional count |
| Menu and menu item | Default, Hover, Focus, Disabled |
| Status tag | `Status` the five above · `Size` Small, Regular · always icon plus word |
| Banner | `Tone` Info, Clear, Caution, Stop · title, text, up to two actions, optional close |
| Tooltip | Text only. Used to explain why a control is disabled |
| Dialog | Header, content slot, footer with one primary action. Widths 480 and 640 |
| Table header, table row | `State` Default, Hover, Selected · `Layout` Wide, Stacked for mobile |
| Empty state, skeleton, inline spinner | Title, one sentence, one action |

Rank buttons by importance, not by meaning. There is one primary button per view, and it is never red.

### Domain components

| Component | What it must do |
|---|---|
| **Permit block** | `Status` all five · `State` Default, Hover, Selected, Dragging · `Width` Regular, Narrow. Shows the hazard icon, key, and hazard name. Narrow shows only the icon and key. Height 48 |
| **Track** | One bay: a 192 px label area (bay ID, name, permit count) and a time bed. `State` Default, Hover, Selected, Empty. Splits into lanes when two permits share a bay |
| **Wall** | The line between two tracks. `Shared` Yes (solid, adjacent bays) or No (a gap, isolated bays) |
| **Interlock** | Links two blocks across the wall. `Rule` Prohibited, Needs controls, Overridden · `State` Default, Hover, Selected · `Reach` Neighbour, Same bay, Distant. A plate at the crossing shows the overlap, such as "120 min". Distant passes over the tracks between as a thin double line |
| **Safe slot ghost** | Dashed outline on a track showing where a permit would move |
| **Time axis** and **Now line** | Hour ticks, the date, and "UTC" stated once |
| **Interlock Board** | Assembled from the above |
| **Bay tile** and **Site plan** | The physical 3 by 2 layout with walls drawn between tiles. A small map for orientation and filtering, with the same status treatments |
| **Conflict inspector** | Both permits side by side, the shared barrier, the reason, then actions. `Rule` Prohibited, Needs controls, Overridden |
| **Verdict** | The result of any check. `Result` Blocked, Needs controls, Clear, Fix details · optional safe slot line |
| **Gate indicator** | `Status` Active, Not attached, Not tested · last tested time · "Test gate" action |
| **Rule cell** | Matrix cell. `Rule` Allow, Needs controls, Prohibit · `Scope` Same bay, Adjacent · `State` Default, Hover, Selected, View only |
| **Template option** | One of four industry templates. `Selected` Yes, No · `State` Default, Hover, Focus, Disabled |
| **Log row** | Time, event, permit, person, detail |
| **Setup step** | `Status` To do, Done · title, text, optional action |

## 7. Screens

Create the pages `Cover`, `Foundations`, `Components`, `Project page`, `Issue panel`, `Prototype`.

### Project page, 1200 px wide

Padding 24, so content is 1152 wide.

**Header.** Site name as `title`. Below it, one sentence as `display` that states the situation: **"2 conflicts hold 4 permits"**. Beside it, the gate indicator. Actions on the right: "Check a job" (primary), "Export brief", and a menu holding Recheck all permits, Reset demo, and Theme.

**View tabs:** Board · Permits (6) · Rules · Site · Log.

1. **Board.** Full-width Interlock Board on top. Below it, the site plan (5 of 12 columns) and the conflict inspector (7 of 12). Selecting an interlock, block, or bay updates all three.
2. **Permits.** Table: Permit, Status, Bay and hazard, Window, Conflicts, Action. Filter by bay and status.
3. **Rules.** The 6 by 6 hazard matrix with a rule inspector beside it: rule, scope, reason, and controls to change them. Show it once editable and once view only, with a banner that explains why.
4. **Site.** Choose a template, edit walls directly on the site plan with a list as the alternative, and rename bays and the site.
5. **Log.** Event list with the latest 200 events. Never call it immutable.

**Dialogs**
- **Check a job** (640): bay, hazard, start, end, then a verdict in the same dialog. Show empty, blocked with a safe slot, clear, and unknown-input error.
- **Sign override** (640): the conflict being waived, five control checkboxes, a required reason of at least 10 characters, and the sentence "This override ends automatically if the conflict changes."

### Issue panel, 720 px wide

It sits inside one Jira ticket and must answer "can I start?" in a second. Verdict first, with "Move to safe slot" as the primary action. Then the conflicts. Then the permit form: bay, hazard, start, end, crew.

Show: blocked, needs controls, clear, override signed, fix details, not scheduled yet, loading, and failed to load.

### Other required states of the project page

- **First run:** no permits. Setup steps plus one action, "Add 6 demo permits".
- **All clear:** a calm board with no signal colour except the gate indicator.
- **Gate not attached:** a banner with the steps to fix it.
- **View only:** a person who is not a safety officer. Controls stay visible but disabled, and a tooltip says who can use them.
- **Loading** and **error with retry**.

### Sizes and themes

- Project page Board at 1200, 768, and 375. Issue panel at 720 and 375.
- At 375 the board turns vertical: pick one bay, see its permits down the day, and see each conflict listed under the permit. Do not shrink the wide board.
- Dark mode for the Board, the Issue panel blocked state, and the Check a job dialog. Get it by switching the `Theme` variable mode on the frame, not by recolouring.

## 8. Use this real content

Never use placeholder text. Site: **Apex Cleanroom & Propulsion Facility, Sector North**. Date: **16 Dec 2026**, UTC.

| Key | Job | Bay | Hazard | Window | Status | Safe slot |
|---|---|---|---|---|---|---|
| OPS-7 | Cryo manifold solvent purge | BAY-1 Solvent & Cryo Manifold | Flammable venting | 13:00–16:00 | Blocked | 18:30–21:30 |
| OPS-8 | TIG structural frame welding | BAY-2 Fabrication & Welding | Hot work | 14:00–16:30 | Blocked | 17:30–20:00 |
| OPS-9 | 13.8 kV busbar breaker calibration | BAY-3 Main Switchgear | High voltage | 15:00–17:30 | Needs controls | |
| OPS-10 | 12-ton cryo vessel gantry lift | BAY-5 Overhead Crane Corridor | Overhead lift | 10:00–12:30 | Blocked | 18:30–21:00 |
| OPS-11 | Weld seam gamma radiography | BAY-6 Propulsion Test Rig | Radiography | 11:00–13:00 | Blocked | 12:30–14:30 |
| OPS-12 | HEPA plenum filter swap | BAY-4 ISO-5 Cleanroom | Confined space | 16:30–18:30 | Clear | |

| Conflict | Rule | Overlap | Wall | Reason |
|---|---|---|---|---|
| OPS-7 and OPS-8 | Prohibited | 14:00–16:00, 120 min | Shared fire partition & exhaust manifold | Ignition hazard across vapor dispersion boundary (API RP 2009) |
| OPS-10 and OPS-11 | Prohibited | 11:00–12:30, 90 min | Shared overhead rail corridor | Crane operators cannot enter the radiography exclusion zone |
| OPS-8 and OPS-9 | Needs controls | 15:00–16:30, 90 min | Cable tray bulkhead | Spark shielding and arc-flash boundary checks required |

**Walls:** 1–2, 1–4, 2–3, 2–5, 3–6, 4–5, 5–6. **Site plan:** Bays 1, 2, 3 on top; 4, 5, 6 below.

**Board geometry at 1200.** Axis 08:00 to 20:00 at 80 px per hour, starting after the 192 px label area. Stack the tracks in the order **4, 1, 2, 3, 6, 5**, so every track touches a bay it shares a wall with and all three conflicts link neighbours. Tracks are 56 high with a 16 px wall gap. For example, OPS-8 starts 480 px along the axis and is 200 wide, and its interlock with OPS-7 starts at 480 and is 160 wide. Place every block and interlock from its real times, not by eye.

## 9. Prototype

Create one flow named "Resolve a conflict":

1. Board with 2 conflicts. Click the OPS-7 and OPS-8 interlock.
2. It is selected, the inspector shows both permits, and a ghost appears on the Bay 2 track at 17:30–20:00.
3. Click "Move OPS-8 to 17:30".
4. The board now has **1 conflict holding 2 permits**. OPS-7, OPS-8, and OPS-9 are clear, because moving OPS-8 resolves both of its conflicts.

Add a second flow that opens "Check a job" and shows the blocked verdict. Keep transitions under 250 ms with ease-out, and no bounce.

## 10. How to work

1. Create the file and save it to `D:\Apps\FigCraft-Projects\SIMOPS Guard Redesign.figcraft`.
2. Run `design.configure` with `{"preset":"recommended","grid":4,"radii":[0,4],"brand":["#B3261E","#F2B705","#1E7A46","#1F4E9E"]}`.
3. Build variables, then text styles, then icons, controls, and domain components.
4. **Build only the Board at 1200 in light mode. Take a screenshot, show it to me, and wait for my approval.**
5. Then build the remaining screens, states, sizes, dark mode, and prototype.

After each screen, take a screenshot and look at it. Fix clipped text, misplaced blocks, and uneven gaps before going on. Use auto layout for everything except the time bed and site plan, where position carries meaning. Give every layer a meaningful name.

**Accessibility.** Targets are at least 24 px, or 44 at mobile size. Every control has a visible focus state. Nothing depends on colour or hover alone. Anything that can be dragged also has a button or form that does the same.

**Copy.** Say what happened and what to do next. Buttons are verb plus object, such as "Move to safe slot". No exclamation marks.

## 11. Done means

- [ ] Every component in section 6 exists with its variants, and screens contain instances, not copies.
- [ ] Every screen, state, and size in section 7 exists, using the content in section 8.
- [ ] No colour, spacing, or radius is hard-coded where a variable exists.
- [ ] `design.assert` passes on every screen page with `{"scope":"page","failOn":"high","minScore":90}`. If a finding is intentional, list it with the reason.
- [ ] Dark frames pass `design.audit` with `"modes":{"Theme":"Dark"}`.
- [ ] In greyscale, all five statuses can still be told apart.
- [ ] With all styling removed, the Board still does not look like a standard dashboard.

Finish by exporting the tokens with `variable.export` to `D:\Apps\FigCraft-Projects\simops-tokens.css` (`format: "css"`), saving the file, and giving me a short list of the screens, the components, and anything you left out.

## 12. Keep it buildable

It will be built in React inside a Forge iframe, with no external requests. Fonts must be bundled, so use only open-licensed families. Design only what the app can already do, as listed above. Annotate these two as **Proposed**, because they do not exist yet: dragging a permit along its track to reschedule it, and the Now line.
