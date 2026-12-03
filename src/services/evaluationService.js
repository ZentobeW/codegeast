import {
  buildDemoPermitTemplates,
  matrixPairKey,
  RULES,
} from '../engine/constants.js';
import {
  evaluateSite,
  findEarliestSafeWindow,
} from '../engine/simopsEngine.js';
import {
  getSiteConfig,
  saveSiteConfig,
  getPermitsMap,
  savePermitsMap,
  upsertPermitRecord,
  removePermitRecord,
  getOverridesMap,
  setOverrideRecord,
  removeOverrideRecord,
  getAuditLog,
  appendAuditLog,
} from './storageService.js';
import {
  getCurrentUserDisplayName,
  getIssueSummaryAndStatus,
  syncSimopsIssueProperty,
  postEvidenceComment,
  createDemoJiraIssues,
} from './jiraService.js';

export async function getEvaluatedProjectState(projectKey, { syncProperties = false } = {}) {
  const [config, permitsMap, overridesMap, auditLog] = await Promise.all([
    getSiteConfig(projectKey),
    getPermitsMap(projectKey),
    getOverridesMap(projectKey),
    getAuditLog(projectKey),
  ]);

  const permitsList = Object.values(permitsMap).filter((p) => p && !p.cancelled);
  const siteEvaluation = evaluateSite(permitsList, config, overridesMap);

  if (syncProperties && siteEvaluation.permits.length > 0) {
    // Sync Jira Entity Properties in bounded batches of 5 so jira:workflowValidator stays exact
    for (let i = 0; i < siteEvaluation.permits.length; i += 5) {
      const batch = siteEvaluation.permits.slice(i, i + 5);
      await Promise.all(
        batch.map((p) => syncSimopsIssueProperty(p.issueKey, p.evaluation, p, true))
      );
    }
  }

  return {
    projectKey,
    config,
    ...siteEvaluation,
    auditLog,
  };
}

export async function savePermitAndRecalculate(projectKey, permitInput) {
  const actor = await getCurrentUserDisplayName();
  const issueInfo = await getIssueSummaryAndStatus(permitInput.issueKey, false);

  const permit = {
    issueKey: permitInput.issueKey,
    projectKey,
    summary: permitInput.summary || issueInfo?.summary || permitInput.issueKey,
    jiraStatus: issueInfo?.jiraStatus || permitInput.jiraStatus || 'Open',
    zoneId: permitInput.zoneId,
    hazardClass: permitInput.hazardClass,
    startTime: permitInput.startTime,
    endTime: permitInput.endTime,
    contractor: permitInput.contractor || '',
    cancelled: Boolean(permitInput.cancelled),
  };

  await upsertPermitRecord(projectKey, permit);
  const state = await getEvaluatedProjectState(projectKey, { syncProperties: true });

  const evaluated = state.permits.find((p) => p.issueKey === permit.issueKey);
  await appendAuditLog(projectKey, {
    action: 'PERMIT_SAVED',
    issueKey: permit.issueKey,
    actor,
    status: evaluated?.evaluation?.status || 'CLEAR',
    detail: `Scheduled ${permit.hazardClass} in ${permit.zoneId} (${permit.startTime} to ${permit.endTime}).`,
  });

  state.auditLog = await getAuditLog(projectKey);
  return state;
}

export async function deletePermitAndRecalculate(projectKey, issueKey) {
  const actor = await getCurrentUserDisplayName();
  await removePermitRecord(projectKey, issueKey);
  await removeOverrideRecord(projectKey, issueKey);
  await syncSimopsIssueProperty(
    issueKey,
    { status: 'CLEAR', isBlocked: false, blockReason: null, prohibitedCount: 0, mitigateCount: 0 },
    null,
    true
  );

  const state = await getEvaluatedProjectState(projectKey, { syncProperties: true });
  await appendAuditLog(projectKey, {
    action: 'PERMIT_REMOVED',
    issueKey,
    actor,
    status: 'CLEAR',
    detail: `Removed ${issueKey} from SIMOPS schedule and recalculated adjacent zones.`,
  });
  state.auditLog = await getAuditLog(projectKey);
  return state;
}

export async function updateMatrixRuleAndRecalculate(projectKey, { hazardA, hazardB, rule, scope, rationale }) {
  const actor = await getCurrentUserDisplayName();
  const config = await getSiteConfig(projectKey);
  const key = matrixPairKey(hazardA, hazardB);
  const prev = config.matrix[key] || { rule: RULES.ALLOW, scope: 'ADJACENT', rationale: '' };

  config.matrix[key] = {
    rule: rule || prev.rule,
    scope: scope || prev.scope,
    rationale: rationale !== undefined ? rationale : prev.rationale,
  };

  await saveSiteConfig(projectKey, config);
  const state = await getEvaluatedProjectState(projectKey, { syncProperties: true });

  await appendAuditLog(projectKey, {
    action: 'MATRIX_UPDATED',
    issueKey: null,
    actor,
    status: config.matrix[key].rule,
    detail: `Updated ${hazardA} x ${hazardB} from ${prev.rule} to ${config.matrix[key].rule} (${config.matrix[key].scope}).`,
  });
  state.auditLog = await getAuditLog(projectKey);
  return state;
}

export async function applySafeWindowAndRecalculate(projectKey, issueKey, avoidMitigate = false) {
  const actor = await getCurrentUserDisplayName();
  const stateBefore = await getEvaluatedProjectState(projectKey, { syncProperties: false });
  const target = stateBefore.permits.find((p) => p.issueKey === issueKey);

  if (!target) {
    throw new Error(`Permit ${issueKey} is not scheduled in SIMOPS Guard yet.`);
  }

  const durationMinutes = Math.max(
    15,
    Math.round((Date.parse(target.endTime) - Date.parse(target.startTime)) / 60000)
  );

  const slot = findEarliestSafeWindow({
    zoneId: target.zoneId,
    hazardClass: target.hazardClass,
    durationMinutes,
    earliestStart: target.startTime,
    allPermits: stateBefore.permits,
    siteConfig: stateBefore.config,
    excludeIssueKey: issueKey,
    avoidMitigate,
  });

  if (!slot.earliestSlot) {
    throw new Error(`No conflict-free window found within the next 72 hours for ${issueKey}.`);
  }

  const prevWindow = `${target.startTime} - ${target.endTime}`;
  await upsertPermitRecord(projectKey, {
    ...target,
    startTime: slot.earliestSlot.startTime,
    endTime: slot.earliestSlot.endTime,
  });
  await removeOverrideRecord(projectKey, issueKey);

  const stateAfter = await getEvaluatedProjectState(projectKey, { syncProperties: true });

  await postEvidenceComment(
    issueKey,
    'SIMOPS Guard — Permit Rescheduled to Safe Window',
    [
      `Actor: ${actor}`,
      `Previous window: ${prevWindow}`,
      `New conflict-free window: ${slot.earliestSlot.startTime} to ${slot.earliestSlot.endTime}`,
      `Zone: ${target.zoneId} | Hazard: ${target.hazardClass}`,
    ],
    false
  );

  await appendAuditLog(projectKey, {
    action: 'SAFE_WINDOW_APPLIED',
    issueKey,
    actor,
    status: 'CLEAR',
    detail: `Moved ${issueKey} to conflict-free slot ${slot.earliestSlot.startTime} - ${slot.earliestSlot.endTime}.`,
  });

  stateAfter.auditLog = await getAuditLog(projectKey);
  return { state: stateAfter, appliedSlot: slot.earliestSlot };
}

export async function recordOverrideAndRecalculate(
  projectKey,
  { issueKey, justification, mitigationControls = [] }
) {
  if (!justification || justification.trim().length < 10) {
    throw new Error('Safety Officer justification must be at least 10 characters.');
  }

  const actor = await getCurrentUserDisplayName();
  const stateBefore = await getEvaluatedProjectState(projectKey, { syncProperties: false });
  const target = stateBefore.permits.find((p) => p.issueKey === issueKey);

  if (!target) {
    throw new Error(`Permit ${issueKey} not found in SIMOPS schedule.`);
  }

  const overrideRecord = {
    issueKey,
    approvedBy: actor,
    justification: justification.trim(),
    mitigationControls,
    conflictFingerprint: target.evaluation.conflictFingerprint,
    createdAt: new Date().toISOString(),
  };

  await setOverrideRecord(projectKey, issueKey, overrideRecord);
  const stateAfter = await getEvaluatedProjectState(projectKey, { syncProperties: true });

  await postEvidenceComment(
    issueKey,
    'SIMOPS Guard — Audited Safety Officer Override Recorded',
    [
      `Approved By: ${actor}`,
      `Justification: ${overrideRecord.justification}`,
      `Mitigation Controls: ${mitigationControls.length ? mitigationControls.join(', ') : 'Standard site barrier protocol'}`,
      `Workflow Gate: UNLOCKED for current conflict fingerprint (auto-invalidates if any new collision appears).`,
    ],
    false
  );

  await appendAuditLog(projectKey, {
    action: 'SAFETY_OVERRIDE_RECORDED',
    issueKey,
    actor,
    status: 'OVERRIDDEN',
    detail: `Override recorded for ${issueKey}: "${overrideRecord.justification}"`,
  });

  stateAfter.auditLog = await getAuditLog(projectKey);
  return stateAfter;
}

export async function revokeOverrideAndRecalculate(projectKey, issueKey) {
  const actor = await getCurrentUserDisplayName();
  await removeOverrideRecord(projectKey, issueKey);
  const state = await getEvaluatedProjectState(projectKey, { syncProperties: true });

  await appendAuditLog(projectKey, {
    action: 'SAFETY_OVERRIDE_REVOKED',
    issueKey,
    actor,
    status: 'PROHIBITED',
    detail: `Revoked Safety Officer override on ${issueKey}; workflow gate restored.`,
  });

  state.auditLog = await getAuditLog(projectKey);
  return state;
}

export async function seedDemoScenarioAndRecalculate(projectKey) {
  const actor = await getCurrentUserDisplayName();
  const templates = buildDemoPermitTemplates(new Date());
  const createdPermits = await createDemoJiraIssues(projectKey, templates);

  const permitsMap = await getPermitsMap(projectKey);
  for (const permit of createdPermits) {
    permitsMap[permit.issueKey] = permit;
  }
  await savePermitsMap(projectKey, permitsMap);

  const state = await getEvaluatedProjectState(projectKey, { syncProperties: true });

  await appendAuditLog(projectKey, {
    action: 'DEMO_SCENARIO_SEEDED',
    issueKey: null,
    actor,
    status: 'PROHIBITED',
    detail: `Seeded ${createdPermits.length} industrial Permit-to-Work issues (${createdPermits.map((p) => p.issueKey).join(', ')}).`,
  });

  state.auditLog = await getAuditLog(projectKey);
  return { state, createdKeys: createdPermits.map((p) => p.issueKey) };
}
