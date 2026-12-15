# Privacy Policy — SIMOPS Guard for Jira

**Effective Date:** December 4, 2026  
**Publisher:** SIMOPS Guard Team (Codegeist 2026)  
**Repository:** https://github.com/ZentobeW/codegeast

## 1. Architecture & Data Residency ("Runs on Atlassian")

SIMOPS Guard is built 100% on **Atlassian Forge** (`nodejs22.x`) and runs exclusively within Atlassian's cloud infrastructure.

- **Zero external servers:** SIMOPS Guard does not transmit, store, or process your Jira data on any external third-party backend or database.
- **Zero external AI model egress:** All collision checks, spatial adjacency calculations, and safe-slot scheduling are executed deterministically inside Atlassian Forge compute. Rovo Agent, Skill, and MCP actions execute inside Atlassian's permissioned Rovo and MCP runtime.
- **Zero third-party tracking or analytics:** SIMOPS Guard embeds no external analytics, advertising scripts, or third-party trackers.

## 2. Data Stored Inside Your Atlassian Site

SIMOPS Guard stores operational metadata strictly inside Atlassian-managed **Forge Key-Value Storage (`@forge/kvs`)** and **Jira Issue Entity Properties (`simops_guard`)** scoped to your Jira site and project:

- Facility topology configuration (bay names, categories, physical adjacency barriers, and 6x6 SIMOPS compatibility matrix rules).
- Permit-to-Work schedule records (Jira issue key, bay ID, hazard class, planned start/end timestamps, contractor label).
- Audited Safety Officer override records (actor display name from Jira `asUser()`, timestamp, justification, mitigation checklist, and conflict fingerprint).
- The latest workflow gate test result (Jira issue key, transition name, tester display name, timestamp).
- Project-scoped immutable audit log (up to the 200 most recent operational events).

## 3. Permissions & Access Control

SIMOPS Guard requests the minimum scopes required to operate:

- `storage:app` — Persist project topology, schedules, overrides, and audit logs in Forge KVS.
- `read:jira-work` — Read Jira issue metadata and workflow transitions, and check the current user's project permissions: viewing SIMOPS data requires `BROWSE_PROJECTS`, changing it requires `EDIT_ISSUES`, and overrides, hazard rules, and site topology require `ADMINISTER_PROJECTS`.
- `write:jira-work` — Synchronize `simops_guard` Jira Entity Properties for the workflow validator, post ADF Evidence Card comments, seed demo tickets, and execute Emergency Stop-Work Hold rollbacks.
- `read:jira-user` — Record the verified Jira user display name (`asUser()`) on audit entries and override signatures.

## 4. Data Retention & Deletion

All stored data lives inside your Atlassian Cloud instance's Forge storage and Jira issue properties. Uninstalling SIMOPS Guard from your site removes the app's access immediately, and Forge storage is purged according to Atlassian's Forge app data lifecycle policy.

## 5. Contact

For privacy questions or data inquiries, please open an issue at https://github.com/ZentobeW/codegeast/issues.
