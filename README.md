# SIMOPS Guard — Spatial & Hazard-Incompatibility Engine for Jira

**Codegeist 2026 Submission** · **Primary Category:** Apps for Specialized Industries  
**Bonus Tracks:** Best Marketplace Published App (Free Single-Product Jira/JSM) · Best Agents (`rovo:agent` + `rovo:skill` + `action`) · Best App with Atlassian MCP (`rovo:mcp`)

SIMOPS Guard brings deterministic **Simultaneous Operations (SIMOPS)** hazard-exclusion enforcement natively into Jira & Jira Service Management — built 100% on **Atlassian Forge** (*Runs on Atlassian*, zero external servers).

---

## The Problem

In data centers, cleanrooms, aerospace/robotics hangars, biotech labs, and energy facilities, Permit-to-Work tickets look safe in isolation yet collide fatally in physical space:

- **Ticket A:** *Solvent Purge & Flammable Venting* in **Bay 1** (13:00–16:00)
- **Ticket B:** *TIG Structural Welding (Hot Work)* in **Adjacent Bay 2** (14:00–16:30)

Different teams, different tickets, different assets — yet they share an exhaust bulkhead under a **Prohibited SIMOPS hazard pair** (`HOT_WORK x FLAMMABLE_VENT`). Standard calendars only check single-asset time overlaps; they cannot reason across physical zone adjacency or enforce safety-matrix rules at approval time.

---

## What SIMOPS Guard Does

1. **Interactive Spatial Floorplan & Zone Adjacency Graph (`jira:projectPage`)**
   - Visualizes all facility bays, shared physical barriers, and live crimson `SIMOPS BLOCK` arcs between colliding adjacent zones.
   - Includes a **1-Click Industrial Demo Seeder** that creates 6 authentic Jira Permit-to-Work issues anchored to tomorrow's schedule so judges see live collisions immediately.
2. **Hard Approval Blocking via Native `jira:workflowValidator`**
   - Synchronizes deterministic `simops_guard` Jira Entity Properties onto every scheduled permit.
   - Blocks Jira workflow transitions (e.g., *Pending Approval* -> *Approved*) whenever `status == 'PROHIBITED'`, showing a dynamic error message citing the exact colliding ticket key, bay adjacency, and overlap duration.
3. **Permit-to-Work Safety Gate Panel (`jira:issuePanel`)**
   - Embedded directly on every Jira ticket: edit Bay, Hazard Class, and Start/End window; view active cross-zone collisions; click **Apply Safe Slot** to jump to the mathematically earliest collision-free window; or record an **Audited Safety Officer Override**.
   - **Auto-Invalidating Override Fingerprints:** Safety Officer overrides bind strictly to the active conflict fingerprint — if a *new* adjacent hazard is scheduled later, the override automatically invalidates and restores the workflow block.
4. **Live Editable 6x6 SIMOPS Hazard Matrix & Immutable Audit Ledger**
   - Toggle any hazard pair (`ALLOW` / `MITIGATE` / `PROHIBIT`) and immediately recalculate all permits and workflow gates across the project.
   - Every reschedule, matrix edit, and override posts an ADF Evidence Card comment on the Jira issue and appends an immutable entry to `@forge/kvs`.
5. **Rovo Safety Officer Agent, Reusable Skill, and Atlassian MCP (`rovo:agent`, `rovo:skill`, `rovo:mcp`)**
   - Exposes three deterministic read-only (`GET`) tools to both Rovo Studio and external MCP clients:
     - `check-simops-collision` — evaluate an existing ticket or hypothetical `(zoneId, hazardClass, startTime, endTime)`
     - `find-safe-window` — O(n log n) earliest collision-free slot finder
     - `get-site-simops-summary` — live facility safety posture and blocked permits

---

## Architecture

```text
├── manifest.yml                          # Forge nodejs22.x manifest (projectPage, issuePanel, workflowValidator, trigger, rovo:agent, rovo:skill, rovo:mcp)
├── agent/skills/simops-safety-analyst/
│   └── SKILL.md                          # Reusable Rovo Skill instructions
├── src/
│   ├── index.js                          # Forge function exports
│   ├── engine/
│   │   ├── constants.js                  # Default 6-bay adjacency graph, 6 hazard classes, SIMOPS matrix, demo seeder templates
│   │   ├── simopsEngine.js               # Pure deterministic interval-overlap, spatial adjacency, fingerprint override, and safe-slot engine
│   │   └── simopsEngine.test.js          # Node built-in unit test suite
│   ├── services/
│   │   ├── storageService.js             # @forge/kvs persistence (config, permits, overrides, audit ledger)
│   │   ├── jiraService.js                # Jira REST API v3 (Entity Property sync, ADF comments, Demo Issue creation)
│   │   └── evaluationService.js          # Full-site recalculation and audit orchestration
│   └── handlers/
│       ├── resolver.js                   # @forge/resolver endpoints for Custom UI
│       ├── triggerHandler.js             # avi:jira:updated:issue / deleted auto-recalculation trigger
│       └── rovoActions.js                # Rovo Agent, Skill & MCP deterministic GET actions
└── static/ui/                            # React 19 + Vite Custom UI (builds to static/ui/build)
```

---

## Quick Start

### 1. Install Dependencies & Run Deterministic Tests

```bash
npm install
npm --prefix static/ui install
npm test
npm run build:ui
```

### 2. Local Visual Preview (Without Jira Tunnel)

```bash
npm run dev:ui
```

Open the local Vite URL to interact with both **Project Command Center** and **Issue Permit Gate** running the exact same deterministic `simopsEngine.js` in browser memory.

### 3. Deploy to Your Atlassian Jira Cloud Site

```bash
npx forge login
npx forge register
npm run build:ui
npx forge lint
npx forge deploy
npx forge install
```

### 4. Activate the Hard Workflow Gate in Jira

1. Open your Jira Project -> **Project Settings** -> **Workflows** -> edit the workflow used by your Permit-to-Work issues.
2. Select the **Approve** (or *In Progress*) transition -> **Validators** -> **Add validator**.
3. Choose **SIMOPS Guard Approval Gate** and publish the workflow.
4. Open **SIMOPS Guard** in the project left sidebar and click **Seed Industrial Demo** to test live cross-bay blocking, safe-slot rescheduling, and Safety Officer overrides.

### 5. Enable Atlassian MCP (`rovo:mcp`)

In Atlassian Administration -> **Apps** -> **SIMOPS Guard**, opt in to MCP tool exposure so external MCP clients (Cursor, Claude Desktop, Rovo Studio) can invoke `check-simops-collision`, `find-safe-window`, and `get-site-simops-summary`.
