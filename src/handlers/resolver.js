import ResolverPkg from '@forge/resolver';
import { PERMIT_STATUS } from '../engine/constants.js';
import { findEarliestSafeWindow } from '../engine/simopsEngine.js';
import { getIssueSummaryAndStatus, requireProjectPermission } from '../services/jiraService.js';
import {
  getEvaluatedProjectState,
  savePermitAndRecalculate,
  deletePermitAndRecalculate,
  updateMatrixRuleAndRecalculate,
  applySafeWindowAndRecalculate,
  recordOverrideAndRecalculate,
  revokeOverrideAndRecalculate,
  seedDemoScenarioAndRecalculate,
  resetDemoScenarioAndRecalculate,
  applySitePresetAndRecalculate,
  updateZoneDetailsAndRecalculate,
  toggleAdjacencyEdgeAndRecalculate,
  runWhatIfPreCheck,
} from '../services/evaluationService.js';

const Resolver = ResolverPkg?.default || ResolverPkg;
const resolver = new Resolver();

const READ = 'BROWSE_PROJECTS';
const WRITE = 'EDIT_ISSUES';

/**
 * Defines a resolver function that runs only for users holding `permission` on the project.
 * The project comes from the Forge context, never from the payload: any page visitor can
 * send an arbitrary payload, while Jira vouches for the context.
 */
function defineForProject(name, permission, handler) {
  resolver.define(name, async ({ payload, context }) => {
    const extension = context?.extension;
    const projectKey = extension?.project?.key || extension?.issue?.key?.split('-')[0];
    if (!projectKey) {
      throw new Error('SIMOPS Guard must be opened from a Jira project (missing project context).');
    }
    const issueKey = payload?.issueKey || payload?.permit?.issueKey || extension.issue?.key;
    if (issueKey && !issueKey.startsWith(`${projectKey}-`)) {
      throw new Error(`${issueKey} does not belong to project ${projectKey}.`);
    }
    await requireProjectPermission(projectKey, permission);
    return handler({ projectKey, issueKey, payload: payload || {} });
  });
}

defineForProject('getSiteDashboard', READ, async ({ projectKey }) => {
  return getEvaluatedProjectState(projectKey, { syncProperties: false });
});

defineForProject('getIssuePermitState', READ, async ({ projectKey, issueKey }) => {
  const [siteState, issueMeta] = await Promise.all([
    getEvaluatedProjectState(projectKey, { syncProperties: false }),
    issueKey ? getIssueSummaryAndStatus(issueKey, false) : Promise.resolve(null),
  ]);

  const permit = siteState.permits.find((p) => p.issueKey === issueKey) || null;
  let safeSlotPreview = null;

  if (permit?.evaluation.status === PERMIT_STATUS.PROHIBITED) {
    const durationMinutes = Math.max(
      15,
      Math.round((Date.parse(permit.endTime) - Date.parse(permit.startTime)) / 60000)
    );
    safeSlotPreview = findEarliestSafeWindow({
      zoneId: permit.zoneId,
      hazardClass: permit.hazardClass,
      durationMinutes,
      earliestStart: permit.startTime,
      allPermits: siteState.permits,
      siteConfig: siteState.config,
      excludeIssueKey: issueKey,
      avoidMitigate: true,
    });
    if (!safeSlotPreview.earliestSlot) {
      safeSlotPreview = findEarliestSafeWindow({
        zoneId: permit.zoneId,
        hazardClass: permit.hazardClass,
        durationMinutes,
        earliestStart: permit.startTime,
        allPermits: siteState.permits,
        siteConfig: siteState.config,
        excludeIssueKey: issueKey,
        avoidMitigate: false,
      });
    }
  }

  return {
    projectKey,
    issueKey,
    issueMeta,
    permit,
    safeSlotPreview,
    config: siteState.config,
    siteSummary: siteState.summary,
  };
});

defineForProject('savePermit', WRITE, async ({ projectKey, issueKey, payload }) => {
  return savePermitAndRecalculate(projectKey, { ...payload.permit, issueKey });
});

defineForProject('deletePermit', WRITE, async ({ projectKey, issueKey }) => {
  return deletePermitAndRecalculate(projectKey, issueKey);
});

defineForProject('updateMatrixRule', WRITE, async ({ projectKey, payload }) => {
  return updateMatrixRuleAndRecalculate(projectKey, payload);
});

defineForProject('applySafeWindow', WRITE, async ({ projectKey, issueKey, payload }) => {
  return applySafeWindowAndRecalculate(
    projectKey,
    issueKey,
    Boolean(payload.avoidMitigate)
  );
});

defineForProject('recordSafetyOverride', WRITE, async ({ projectKey, issueKey, payload }) => {
  return recordOverrideAndRecalculate(projectKey, { ...payload, issueKey });
});

defineForProject('revokeSafetyOverride', WRITE, async ({ projectKey, issueKey }) => {
  return revokeOverrideAndRecalculate(projectKey, issueKey);
});

defineForProject('seedDemoScenario', WRITE, async ({ projectKey }) => {
  return seedDemoScenarioAndRecalculate(projectKey);
});

defineForProject('resetDemoScenario', WRITE, async ({ projectKey }) => {
  return resetDemoScenarioAndRecalculate(projectKey);
});

defineForProject('recalculateAll', WRITE, async ({ projectKey }) => {
  return getEvaluatedProjectState(projectKey, { syncProperties: true, enforceAutoHold: true });
});

defineForProject('applySitePreset', WRITE, async ({ projectKey, payload }) => {
  return applySitePresetAndRecalculate(projectKey, payload.presetId);
});

defineForProject('updateZoneDetails', WRITE, async ({ projectKey, payload }) => {
  return updateZoneDetailsAndRecalculate(projectKey, payload);
});

defineForProject('toggleAdjacencyEdge', WRITE, async ({ projectKey, payload }) => {
  return toggleAdjacencyEdgeAndRecalculate(projectKey, payload);
});

defineForProject('runWhatIfCheck', READ, async ({ projectKey, payload }) => {
  return runWhatIfPreCheck(projectKey, payload);
});

export const resolverHandler = resolver.getDefinitions();
