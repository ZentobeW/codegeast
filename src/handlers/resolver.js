import ResolverPkg from '@forge/resolver';
import { PERMIT_STATUS } from '../engine/constants.js';
import { findEarliestSafeWindow } from '../engine/simopsEngine.js';
import { getIssueSummaryAndStatus } from '../services/jiraService.js';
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

function resolveProjectKey(payload, context) {
  return (
    payload?.projectKey ||
    context?.extension?.project?.key ||
    (context?.extension?.issue?.key ? context.extension.issue.key.split('-')[0] : null) ||
    'OPS'
  );
}

resolver.define('getSiteDashboard', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return getEvaluatedProjectState(projectKey, { syncProperties: false });
});

resolver.define('getIssuePermitState', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  const projectKey = resolveProjectKey(payload, context);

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

resolver.define('savePermit', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return savePermitAndRecalculate(projectKey, payload.permit);
});

resolver.define('deletePermit', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return deletePermitAndRecalculate(projectKey, payload.issueKey);
});

resolver.define('updateMatrixRule', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return updateMatrixRuleAndRecalculate(projectKey, payload);
});

resolver.define('applySafeWindow', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return applySafeWindowAndRecalculate(
    projectKey,
    payload.issueKey,
    Boolean(payload.avoidMitigate)
  );
});

resolver.define('recordSafetyOverride', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return recordOverrideAndRecalculate(projectKey, payload);
});

resolver.define('revokeSafetyOverride', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return revokeOverrideAndRecalculate(projectKey, payload.issueKey);
});

resolver.define('seedDemoScenario', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return seedDemoScenarioAndRecalculate(projectKey);
});

resolver.define('resetDemoScenario', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return resetDemoScenarioAndRecalculate(projectKey);
});

resolver.define('recalculateAll', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return getEvaluatedProjectState(projectKey, { syncProperties: true, enforceAutoHold: true });
});

resolver.define('applySitePreset', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return applySitePresetAndRecalculate(projectKey, payload.presetId);
});

resolver.define('updateZoneDetails', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return updateZoneDetailsAndRecalculate(projectKey, payload);
});

resolver.define('toggleAdjacencyEdge', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return toggleAdjacencyEdgeAndRecalculate(projectKey, payload);
});

resolver.define('runWhatIfCheck', async ({ payload, context }) => {
  const projectKey = resolveProjectKey(payload, context);
  return runWhatIfPreCheck(projectKey, payload);
});

export const resolverHandler = resolver.getDefinitions();
