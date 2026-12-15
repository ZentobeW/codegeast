# SIMOPS Guard — Codegeist 2026 Submission Package

This document contains everything needed to finalize and submit **SIMOPS Guard** to **Atlassian Codegeist 2026** (Deadline: **December 22, 2026 at 12:00 PM PST**).

---

## 1. Devpost Form Fields

- **Project Name:** `SIMOPS Guard`
- **Tagline (<= 60 chars):** `Deterministic Spatial & Hazard-Incompatibility Engine for Jira` *(62 chars — short alt: `Spatial Hazard & SIMOPS Approval Engine for Jira` — 48 chars)*
- **Primary Category:** `Apps for Specialized Industries`
- **Bonus Prizes / Tracks:**
  - `Best Agents` (`rovo:agent` + `rovo:skill` + 3 deterministic `action` modules)
  - `Best App with Atlassian MCP` (`rovo:mcp` exposing live Jira KVS tools at `https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`)
  - *(Optional — see Section 6 warning before submitting)* `Best Marketplace Published App` (Free single-product Jira/JSM Forge app)
- **Built With:** `atlassian-forge`, `jira`, `jira-workflow-validator`, `rovo-agent`, `rovo-skill`, `rovo-mcp`, `model-context-protocol`, `forge-kvs`, `react`, `vite`, `nodejs`, `svg`
- **Repository URL:** `https://github.com/ZentobeW/codegeast`
- **Forge App ID:** `ari:cloud:ecosystem::app/83311678-3576-44a8-84a7-5e0031057dbb`
- **Live Forge MCP Endpoint:** `https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`
- **Forge Installation Sharing Link:** `[PASTE YOUR DEVELOPER CONSOLE DISTRIBUTION SHARING LINK HERE]`
- **Demo Video URL:** `[PASTE YOUR UNLISTED/PUBLIC YOUTUBE URL HERE]`

---

## 2. Devpost Story (Copy & Paste)

### Inspiration

In high-hazard physical operations — **cleanrooms & propulsion bays, hyperscale data centers, oil & gas refineries, and BSL-3 biotech labs** — maintenance teams increasingly track Permit-to-Work (PTW) requests in Jira and Jira Service Management.

Yet standard issue trackers and scheduling calendars share a blind spot: **they validate tickets in isolation.**

- **Permit A (`OPS-7`):** *Cryo Manifold Solvent Purge & Flammable Venting* in **Bay 1** (`13:00–16:00`)
- **Permit B (`OPS-8`):** *TIG Structural Frame Welding (Hot Work)* in **Bay 2** (`14:00–16:30`)

Two different crews, two different tickets, two different physical bays — yet Bay 1 and Bay 2 share an exhaust bulkhead, and `HOT_WORK × FLAMMABLE_VENT` is a **Prohibited Simultaneous Operation (SIMOPS)** under API RP 2009. A calendar sees zero asset conflict; a human approver skimming a Kanban board clicks *Approve*, and an ignition source enters a vapor dispersion boundary.

Industrial safety standards already define **SIMOPS compatibility matrices** and **spatial adjacency envelopes**, but teams still cross-check them manually on whiteboards and Excel spreadsheets disconnected from Jira workflows. **SIMOPS Guard** embeds deterministic SIMOPS spatial physics directly into Jira's approval gate, Rovo agents, and external MCP clients — running **100% on Atlassian Forge** with zero external servers.

---

### What it does

1. **Hard Workflow Blocking (`jira:workflowValidator`)**
   - Every permit's spatial evaluation is synced to a Jira Entity Property (`simops_guard`).
   - When an operator tries to transition a blocked permit (e.g., `Backlog` / `Pending Approval` → `In Progress` / `Approved`), Jira itself rejects the transition with an actionable block reason citing the exact colliding ticket key, adjacent bay, barrier, and overlap minutes.

2. **Emergency Auto Stop-Work Hold**
   - Safety isn't static. If a crew in Bay 2 is already `In Progress` and a *new* incompatible hazard is scheduled in adjacent Bay 1, SIMOPS Guard automatically rolls the active ticket back to a Hold/Backlog state and logs an ADF Evidence Card comment on the Jira issue so work stops immediately.

3. **Interactive Spatial Mimic Floorplan & Shift Timeline (`jira:projectPage`)**
   - Architectural 6-bay SVG floorplan showing live hazard badges, diagonal hazard-hatched blocked bays, and crisp cross-bay `BLOCK` / `MITIGATE` interlock callouts across shared barriers.
   - Multi-industry **Site Topology Editor (`06 / Site Topology`)** with 1-click presets for **Cleanroom & Propulsion**, **Hyperscale Data Center**, **Energy & Refinery**, and **Biotech BSL-3**, plus live bay renaming and **physical barrier / adjacency wall toggling** that dynamically recalculates every permit and Jira workflow gate on the fly.

4. **Permit-to-Work Safety Gate Panel (`jira:issuePanel`)**
   - Embedded directly on every Jira ticket: edit Bay, Hazard Class, and Start/End time window; inspect exact cross-bay collisions; click **Apply Safe Slot** to jump to the earliest mathematically conflict-free (`CLEAR`) window via an $O(n \log n)$ sweep-line scheduler; or record an **Audited Safety Officer Override**.
   - **Auto-Invalidating Override Fingerprints:** Safety Officer overrides bind cryptographically (by deterministic conflict-pair fingerprint) to the exact collisions reviewed at sign-off. If a *new* adjacent hazard is scheduled later, the fingerprint mismatches and the override **automatically invalidates**, immediately re-locking the Jira workflow gate.

5. **What-If Pre-Check & Printable Shift Safety Brief**
   - Operators can simulate a proposed `(Bay, Hazard, Time Window)` before ever creating a Jira ticket, and export a clean print-ready **Shift Safety Brief** for control-room handovers.

6. **Rovo Schedule Coordinator, Reusable Skill & Live Atlassian MCP (`rovo:agent`, `rovo:skill`, `rovo:mcp`)**
   - Exposes three deterministic, read-only (`GET`) tools backed by the exact same pure-JS SIMOPS engine:
     - `get-site-simops-summary` — live site safety posture, blocked permits, and cross-bay collision pairs
     - `check-simops-collision` — evaluates an existing Jira permit or a hypothetical schedule
     - `find-safe-window` — computes the earliest conflict-free maintenance slot and alternatives
   - Consumed natively inside **Rovo Chat** (`SIMOPS Schedule Coordinator` + `simops-safety-analyst` skill) **and** externally via **Atlassian Remote MCP** (`https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`) using OAuth 2.1 with per-user permissions.

---

### How we built it

- **100% Serverless *Runs on Atlassian* Architecture (`manifest.yml`, `nodejs22.x`):**
  - Zero external databases, zero external webhooks, **0 external egress URLs** (verified in Atlassian Admin → Connected Apps → Data management).
  - All site topology graphs, 6×6 symmetric SIMOPS matrices, permits, override fingerprints, and immutable audit ledger entries persist in `@forge/kvs`.
- **Pure Deterministic Engine (`src/engine/simopsEngine.js`):**
  - Zero-dependency JavaScript core implementing half-open interval overlap math (`[start, end)` so back-to-back shifts never false-alarm), spatial adjacency graph traversal (`SAME_ZONE`, `ADJACENT_ZONE`, `ISOLATED`), conflict-fingerprint hashing for auto-invalidating overrides, and an $O(n \log n)$ earliest safe-slot search.
  - Verified by 36 automated tests via `node --test`, covering the engine, permission checks, Stop-Work holds, the workflow gate test, and agent tools.
- **Native Jira Integration (`src/services/jiraService.js`, `src/handlers/triggerHandler.js`):**
  - Syncs `simops_guard` Jira Entity Properties via REST API v3, posts structured Atlassian Document Format (ADF) Evidence Card comments using `asUser()` attribution, executes Emergency Auto Stop-Work Hold transitions, and reacts automatically to `avi:jira:updated:issue` and `avi:jira:deleted:issue` triggers.
- **Swiss Industrial Control Plate Custom UI (`static/ui/`, React 19 + Vite):**
  - Designed for control-room clarity in both **Light Plate** and **Dark Console** modes with WCAG AA verified contrast across 23 color pairs, responsive breakpoints down to 375px mobile, keyboard-accessible matrix inspection, and a zero-tunnel local Vite preview harness that executes the exact same `simopsEngine.js`.

```text
+-------------------------------------------------------------------+
|  Jira Cloud (Project Page + Issue Panel + Kanban Workflow Gate)   |
+---------------------+-----------------------+---------------------+
                      |                       |
                      v                       v
+-----------------------------+   +---------------------------------+
|  Forge Resolver & Triggers  |   |   Rovo Agent + Skill + MCP      |
|  - resolver-fn              |   |   - rovo:agent (Coordinator)    |
|  - trigger-fn (Jira events) |   |   - rovo:skill (SKILL.md)       |
|  - Jira REST v3 (asUser)    |   |   - rovo:mcp (External OAuth)   |
+--------------+--------------+   +----------------+----------------+
               |                                   |
               +-----------------+-----------------+
                                 v
             +---------------------------------------+
             |  Deterministic SIMOPS Engine (Pure JS)|
             |  - Spatial Adjacency Graph            |
             |  - 6x6 Hazard Compatibility Matrix    |
             |  - Conflict-Fingerprint Overrides     |
             |  - O(n log n) Safe-Slot Scheduler     |
             +-------------------+-------------------+
                                 |
                                 v
             +---------------------------------------+
             |  @forge/kvs  +  Jira Entity Property  |
             |  (0 External Egress / Runs on Atlassian)
             +---------------------------------------+
```

---

### Challenges we ran into

1. **Keeping AI Deterministic in Safety-Critical Workflows:** LLMs should never hallucinate safety clearances. We solved this by pushing 100% of collision math, spatial adjacency rules, and slot-finding into a pure deterministic JS engine (`simopsEngine.js`), letting Rovo and external MCP agents act strictly as natural-language interfaces over verified `GET` tool outputs.
2. **Preventing Stale Safety Overrides:** A static boolean `override = true` is dangerous in physical facilities — if a Safety Officer approves a Tuesday welding overlap and someone schedules flammable venting next door on Wednesday, the old approval would silently stay valid. Binding every override to a deterministic conflict-pair fingerprint ensures any new collision automatically revokes the override and re-blocks Jira transitions.
3. **Forge `rovo:mcp` Security & Packaging:** MCP-invoked Forge actions block `asApp()` calls for user-context security, and Forge's bundler requires careful CommonJS/ESM interop for `@forge/resolver` and `@forge/api`. Making all three MCP actions strictly read-only over `@forge/kvs` (without triggering `asApp()` writes) enabled clean OAuth 2.1 execution from external MCP clients while preserving strict user permissions.

---

### Accomplishments we're proud of

- **Verified *Runs on Atlassian* Zero-Egress Security:** Atlassian Administration explicitly shows `0 URLs` of external data sharing — critical for defense, aerospace, energy, and biotech compliance teams that cannot ship facility floorplans to third-party SaaS servers.
- **Real Jira Workflow Enforcement:** Not just a passive dashboard — Jira physically blocks invalid Permit-to-Work transitions and automatically triggers Stop-Work Holds when active jobs collide with newly scheduled hazards.
- **Full Rovo + External MCP Stack Working Live:** Both native Rovo Chat (`SIMOPS Schedule Coordinator`) and external MCP clients (`https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`) query live production facility posture and compute conflict-free schedules in milliseconds.

---

### What's next for SIMOPS Guard

- **Multi-Floor 3D / CAD Floorplan Imports:** Upload DXF/SVG blueprints with custom polygon zones and multi-story vertical adjacency (e.g., overhead lifting above an occupied cleanroom floor below).
- **Jira Assets (CMDB) Integration:** Automatically derive hazard classes and zone assignments directly from linked JSM Assets (switchgear, cryo manifolds, cranes, fume hoods).
- **Live IoT / SCADA Gas & Lockout-Tagout (LOTO) Webhooks:** Optional opt-in telemetry triggers that auto-hold active Jira permits if a bay sensor reports an LEL vapor spike or interlock breach.

---

## 3. Shot-by-Shot Demo Video Script (4:30 Total)

> **Recording Tips:** Record at **1920×1080 (60fps or 30fps)**, browser zoom **100%**, Light Plate theme initially (briefly toggle Dark Console once to show polish). Keep cursor movements calm and deliberate. Before hitting Record:
> 1. On `one-atlas-prpb.atlassian.net` → **OPS → SIMOPS Guard**, click **`Reset Demo Windows`** so `OPS-7`..`OPS-12` start clean with 4 blocked permits (`OPS-7`, `OPS-8`, `OPS-10`, `OPS-11`).
> 2. Have 4 browser tabs open in order: **(1)** Jira Kanban Board (`OPS`), **(2)** `SIMOPS Guard` Project Page, **(3)** Rovo Chat with `SIMOPS Schedule Coordinator` selected, **(4)** MCP Inspector connected to `https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`.

| Time | Screen / Action | Spoken Voiceover (Tight & Crisp) |
| :--- | :--- | :--- |
| **0:00 – 0:30** | **Tab 1 — Jira Kanban Board (`OPS`)**.<br>Drag **`OPS-8`** (*TIG Structural Frame Welding, Bay 2*) into **In Progress**.<br>**RED Jira Workflow Validator banner pops up**, citing `OPS-7` (*Flammable Venting in BAY-1, adjacent zone, 120m overlap*). Pause 2s so viewers read the error. | *"In aerospace cleanrooms, hyperscale data centers, and refineries, Permit-to-Work tickets look safe one by one — until two crews collide in physical space. Here in Jira, an operator tries to approve `OPS-8`, Hot Work Welding in Bay 2. Jira immediately hard-blocks the transition: `OPS-7` is running Flammable Solvent Venting in adjacent Bay 1 with a 120-minute overlap across a shared exhaust bulkhead. That is **SIMOPS Guard** — a deterministic spatial hazard engine running 100% on Atlassian Forge."* |
| **0:30 – 1:15** | **Tab 2 — `SIMOPS Guard` Project Page (`01 / Floorplan` + `02 / Schedule`)**.<br>Hover Bay 1 & Bay 2 (crimson hazard-hatched, `BLOCK OPS-7 x OPS-8`), hover Bay 5 & Bay 6 (`BLOCK OPS-10 x OPS-11`), click **`03 / Schedule`** to show the timeline overlap bars, click **`04 / Matrix`** and inspect `HOT_WORK × FLAMMABLE_VENT`. | *"Inside the SIMOPS Command Center, safety teams see the entire facility topology at a glance. Bays 1 and 2 are locked under an API RP 2009 ignition exclusion; Bays 5 and 6 collide where an overhead gantry crane crosses a gamma radiography zone. Everything is driven by a live, editable 6-by-6 SIMOPS compatibility matrix and a spatial adjacency graph stored natively in Forge KVS — zero external servers, zero egress URLs, official Runs on Atlassian."* |
| **1:15 – 2:00** | Click **`OPS-8`** to open the **`SIMOPS Permit Gate` Issue Panel** (or open ticket drawer).<br>Click **`Apply Safe Slot`** → `OPS-8` jumps to the earliest green **`CLEAR`** slot.<br>Scroll down to Jira Comments showing the **`asUser()` ADF Evidence Card**.<br>Switch back to **Tab 1 (Kanban)** and drag `OPS-8` to **In Progress** — **it succeeds immediately!** | *"On any Jira ticket, the SIMOPS Permit Gate shows the exact colliding bay and computes the earliest conflict-free maintenance window using an $O(n \log n)$ sweep-line scheduler. One click on **Apply Safe Slot** reschedules `OPS-8` to a 100% CLEAR window, writes an attributed ADF Evidence Card to the Jira audit trail, and unlocks the Jira workflow gate so `OPS-8` moves cleanly into In Progress."* |
| **2:00 – 2:45** | **Tab 2 — `SIMOPS Guard`**.<br>1. Click **`What-If Pre-Check`** → test `BAY-1` + `FLAMMABLE_VENT` during `OPS-8`'s new window → shows instant `PROHIBITED` preview without creating a ticket.<br>2. Show **Safety Officer Override** on `OPS-10` (note its auto-invalidating conflict fingerprint), then click **`06 / Site Topology`** → switch preset to **`Hyperscale Data Center`** → toggle a bay barrier wall to show live recalculation → switch back to Cleanroom. | *"Before even creating a ticket, engineers run a read-only **What-If Pre-Check**. If a Safety Officer authorizes a controlled override, it binds to the exact conflict fingerprint — if a new adjacent hazard is scheduled later, the override auto-invalidates and re-locks Jira. And if an active `In Progress` job ever becomes prohibited by a newly scheduled neighbor, SIMOPS Guard triggers an automatic Stop-Work Hold. Need a different facility? Switch presets in **Site Topology** — from Cleanroom to Hyperscale Data Center, Refinery, or BSL-3 Lab — or toggle physical barrier walls live."* |
| **2:45 – 3:30** | **Tab 3 — Atlassian Rovo Chat** (`SIMOPS Schedule Coordinator`).<br>Send prompt: *"Check active SIMOPS overlaps in project OPS and find the earliest safe 150-minute window for HOT_WORK in BAY-2."*<br>Show Rovo calling `get-site-simops-summary` / `find-safe-window` and returning exact grounded bay IDs and timestamps. | *"SIMOPS Guard also extends natively into **Atlassian Rovo** via a custom `rovo:agent` and reusable `rovo:skill`. Instead of guessing safety clearances, the SIMOPS Schedule Coordinator invokes our deterministic read-only Forge actions to inspect live facility posture and return verified, conflict-free reschedule slots directly in Rovo Chat."* |
| **3:30 – 4:10** | **Tab 4 — MCP Inspector** connected to `https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`.<br>Show the 3 listed `rovo:mcp` tools → click **Run Tool** on `get-site-simops-summary` (`{"projectKey":"OPS"}`) → scroll through live JSON `structuredContent` showing `OPS-7`, `OPS-8`, `OPS-10`, `OPS-11`, `barrier`, and `overlapMinutes`. | *"Finally, because field teams and AI copilots also work outside Jira, SIMOPS Guard exposes the exact same three deterministic tools through **Atlassian Remote MCP (`rovo:mcp`)**. Here, an external MCP client authenticates via OAuth 2.1 and queries our live production Forge endpoint — retrieving real-time blocked permits, bay barriers, and safe windows with zero external infrastructure."* |
| **4:10 – 4:30** | Quick flash of **Atlassian Admin → SIMOPS-Guard → Data management (`0 URLs` / Runs on Atlassian)** + **Export Shift Brief** preview.<br>End on clean **SIMOPS Guard** floorplan (toggle Dark Console briefly). | *"Zero external servers. Real Jira workflow hard-blocking. Deterministic spatial physics across Jira, Rovo, and Atlassian MCP. That is **SIMOPS Guard** — keeping specialized industrial teams safe before work ever starts. Thank you."* |

---

## 4. Judge Quick-Test Guide (For Devpost "Try It Out" Section)

1. **Install via Forge Distribution Link** onto any Jira Cloud site (or use a Company-managed Jira project such as `OPS`).
2. *(Optional — to test hard workflow blocking)* Go to **Project Settings → Workflows → Edit Workflow** → select the transition to **In Progress** (or **Approved**) → **Validators → Add validator → SIMOPS Guard Approval Gate** → **Publish**. After seeding in step 3, click **Test Workflow Gate** in the app's setup guide: the header badge turns to **JIRA GATE ACTIVE**.
3. Open **SIMOPS Guard** in the project left sidebar and click **`Seed 6 Industrial Permits`** (creates 6 realistic Permit-to-Work issues anchored to tomorrow's shift).
4. **Test 5 Core Capabilities in 3 Minutes:**
   - **Hard Workflow Block:** Try moving the Bay 2 Hot Work ticket to **In Progress** on the Kanban board → blocked with exact colliding Bay 1 ticket and overlap minutes.
   - **One-Click Safe Slot:** Open the ticket's **SIMOPS Permit Gate** panel → click **`Apply Safe Slot`** → ticket moves to a green `CLEAR` slot, posts an ADF Evidence Card comment, and now transitions cleanly to **In Progress**.
   - **Auto Stop-Work Hold:** Click **`Reset Demo Windows`** in the Command Center → watches the previously `In Progress` ticket automatically roll back to `Backlog` / Hold when returned to its colliding window.
   - **Multi-Industry Topology:** Open **`06 / Site Topology`** → switch between Cleanroom, Data Center, Refinery, and Biotech BSL-3, or toggle a physical bay wall to watch blocks clear/trigger live.
   - **Rovo Agent & External MCP:** Ask **`SIMOPS Schedule Coordinator`** in Rovo Chat to summarize `OPS` overlaps, or enable **Expose tools to MCP-compatible apps** in Site Admin and connect any MCP client to `https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`.

---

## 5. Pre-Submission Checklist

- [x] `npm test` — 36/36 passing
- [x] `npm run build:ui` — clean Vite build (`static/ui/build`)
- [x] `npx forge deploy -e production` — deployed cleanly on `nodejs22.x`
- [x] Verified **Runs on Atlassian** (`0 URLs` external egress) in Atlassian Admin
- [x] Verified live Jira Kanban Workflow Validator hard-block (`simops-approval-gate`)
- [x] Verified live Safe Slot + `asUser()` ADF Evidence Card comments
- [x] Verified live Rovo Agent (`SIMOPS Schedule Coordinator`) calling `find-safe-window`
- [x] Verified live `rovo:mcp` endpoint (`https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`) returning live production `OPS` JSON (`totalPermits: 6`, `blockedPermits: 4`)
- [ ] Run latest `npx forge deploy -e production` (confirming Auto Stop-Work Hold, Site Topology presets, and the permission checks are live on `one-atlas-prpb`)
- [ ] After that deploy, re-verify the issue panel, Rovo Agent, and `rovo:mcp` endpoint: all three now call Jira `mypermissions` as the user
- [ ] Also after that deploy, run **Test Workflow Gate** with and without the validator, and drag a blocked permit to **In Progress** without it to confirm the Jira trigger moves it back
- [ ] Uncomment `app.rovo` in `manifest.yml` and redeploy once `forge lint` accepts it (required from January 5, 2027)
- [ ] Record & upload 4:30 YouTube demo video
- [ ] Capture 5 crisp screenshots (Floorplan Light/Dark, Kanban Workflow Block banner, Issue Panel Safe Slot, Rovo Chat response, MCP Inspector JSON)
- [ ] Paste Sharing Link + Video URL into Devpost and submit before **December 20, 2026** (2 days ahead of Dec 22, 12:00 PM PST deadline)

---

## 6. Atlassian Marketplace Bonus Strategy & Listing Copy

> [!CAUTION]
> **Critical Atlassian Distribution Rule:** In Developer Console → Distribution, Atlassian explicitly warns that **once an app ID is submitted for listing on Marketplace, it can NO LONGER be shared via an installation sharing link.**
>
> - **Safe Option A (Recommended for Judges):** Keep App ID `83311678-3576-44a8-84a7-5e0031057dbb` on **Distribution = Sharing (Anyone with link)** so judges can 1-click install it immediately AND connect to `https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`.
> - **Safe Option B (If also targeting *Best Marketplace Published App*):** Only submit for Marketplace review *either* (1) on a separate Forge app clone registered specifically for Marketplace listing, *or* (2) early enough that Atlassian Marketplace approval completes *before* Dec 22 so judges can install directly from the live Marketplace page instead of a Sharing Link!

### Ready-to-Paste Marketplace Listing Copy (Free Single-Product Jira App)

- **App Name:** `SIMOPS Guard — Spatial Hazard & Permit-to-Work Gate`
- **Summary (<= 160 chars):** `Deterministic Simultaneous Operations (SIMOPS) spatial floorplan, hazard-matrix enforcement, Jira workflow blocking, Rovo agent, and MCP tools. Runs on Atlassian.`
- **Highlights:**
  1. **Hard Workflow Gate (`jira:workflowValidator`):** Automatically blocks unsafe Permit-to-Work transitions when incompatible hazards overlap in the same or adjacent facility zones.
  2. **100% Serverless *Runs on Atlassian*:** Zero external servers and zero egress URLs — all facility topologies, matrices, and audit trails stay strictly inside your Atlassian Cloud instance.
  3. **Rovo Agent & Atlassian MCP Built-In:** Query live facility safety posture and compute $O(n \log n)$ conflict-free maintenance windows from Rovo Chat or any MCP-compatible AI client.
- **Privacy Policy URL:** `https://github.com/ZentobeW/codegeast/blob/main/PRIVACY.md`
- **Support URL:** `https://github.com/ZentobeW/codegeast/blob/main/SUPPORT.md`
