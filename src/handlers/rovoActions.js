import { checkPermitScope, evaluatePermit, findEarliestSafeWindow } from '../engine/simopsEngine.js';
import { getEvaluatedProjectState } from '../services/evaluationService.js';
import { ProjectPermissionError, requireProjectPermission } from '../services/jiraService.js';

/** Loads site state for an agent or MCP caller, or explains in `error` why it may not be read. */
async function loadSiteState(projectKey) {
  try {
    await requireProjectPermission(projectKey, 'BROWSE_PROJECTS');
  } catch (err) {
    if (err instanceof ProjectPermissionError) return { error: err.message };
    throw err;
  }
  return getEvaluatedProjectState(projectKey, { syncProperties: false });
}

/**
 * Action 1 (GET) — Exposed to BOTH `rovo:agent`/`rovo:skill` AND `rovo:mcp`.
 * Deterministically evaluates an existing permit key or a hypothetical work order.
 */
export async function rovoCheckCollision(payload) {
  const projectKey = (payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'projectKey is required (e.g., OPS).' };
  }

  const siteState = await loadSiteState(projectKey);
  if (siteState.error) return { error: siteState.error };

  if (payload.issueKey) {
    const issueKey = payload.issueKey.trim().toUpperCase();
    const existing = siteState.permits.find((p) => p.issueKey === issueKey);
    if (!existing) {
      return {
        projectKey,
        issueKey,
        found: false,
        message: `Permit ${issueKey} does not have a SIMOPS zone/hazard window configured yet.`,
      };
    }

    return {
      projectKey,
      issueKey,
      summary: existing.summary,
      zoneId: existing.zoneId,
      hazardClass: existing.hazardClass,
      window: { startTime: existing.startTime, endTime: existing.endTime },
      status: existing.evaluation.status,
      isWorkflowBlocked: existing.evaluation.isBlocked,
      blockReason: existing.evaluation.blockReason,
      collisions: existing.evaluation.collisions,
      overrideApplied: existing.evaluation.overrideApplied,
    };
  }

  // Hypothetical pre-check before creating a ticket
  const { permit: proposed, problem } = checkPermitScope(
    {
      issueKey: 'PROPOSED',
      zoneId: payload.zoneId,
      hazardClass: payload.hazardClass,
      startTime: payload.startTime,
      endTime: payload.endTime,
    },
    siteState.config
  );
  if (problem) {
    return { error: problem };
  }

  const evaluation = evaluatePermit(proposed, siteState.permits, siteState.config);
  return {
    projectKey,
    mode: 'HYPOTHETICAL_PRECHECK',
    proposed,
    status: evaluation.status,
    isWorkflowBlocked: evaluation.isBlocked,
    blockReason: evaluation.blockReason,
    collisions: evaluation.collisions,
  };
}

/**
 * Action 2 (GET) — Exposed to BOTH `rovo:agent`/`rovo:skill` AND `rovo:mcp`.
 * Computes the earliest mathematically conflict-free maintenance window.
 */
export async function rovoFindSafeWindow(payload) {
  const projectKey = (payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey || !payload?.zoneId || !payload?.hazardClass) {
    return { error: 'projectKey, zoneId, and hazardClass are required.' };
  }

  const siteState = await loadSiteState(projectKey);
  if (siteState.error) return { error: siteState.error };
  const earliestStart = payload.earliestStart || new Date().toISOString();

  try {
    const result = findEarliestSafeWindow({
      zoneId: payload.zoneId,
      hazardClass: payload.hazardClass,
      durationMinutes: Number(payload.durationMinutes) || 120,
      earliestStart,
      allPermits: siteState.permits,
      siteConfig: siteState.config,
      excludeIssueKey: payload.excludeIssueKey
        ? payload.excludeIssueKey.trim().toUpperCase()
        : null,
    });
    return { projectKey, ...result };
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * Action 3 (GET) — Exposed to BOTH `rovo:agent`/`rovo:skill` AND `rovo:mcp`.
 * Returns facility-wide SIMOPS safety posture, blocked tickets, and active collisions.
 */
export async function rovoGetSiteSummary(payload) {
  const projectKey = (payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey) {
    return { error: 'projectKey is required (e.g., OPS).' };
  }

  const siteState = await loadSiteState(projectKey);
  if (siteState.error) return { error: siteState.error };
  return {
    projectKey,
    siteName: siteState.config.siteName,
    summary: siteState.summary,
    blockedPermits: siteState.permits
      .filter((p) => p.evaluation.isBlocked)
      .map((p) => ({
        issueKey: p.issueKey,
        summary: p.summary,
        zoneId: p.zoneId,
        hazardClass: p.hazardClass,
        startTime: p.startTime,
        endTime: p.endTime,
        blockReason: p.evaluation.blockReason,
      })),
    collisions: siteState.collisions,
  };
}
