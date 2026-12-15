import {
  buildDemoPermitTemplates,
  createDefaultSiteConfig,
  INDUSTRY_PRESETS,
  matrixPairKey,
  PERMIT_STATUS,
  RULES,
} from '../engine/constants.js';
import {
  checkPermitScope,
  evaluatePermit,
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
  transitionIssueToHold,
  createDemoJiraIssues,
} from './jiraService.js';

/**
 * Evaluates every permit in the project. With `enforce`, the result is also applied to Jira:
 * workflow gates are synchronized and active work that is now prohibited is put on hold.
 * Pass it after any change that can create a collision. `asApp` is for calls without a user,
 * such as Jira event triggers.
 */
export async function getEvaluatedProjectState(
  projectKey,
  { enforce = false, asApp = false, actor = 'SIMOPS Guard' } = {}
) {
  const [config, permitsMap, overridesMap, auditLog] = await Promise.all([
    getSiteConfig(projectKey),
    getPermitsMap(projectKey),
    getOverridesMap(projectKey),
    getAuditLog(projectKey),
  ]);

  const permitsList = Object.values(permitsMap).filter((p) => p && !p.cancelled);
  const siteEvaluation = evaluateSite(permitsList, config, overridesMap);

  if (enforce && siteEvaluation.permits.length > 0) {
    // Sync Jira Entity Properties in bounded batches of 5 so jira:workflowValidator stays exact
    for (let i = 0; i < siteEvaluation.permits.length; i += 5) {
      const batch = siteEvaluation.permits.slice(i, i + 5);
      await Promise.all(
        batch.map((p) => syncSimopsIssueProperty(p.issueKey, p.evaluation, p, true))
      );
    }
  }

  // Emergency Stop-Work Auto-Hold: if a permit is PROHIBITED while already In Progress
  // on the Jira board, pull it back to Backlog/To Do and post an evidence comment.
  const heldIssues = [];
  if (enforce) {
    const blockedPermits = siteEvaluation.permits.filter(
      (p) => p.evaluation.status === PERMIT_STATUS.PROHIBITED
    );
    for (const permit of blockedPermits) {
      const liveMeta = await getIssueSummaryAndStatus(permit.issueKey, asApp);
      if (liveMeta && liveMeta.statusCategoryKey === 'indeterminate') {
        const move = await transitionIssueToHold(permit.issueKey, asApp);
        if (move.transitioned) {
          permitsMap[permit.issueKey] = {
            ...permitsMap[permit.issueKey],
            jiraStatus: move.toStatus,
          };
          permit.jiraStatus = move.toStatus;
          heldIssues.push({
            issueKey: permit.issueKey,
            fromStatus: move.fromStatus,
            toStatus: move.toStatus,
          });
          await postEvidenceComment(
            permit.issueKey,
            'SIMOPS Guard: Automatic Stop-Work Hold Triggered',
            [
              `Moved automatically from "${move.fromStatus}" back to "${move.toStatus}" because an active PROHIBITED SIMOPS collision was detected.`,
              `Reason: ${permit.evaluation.blockReason}`,
              `Triggered by: ${actor}`,
            ],
            asApp
          );
          await appendAuditLog(projectKey, {
            action: 'AUTO_STOP_WORK_HOLD',
            issueKey: permit.issueKey,
            actor,
            status: 'PROHIBITED',
            detail: `Pulled ${permit.issueKey} out of "${move.fromStatus}" to "${move.toStatus}" due to active PROHIBITED collision.`,
          });
        }
      }
    }
    if (heldIssues.length > 0) {
      await savePermitsMap(projectKey, permitsMap);
    }
  }

  return {
    projectKey,
    config,
    ...siteEvaluation,
    heldIssues,
    auditLog: heldIssues.length > 0 ? await getAuditLog(projectKey) : auditLog,
  };
}

function assertEvaluable(permit) {
  if (permit.evaluation.status === PERMIT_STATUS.INVALID) {
    throw new Error(`Correct ${permit.issueKey} first: ${permit.evaluation.blockReason}`);
  }
}

export async function savePermitAndRecalculate(projectKey, permitInput) {
  const { permit: scope, problem } = checkPermitScope(permitInput, await getSiteConfig(projectKey));
  if (problem) {
    throw new Error(problem);
  }

  const actor = await getCurrentUserDisplayName();
  const issueInfo = await getIssueSummaryAndStatus(permitInput.issueKey, false);

  const permit = {
    issueKey: permitInput.issueKey,
    projectKey,
    summary: permitInput.summary || issueInfo?.summary || permitInput.issueKey,
    jiraStatus: issueInfo?.jiraStatus || permitInput.jiraStatus || 'Open',
    zoneId: scope.zoneId,
    hazardClass: scope.hazardClass,
    startTime: permitInput.startTime,
    endTime: permitInput.endTime,
    contractor: permitInput.contractor || '',
    cancelled: Boolean(permitInput.cancelled),
  };

  await upsertPermitRecord(projectKey, permit);
  const state = await getEvaluatedProjectState(projectKey, {
    enforce: true,
    actor,
  });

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

/** Unblocks an issue SIMOPS Guard no longer tracks; nothing would refresh its property again. */
function releaseJiraGate(issueKey) {
  return syncSimopsIssueProperty(
    issueKey,
    { status: 'CLEAR', isBlocked: false, blockReason: null, prohibitedCount: 0, mitigateCount: 0 },
    null,
    true
  );
}

export async function deletePermitAndRecalculate(projectKey, issueKey) {
  const actor = await getCurrentUserDisplayName();
  await removePermitRecord(projectKey, issueKey);
  await removeOverrideRecord(projectKey, issueKey);
  await releaseJiraGate(issueKey);

  const state = await getEvaluatedProjectState(projectKey, { enforce: true, actor });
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
  const state = await getEvaluatedProjectState(projectKey, {
    enforce: true,
    actor,
  });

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
  const stateBefore = await getEvaluatedProjectState(projectKey);
  const target = stateBefore.permits.find((p) => p.issueKey === issueKey);

  if (!target) {
    throw new Error(`Permit ${issueKey} is not scheduled in SIMOPS Guard yet.`);
  }
  assertEvaluable(target);

  const durationMinutes = Math.max(
    15,
    Math.round((Date.parse(target.endTime) - Date.parse(target.startTime)) / 60000)
  );

  // Prefer a 100% CLEAR slot (zero blocks and zero mitigation advisories),
  // falling back to a block-free slot if no fully clear window fits in 72h.
  let slot = findEarliestSafeWindow({
    zoneId: target.zoneId,
    hazardClass: target.hazardClass,
    durationMinutes,
    earliestStart: target.startTime,
    allPermits: stateBefore.permits,
    siteConfig: stateBefore.config,
    excludeIssueKey: issueKey,
    avoidMitigate: true,
  });

  if (!slot.earliestSlot && !avoidMitigate) {
    slot = findEarliestSafeWindow({
      zoneId: target.zoneId,
      hazardClass: target.hazardClass,
      durationMinutes,
      earliestStart: target.startTime,
      allPermits: stateBefore.permits,
      siteConfig: stateBefore.config,
      excludeIssueKey: issueKey,
      avoidMitigate: false,
    });
  }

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

  const stateAfter = await getEvaluatedProjectState(projectKey, { enforce: true, actor });

  await postEvidenceComment(
    issueKey,
    'SIMOPS Guard: Permit Rescheduled to Safe Window',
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
  const stateBefore = await getEvaluatedProjectState(projectKey);
  const target = stateBefore.permits.find((p) => p.issueKey === issueKey);

  if (!target) {
    throw new Error(`Permit ${issueKey} not found in SIMOPS schedule.`);
  }
  assertEvaluable(target);

  const overrideRecord = {
    issueKey,
    approvedBy: actor,
    justification: justification.trim(),
    mitigationControls,
    conflictFingerprint: target.evaluation.conflictFingerprint,
    createdAt: new Date().toISOString(),
  };

  await setOverrideRecord(projectKey, issueKey, overrideRecord);
  const stateAfter = await getEvaluatedProjectState(projectKey, { enforce: true, actor });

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
  const state = await getEvaluatedProjectState(projectKey, {
    enforce: true,
    actor,
  });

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

  const state = await getEvaluatedProjectState(projectKey, { enforce: true, actor });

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

/**
 * Resets existing seeded demo permits back to their initial colliding windows
 * without creating duplicate Jira tickets, and clears demo overrides.
 * Permits scheduled by users are left untouched.
 */
export async function resetDemoScenarioAndRecalculate(projectKey) {
  const actor = await getCurrentUserDisplayName();
  const permitsMap = await getPermitsMap(projectKey);
  const seededEntries = Object.values(permitsMap)
    .filter((p) => p && p.seeded)
    .sort((a, b) => {
      const nA = parseInt(a.issueKey.split('-')[1] || '0', 10);
      const nB = parseInt(b.issueKey.split('-')[1] || '0', 10);
      return nA - nB;
    });

  if (seededEntries.length === 0) {
    return seedDemoScenarioAndRecalculate(projectKey);
  }

  const templates = buildDemoPermitTemplates(new Date());
  const recentSeeded = seededEntries.slice(-templates.length);
  const supersededSeeds = seededEntries.slice(0, -templates.length);
  const nextPermitsMap = { ...permitsMap };
  const movedBackKeys = [];

  for (const { issueKey } of supersededSeeds) {
    delete nextPermitsMap[issueKey];
    await removeOverrideRecord(projectKey, issueKey);
    await releaseJiraGate(issueKey);
  }

  for (let i = 0; i < recentSeeded.length; i += 1) {
    const existing = recentSeeded[i];
    const tpl = templates[i % templates.length];

    // Pull any previously In Progress / Done demo ticket back to Backlog / To Do
    const holdMove = await transitionIssueToHold(existing.issueKey, false);
    if (holdMove.transitioned) {
      movedBackKeys.push(`${existing.issueKey} (${holdMove.fromStatus} -> ${holdMove.toStatus})`);
    }

    nextPermitsMap[existing.issueKey] = {
      ...existing,
      zoneId: tpl.zoneId,
      hazardClass: tpl.hazardClass,
      startTime: tpl.startTime,
      endTime: tpl.endTime,
      contractor: tpl.contractor,
      jiraStatus: holdMove.toStatus || existing.jiraStatus || 'Backlog',
      cancelled: false,
      updatedAt: new Date().toISOString(),
    };
    await removeOverrideRecord(projectKey, existing.issueKey);
  }

  await savePermitsMap(projectKey, nextPermitsMap);
  const state = await getEvaluatedProjectState(projectKey, { enforce: true, actor });

  await appendAuditLog(projectKey, {
    action: 'DEMO_SCENARIO_RESET',
    issueKey: null,
    actor,
    status: 'PROHIBITED',
    detail: `Reset ${recentSeeded.length} permits (${recentSeeded.map((p) => p.issueKey).join(', ')}) to initial colliding windows.${movedBackKeys.length ? ` Returned to hold: ${movedBackKeys.join(', ')}.` : ''}`,
  });

  state.auditLog = await getAuditLog(projectKey);
  return { state, resetKeys: recentSeeded.map((p) => p.issueKey), movedBackKeys };
}

/**
 * Switches facility topology preset (Cleanroom, Data Center, Refinery, Biotech Lab)
 * while preserving canonical bay/hazard IDs and recalculating all active workflow gates.
 */
export async function applySitePresetAndRecalculate(projectKey, presetId) {
  if (!INDUSTRY_PRESETS[presetId]) {
    throw new Error(`Unknown industry preset: ${presetId}`);
  }
  const actor = await getCurrentUserDisplayName();
  const nextConfig = createDefaultSiteConfig(projectKey, presetId);
  await saveSiteConfig(projectKey, nextConfig);

  const state = await getEvaluatedProjectState(projectKey, { enforce: true, actor });
  await appendAuditLog(projectKey, {
    action: 'SITE_PRESET_APPLIED',
    issueKey: null,
    actor,
    status: 'CLEAR',
    detail: `Switched site topology to ${nextConfig.industry}: ${nextConfig.siteName}.`,
  });
  state.auditLog = await getAuditLog(projectKey);
  return state;
}

/**
 * Updates a facility bay name, category, or site display title.
 */
export async function updateZoneDetailsAndRecalculate(projectKey, { zoneId, name, category, siteName }) {
  const actor = await getCurrentUserDisplayName();
  const config = await getSiteConfig(projectKey);

  if (siteName && siteName.trim()) {
    config.siteName = siteName.trim();
  }

  if (zoneId) {
    config.zones = (config.zones || []).map((z) =>
      z.id === zoneId
        ? {
            ...z,
            name: name && name.trim() ? name.trim() : z.name,
            category: category && category.trim() ? category.trim() : z.category,
          }
        : z
    );
  }

  await saveSiteConfig(projectKey, config);
  const state = await getEvaluatedProjectState(projectKey, {
    enforce: true,
    actor,
  });
  await appendAuditLog(projectKey, {
    action: 'ZONE_UPDATED',
    issueKey: null,
    actor,
    status: 'CLEAR',
    detail: zoneId
      ? `Updated ${zoneId} label to "${name}" (${category}).`
      : `Updated site name to "${config.siteName}".`,
  });
  state.auditLog = await getAuditLog(projectKey);
  return state;
}

/**
 * Adds, updates, or removes a physical adjacency barrier between two bays and
 * immediately recalculates all cross-bay collisions and Jira workflow gates.
 */
export async function toggleAdjacencyEdgeAndRecalculate(projectKey, { from, to, barrier, enabled }) {
  if (!from || !to || from === to) {
    throw new Error('Select two distinct bays to configure a shared physical barrier.');
  }
  const actor = await getCurrentUserDisplayName();
  const config = await getSiteConfig(projectKey);
  const existingIdx = (config.adjacencies || []).findIndex(
    (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from)
  );

  let detail = '';
  if (enabled === false || (enabled === undefined && existingIdx >= 0)) {
    if (existingIdx >= 0) {
      config.adjacencies.splice(existingIdx, 1);
    }
    detail = `Isolated ${from} from ${to} (removed shared physical adjacency barrier).`;
  } else {
    const cleanBarrier =
      (barrier && barrier.trim()) || `Shared physical partition (${from} / ${to})`;
    if (existingIdx >= 0) {
      config.adjacencies[existingIdx] = { from, to, barrier: cleanBarrier };
      detail = `Updated barrier between ${from} and ${to}: "${cleanBarrier}".`;
    } else {
      config.adjacencies.push({ from, to, barrier: cleanBarrier });
      detail = `Linked ${from} and ${to} via physical adjacency barrier: "${cleanBarrier}".`;
    }
  }

  await saveSiteConfig(projectKey, config);
  const state = await getEvaluatedProjectState(projectKey, {
    enforce: true,
    actor,
  });
  await appendAuditLog(projectKey, {
    action: 'TOPOLOGY_UPDATED',
    issueKey: null,
    actor,
    status: state.summary.prohibitedPairs > 0 ? 'PROHIBITED' : 'CLEAR',
    detail,
  });
  state.auditLog = await getAuditLog(projectKey);
  return state;
}

/**
 * Deterministic read-only What-If pre-check for a proposed permit before creating a Jira issue.
 */
export async function runWhatIfPreCheck(projectKey, { zoneId, hazardClass, startTime, endTime }) {
  const state = await getEvaluatedProjectState(projectKey);
  const { permit: proposed, problem } = checkPermitScope(
    { issueKey: 'PROPOSED', zoneId, hazardClass, startTime, endTime },
    state.config
  );
  if (problem) {
    throw new Error(problem);
  }
  const durationMinutes = Math.round((Date.parse(endTime) - Date.parse(startTime)) / 60000);
  const evaluation = evaluatePermit(proposed, state.permits, state.config);

  let safeSlot = null;
  if (evaluation.status !== 'CLEAR') {
    const clearSearch = findEarliestSafeWindow({
      zoneId,
      hazardClass,
      durationMinutes,
      earliestStart: startTime,
      allPermits: state.permits,
      siteConfig: state.config,
      avoidMitigate: true,
    });
    safeSlot = clearSearch.earliestSlot;
    if (!safeSlot) {
      const fallback = findEarliestSafeWindow({
        zoneId,
        hazardClass,
        durationMinutes,
        earliestStart: startTime,
        allPermits: state.permits,
        siteConfig: state.config,
        avoidMitigate: false,
      });
      safeSlot = fallback.earliestSlot;
    }
  }

  return {
    proposed,
    evaluation,
    safeSlot,
  };
}
