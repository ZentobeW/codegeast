import ResolverPkg from '@forge/resolver';
import { PERMIT_STATUS } from '../engine/constants.js';
import { findEarliestSafeWindow } from '../engine/simopsEngine.js';
import {
  getIssueSummaryAndStatus,
  hasProjectPermission,
  requireProjectPermission,
} from '../services/jiraService.js';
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
import { testWorkflowGate } from '../services/gateService.js';
import { getGateTest } from '../services/storageService.js';

const Resolver = ResolverPkg?.default || ResolverPkg;
const resolver = new Resolver();

const READ = 'BROWSE_PROJECTS';
const WRITE = 'EDIT_ISSUES';
// Waiving a block or changing what counts as one is reserved for project administrators
const SAFETY_OFFICER = 'ADMINISTER_PROJECTS';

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
  const [state, isSafetyOfficer, gateTest] = await Promise.all([
    getEvaluatedProjectState(projectKey),
    hasProjectPermission(projectKey, SAFETY_OFFICER),
    getGateTest(projectKey),
  ]);
  return { ...state, isSafetyOfficer, gateTest };
});

defineForProject('getIssuePermitState', READ, async ({ projectKey, issueKey }) => {
  const [siteState, issueMeta, isSafetyOfficer] = await Promise.all([
    getEvaluatedProjectState(projectKey),
    issueKey ? getIssueSummaryAndStatus(issueKey, false) : Promise.resolve(null),
    hasProjectPermission(projectKey, SAFETY_OFFICER),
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
    isSafetyOfficer,
  };
});

defineForProject('savePermit', WRITE, async ({ projectKey, issueKey, payload }) => {
  return savePermitAndRecalculate(projectKey, { ...payload.permit, issueKey });
});

defineForProject('deletePermit', WRITE, async ({ projectKey, issueKey }) => {
  return deletePermitAndRecalculate(projectKey, issueKey);
});

defineForProject('updateMatrixRule', SAFETY_OFFICER, async ({ projectKey, payload }) => {
  return updateMatrixRuleAndRecalculate(projectKey, payload);
});

defineForProject('applySafeWindow', WRITE, async ({ projectKey, issueKey, payload }) => {
  return applySafeWindowAndRecalculate(
    projectKey,
    issueKey,
    Boolean(payload.avoidMitigate)
  );
});

defineForProject('recordSafetyOverride', SAFETY_OFFICER, async ({ projectKey, issueKey, payload }) => {
  return recordOverrideAndRecalculate(projectKey, { ...payload, issueKey });
});

// Revoking only restores a block, so anyone who may edit the permit can do it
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
  return getEvaluatedProjectState(projectKey, { enforce: true });
});

defineForProject('testWorkflowGate', WRITE, async ({ projectKey }) => {
  return testWorkflowGate(projectKey);
});

defineForProject('applySitePreset', SAFETY_OFFICER, async ({ projectKey, payload }) => {
  return applySitePresetAndRecalculate(projectKey, payload.presetId);
});

defineForProject('updateZoneDetails', SAFETY_OFFICER, async ({ projectKey, payload }) => {
  return updateZoneDetailsAndRecalculate(projectKey, payload);
});

defineForProject('toggleAdjacencyEdge', SAFETY_OFFICER, async ({ projectKey, payload }) => {
  return toggleAdjacencyEdgeAndRecalculate(projectKey, payload);
});

defineForProject('runWhatIfCheck', READ, async ({ projectKey, payload }) => {
  return runWhatIfPreCheck(projectKey, payload);
});

export const resolverHandler = resolver.getDefinitions();
