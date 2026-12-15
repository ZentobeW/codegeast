# SIMOPS Guard — Spatial & Hazard-Incompatibility Engine for Jira

**Codegeist 2026 Submission** · **Primary Category:** Apps for Specialized Industries  
**Bonus Tracks:** Best Agents (`rovo:agent` + `rovo:skill` + `action`) · Best App with Atlassian MCP (`rovo:mcp`) · Best Marketplace Published App (Free Single-Product Jira/JSM)

SIMOPS Guard brings deterministic **Simultaneous Operations (SIMOPS)** spatial & hazard-exclusion enforcement natively into Jira & Jira Service Management — built 100% on **Atlassian Forge** (**Runs on Atlassian**, zero external servers, **0 external egress URLs**).

---

## The Problem

In cleanrooms, aerospace/propulsion bays, hyperscale data centers, biotech labs, and energy facilities, Permit-to-Work tickets look safe in isolation yet collide fatally in physical space:

- **Ticket A (`OPS-7`):** *Cryo Manifold Solvent Purge & Flammable Venting* in **Bay 1** (`13:00–16:00`)
- **Ticket B (`OPS-8`):** *TIG Structural Frame Welding (Hot Work)* in **Adjacent Bay 2** (`14:00–16:30`)

Different teams, different tickets, different bays — yet they share an exhaust bulkhead under a **Prohibited SIMOPS hazard pair** (`HOT_WORK x FLAMMABLE_VENT`, API RP 2009). Standard calendars only check single-asset time overlaps; they cannot reason across physical zone adjacency or enforce safety-matrix rules at Jira approval time.

---

## Key Capabilities

1. **Interactive Spatial Mimic Floorplan & Multi-Industry Topology (`jira:projectPage`)**
   - Architectural 6-bay SVG floorplan with diagonal hazard-hatched blocked bays, live cross-bay `BLOCK` / `MITIGATE` interlock callouts, Light Plate & Dark Console themes (WCAG AA verified), and a **Printable Shift Safety Brief** export.
   - **4 Specialized Industry Presets (`06 / Site Topology`):** Switch instantly between *Cleanroom & Propulsion*, *Hyperscale Data Center*, *Energy & Refinery*, and *Biotech BSL-3*, rename bays, or toggle physical adjacency walls live to recalculate every permit across the site.
   - **1-Click Industrial Demo Seeder & In-Place Reset:** Seeds 6 authentic Jira Permit-to-Work issues anchored to tomorrow's schedule so reviewers can test live collisions immediately.
2. **Hard Approval Blocking (`jira:workflowValidator`) & Emergency Auto Stop-Work Hold**
   - Synchronizes deterministic `simops_guard` Jira Entity Properties onto every scheduled permit.
   - Blocks Jira workflow transitions (e.g., *Backlog / Pending Approval* → *In Progress / Approved*) whenever `status == 'PROHIBITED'`, displaying a dynamic error citing the exact colliding ticket key, adjacent bay, barrier, and overlap duration.
   - **Auto Stop-Work Hold:** If an `In Progress` permit is or becomes `PROHIBITED`, whether through a new adjacent hazard, a rule or topology change, or a move made in Jira itself, SIMOPS Guard automatically transitions it back to Hold/Backlog and logs an ADF Evidence Card comment.
3. **Permit-to-Work Safety Gate Panel (`jira:issuePanel`) & What-If Pre-Check**
   - Embedded directly on every Jira ticket: edit Bay, Hazard Class, and Start/End window; view active cross-bay collisions; click **Apply Safe Slot** to jump to the earliest 100% `CLEAR` window via an $O(n \log n)$ scheduler; or record an **Audited Safety Officer Override**. Overrides, matrix edits, and site topology are reserved for Jira project administrators.
   - **Auto-Invalidating Override Fingerprints:** Safety Officer overrides bind strictly to the active conflict-pair fingerprint — if a *new* adjacent hazard is scheduled later, the override automatically invalidates and restores the Jira workflow block.
   - **What-If Pre-Check:** Simulate a proposed `(Bay, Hazard, Time Window)` without creating or mutating any Jira ticket.
4. **Live Editable 6×6 SIMOPS Hazard Matrix & Immutable Audit Ledger**
   - Edit any hazard pair (`ALLOW` / `MITIGATE` / `PROHIBIT`) and immediately recalculate all permits and workflow gates across the project.
   - Every reschedule, matrix edit, auto-hold, and override posts an attributed `asUser()` ADF Evidence Card comment on the Jira issue and appends an immutable entry to `@forge/kvs`.
5. **Rovo Schedule Coordinator, Reusable Skill & Live Atlassian MCP (`rovo:agent`, `rovo:skill`, `rovo:mcp`)**
   - Exposes three deterministic, read-only (`GET`) tools to both **Rovo Chat** (`SIMOPS Schedule Coordinator` + `simops-safety-analyst` skill) and **external MCP clients** via Atlassian Remote MCP (`https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb`):
     - `check-simops-collision` — evaluate an existing Jira permit or hypothetical `(zoneId, hazardClass, startTime, endTime)`
     - `find-safe-window` — $O(n \log n)$ earliest collision-free slot finder
     - `get-site-simops-summary` — live facility safety posture, blocked permits, and cross-bay collisions

---

## Architecture

```text
├── manifest.yml                          # Forge nodejs22.x manifest (projectPage, issuePanel, workflowValidator, trigger, rovo:agent, rovo:skill, rovo:mcp)
├── agent/skills/simops-safety-analyst/
│   └── SKILL.md                          # Reusable Rovo Skill instructions
├── src/
│   ├── index.js                          # Forge function exports
│   ├── engine/
│   │   ├── constants.js                  # 4 industry presets, 6-bay adjacency graph, 6 hazard classes, 6x6 SIMOPS matrix, demo seeder templates
│   │   ├── simopsEngine.js               # Pure deterministic interval-overlap, spatial adjacency, fingerprint override, and safe-slot engine
│   │   └── simopsEngine.test.js          # Engine unit tests
│   ├── services/
│   │   ├── storageService.js             # @forge/kvs persistence (config, permits, overrides, audit ledger)
│   │   ├── jiraService.js                # Jira REST API v3 (Entity Property sync, ADF comments, Auto-Hold transitions, Demo Issue creation)
│   │   ├── gateService.js                # Live test that the workflow validator is attached
│   │   └── evaluationService.js          # Full-site recalculation, Auto Stop-Work Hold, topology edits, and What-If orchestration
│   └── handlers/
│       ├── resolver.js                   # @forge/resolver endpoints for Custom UI
│       ├── triggerHandler.js             # avi:jira:updated:issue / deleted auto-recalculation trigger
│       └── rovoActions.js                # Rovo Agent, Skill & MCP deterministic GET actions
├── test/                                 # Service, permission, and agent-tool tests with in-memory @forge/* doubles
├── static/ui/                            # React 19 + Vite Custom UI (Swiss Industrial Control Plate, builds to static/ui/build)
├── DEVPOST_SUBMISSION.md                 # Codegeist 2026 submission copy, 4:30 video script & judge guide
├── PRIVACY.md                            # Zero-egress privacy policy
└── SUPPORT.md                            # Support & troubleshooting guide
```

---

## Quick Start

### 1. Install Dependencies & Run Deterministic Tests

Forge CLI 16 requires Node.js `^22.23.4`, `^24.22.1`, or `>=26.12.1`.

```bash
npm install
npm --prefix static/ui install
npm test
npm run build:ui
```

### 2. Local Visual Preview (Zero-Tunnel Sandbox)

```bash
npm run dev:ui
```

Open the local Vite URL to interact with both **Project Command Center** and **Issue Permit Gate** running the exact same deterministic `simopsEngine.js` in browser memory.

### 3. Deploy to Atlassian Jira Cloud

```bash
npx forge login
npx forge register
npm run build:ui
npx forge lint
npx forge deploy -e production
npx forge install -e production
```

### 4. Activate the Hard Workflow Gate in Jira

1. Open your Jira Project → **Project Settings** → **Workflows** → edit the workflow used by your Permit-to-Work issues.
2. Select the **In Progress** (or *Approve*) transition → **Validators** → **Add validator**.
3. Choose **SIMOPS Guard Approval Gate** and publish the workflow.
4. Open **SIMOPS Guard** in the project left sidebar and click **Seed 6 Industrial Permits**.
5. Open the setup guide there and click **Test Workflow Gate**. The header badge shows **JIRA GATE ACTIVE** once Jira really rejects a blocked permit.

### 5. Connect External Clients via Atlassian MCP (`rovo:mcp`)

1. In **Atlassian Administration → Site Settings → Connected apps → SIMOPS-Guard**, enable **Expose tools to MCP-compatible apps**.
2. Point any OAuth 2.1 MCP-compatible client (MCP Inspector, Cursor, VS Code, Claude Desktop) to your Forge app MCP URL:
   ```text
   https://mcp.atlassian.com/forge/83311678-3576-44a8-84a7-5e0031057dbb
   ```
3. Click **Copy skill.md** in the SIMOPS Guard setup guide and save it as a skill in your client, so it knows how to use the tools.
4. Authorize your Jira site and invoke `get-site-simops-summary`, `check-simops-collision`, or `find-safe-window`.
