import {
  createDefaultSiteConfig,
  buildDemoPermitTemplates,
  matrixPairKey,
} from '../../../../src/engine/constants.js';
import {
  evaluatePermit,
  evaluateSite,
  findEarliestSafeWindow,
} from '../../../../src/engine/simopsEngine.js';

let isForgeRuntime = false;
let forgeBridgeModule = null;

function hasForgeBridge() {
  return Boolean(globalThis.__bridge && globalThis.__bridge.callBridge);
}

async function loadForgeBridge() {
  if (!forgeBridgeModule) {
    forgeBridgeModule = await import('@forge/bridge');
  }
  return forgeBridgeModule;
}

// In-browser deterministic state used ONLY when previewing outside Jira Cloud (npm run dev:ui)
const localState = {
  projectKey: 'OPS',
  config: createDefaultSiteConfig('OPS'),
  permits: {},
  overrides: {},
  auditLog: [],
};

function initLocalDemoIfEmpty() {
  if (Object.keys(localState.permits).length > 0) return;
  const templates = buildDemoPermitTemplates(new Date());
  templates.forEach((tpl, i) => {
    const issueKey = `OPS-${101 + i}`;
    localState.permits[issueKey] = {
      ...tpl,
      issueKey,
      projectKey: 'OPS',
      jiraStatus: 'Pending Approval',
      cancelled: false,
    };
  });
  localState.auditLog.unshift({
    id: 'aud-local-init',
    timestamp: new Date().toISOString(),
    action: 'DEMO_SCENARIO_SEEDED',
    issueKey: null,
    actor: 'Local Preview Mode',
    status: 'PROHIBITED',
    detail: 'Loaded 6 industrial Permit-to-Work scenarios (OPS-101 to OPS-106) for local inspection.',
  });
}

function computeLocalDashboard() {
  const permitsList = Object.values(localState.permits).filter((p) => !p.cancelled);
  const evaluated = evaluateSite(permitsList, localState.config, localState.overrides);
  return {
    projectKey: localState.projectKey,
    config: localState.config,
    ...evaluated,
    auditLog: localState.auditLog,
    isSafetyOfficer: true,
    gateTest: null,
  };
}

export async function getAppContext() {
  if (hasForgeBridge()) {
    try {
      const { view } = await loadForgeBridge();
      const ctx = await Promise.race([
        view.getContext(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Forge bridge timeout')), 1500)
        ),
      ]);
      if (ctx && ctx.moduleKey) {
        isForgeRuntime = true;
        return {
          isForge: true,
          moduleKey: ctx.moduleKey,
          projectKey:
            ctx.extension?.project?.key ||
            (ctx.extension?.issue?.key ? ctx.extension.issue.key.split('-')[0] : 'OPS'),
          issueKey: ctx.extension?.issue?.key || null,
        };
      }
    } catch {
      // Fallback to standalone preview mode
    }
  }

  isForgeRuntime = false;
  initLocalDemoIfEmpty();
  return {
    isForge: false,
    moduleKey: 'simops-command-center',
    projectKey: 'OPS',
    issueKey: 'OPS-102',
  };
}

export async function openJiraIssue(issueKey) {
  if (isForgeRuntime) {
    const { router } = await loadForgeBridge();
    await router.open(`/browse/${issueKey}`);
  }
}

export async function callBackend(fnName, payload = {}) {
  if (isForgeRuntime) {
    const { invoke } = await loadForgeBridge();
    return invoke(fnName, payload);
  }

  // Standalone preview executes the exact same deterministic SIMOPS engine locally
  switch (fnName) {
    case 'getSiteDashboard':
    case 'recalculateAll':
      return computeLocalDashboard();

    case 'getIssuePermitState': {
      const dash = computeLocalDashboard();
      const issueKey = payload.issueKey || 'OPS-102';
      const permit = dash.permits.find((p) => p.issueKey === issueKey) || null;
      let safeSlotPreview = null;
      if (permit && permit.evaluation.isBlocked) {
        const durationMinutes = Math.max(
          15,
          Math.round((Date.parse(permit.endTime) - Date.parse(permit.startTime)) / 60000)
        );
        safeSlotPreview = findEarliestSafeWindow({
          zoneId: permit.zoneId,
          hazardClass: permit.hazardClass,
          durationMinutes,
          earliestStart: permit.startTime,
          allPermits: dash.permits,
          siteConfig: dash.config,
          excludeIssueKey: issueKey,
          avoidMitigate: true,
        });
        if (!safeSlotPreview.earliestSlot) {
          safeSlotPreview = findEarliestSafeWindow({
            zoneId: permit.zoneId,
            hazardClass: permit.hazardClass,
            durationMinutes,
            earliestStart: permit.startTime,
            allPermits: dash.permits,
            siteConfig: dash.config,
            excludeIssueKey: issueKey,
            avoidMitigate: false,
          });
        }
      }
      return {
        projectKey: dash.projectKey,
        issueKey,
        issueMeta: {
          issueKey,
          summary: permit?.summary || `${issueKey}: Unscheduled Permit`,
          jiraStatus: permit?.jiraStatus || 'Pending Approval',
        },
        permit,
        safeSlotPreview,
        config: dash.config,
        siteSummary: dash.summary,
        isSafetyOfficer: dash.isSafetyOfficer,
      };
    }

    case 'savePermit': {
      const p = payload.permit;
      localState.permits[p.issueKey] = {
        ...localState.permits[p.issueKey],
        ...p,
        jiraStatus: localState.permits[p.issueKey]?.jiraStatus || 'Pending Approval',
      };
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'PERMIT_SAVED',
        issueKey: p.issueKey,
        actor: 'Safety Engineer (Preview)',
        status: 'UPDATED',
        detail: `Scheduled ${p.hazardClass} in ${p.zoneId} (${p.startTime} to ${p.endTime}).`,
      });
      return computeLocalDashboard();
    }

    case 'deletePermit': {
      delete localState.permits[payload.issueKey];
      delete localState.overrides[payload.issueKey];
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'PERMIT_REMOVED',
        issueKey: payload.issueKey,
        actor: 'Safety Engineer (Preview)',
        status: 'CLEAR',
        detail: `Removed ${payload.issueKey} from active schedule.`,
      });
      return computeLocalDashboard();
    }

    case 'updateMatrixRule': {
      const key = matrixPairKey(payload.hazardA, payload.hazardB);
      const prev = localState.config.matrix[key] || { rule: 'ALLOW', scope: 'ADJACENT', rationale: '' };
      localState.config = {
        ...localState.config,
        matrix: {
          ...localState.config.matrix,
          [key]: {
            ...prev,
            rule: payload.rule || prev.rule,
            scope: payload.scope || prev.scope,
          },
        },
      };
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'MATRIX_UPDATED',
        issueKey: null,
        actor: 'Safety Officer (Preview)',
        status: payload.rule || prev.rule,
        detail: `Updated ${payload.hazardA} x ${payload.hazardB} to ${payload.rule || prev.rule} (${payload.scope || prev.scope}).`,
      });
      return computeLocalDashboard();
    }

    case 'applySafeWindow': {
      const dash = computeLocalDashboard();
      const target = dash.permits.find((p) => p.issueKey === payload.issueKey);
      if (!target) throw new Error(`Permit ${payload.issueKey} not found`);
      const durationMinutes = Math.max(
        15,
        Math.round((Date.parse(target.endTime) - Date.parse(target.startTime)) / 60000)
      );
      let slot = findEarliestSafeWindow({
        zoneId: target.zoneId,
        hazardClass: target.hazardClass,
        durationMinutes,
        earliestStart: target.startTime,
        allPermits: dash.permits,
        siteConfig: dash.config,
        excludeIssueKey: payload.issueKey,
        avoidMitigate: true,
      });
      if (!slot.earliestSlot && !payload.avoidMitigate) {
        slot = findEarliestSafeWindow({
          zoneId: target.zoneId,
          hazardClass: target.hazardClass,
          durationMinutes,
          earliestStart: target.startTime,
          allPermits: dash.permits,
          siteConfig: dash.config,
          excludeIssueKey: payload.issueKey,
          avoidMitigate: false,
        });
      }
      if (!slot.earliestSlot) throw new Error('No conflict-free slot available in 72h horizon');
      localState.permits[payload.issueKey] = {
        ...localState.permits[payload.issueKey],
        startTime: slot.earliestSlot.startTime,
        endTime: slot.earliestSlot.endTime,
      };
      delete localState.overrides[payload.issueKey];
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'SAFE_WINDOW_APPLIED',
        issueKey: payload.issueKey,
        actor: 'Safety Engineer (Preview)',
        status: 'CLEAR',
        detail: `Moved ${payload.issueKey} to conflict-free window ${slot.earliestSlot.startTime} - ${slot.earliestSlot.endTime}.`,
      });
      return { state: computeLocalDashboard(), appliedSlot: slot.earliestSlot };
    }

    case 'recordSafetyOverride': {
      const dash = computeLocalDashboard();
      const target = dash.permits.find((p) => p.issueKey === payload.issueKey);
      if (!target) throw new Error(`Permit ${payload.issueKey} not found`);
      localState.overrides[payload.issueKey] = {
        issueKey: payload.issueKey,
        approvedBy: 'Chief Safety Officer (Preview)',
        justification: payload.justification,
        mitigationControls: payload.mitigationControls || [],
        conflictFingerprint: target.evaluation.conflictFingerprint,
        createdAt: new Date().toISOString(),
      };
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'SAFETY_OVERRIDE_RECORDED',
        issueKey: payload.issueKey,
        actor: 'Chief Safety Officer (Preview)',
        status: 'OVERRIDDEN',
        detail: `Override recorded for ${payload.issueKey}: "${payload.justification}"`,
      });
      return computeLocalDashboard();
    }

    case 'revokeSafetyOverride': {
      delete localState.overrides[payload.issueKey];
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'SAFETY_OVERRIDE_REVOKED',
        issueKey: payload.issueKey,
        actor: 'Chief Safety Officer (Preview)',
        status: 'PROHIBITED',
        detail: `Revoked Safety Officer override on ${payload.issueKey}; workflow gate restored.`,
      });
      return computeLocalDashboard();
    }

    case 'seedDemoScenario':
    case 'resetDemoScenario': {
      localState.permits = {};
      localState.overrides = {};
      initLocalDemoIfEmpty();
      return {
        state: computeLocalDashboard(),
        createdKeys: Object.keys(localState.permits),
      };
    }

    case 'testWorkflowGate':
      throw new Error('The workflow gate can only be tested inside Jira.');

    case 'applySitePreset': {
      localState.config = createDefaultSiteConfig(localState.projectKey, payload.presetId);
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'SITE_PRESET_APPLIED',
        issueKey: null,
        actor: 'Safety Engineer (Preview)',
        status: 'CLEAR',
        detail: `Switched site topology to ${localState.config.industry}: ${localState.config.siteName}.`,
      });
      return computeLocalDashboard();
    }

    case 'updateZoneDetails': {
      if (payload.siteName && payload.siteName.trim()) {
        localState.config = { ...localState.config, siteName: payload.siteName.trim() };
      }
      if (payload.zoneId) {
        localState.config = {
          ...localState.config,
          zones: localState.config.zones.map((z) =>
            z.id === payload.zoneId
              ? {
                  ...z,
                  name: payload.name?.trim() || z.name,
                  category: payload.category?.trim() || z.category,
                }
              : z
          ),
        };
      }
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'ZONE_UPDATED',
        issueKey: null,
        actor: 'Safety Engineer (Preview)',
        status: 'CLEAR',
        detail: payload.zoneId
          ? `Updated ${payload.zoneId} to "${payload.name}" (${payload.category}).`
          : `Updated site name to "${localState.config.siteName}".`,
      });
      return computeLocalDashboard();
    }

    case 'toggleAdjacencyEdge': {
      const { from, to, barrier, enabled } = payload;
      const nextAdj = [...localState.config.adjacencies];
      const idx = nextAdj.findIndex(
        (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from)
      );
      let detail = '';
      if (enabled === false || (enabled === undefined && idx >= 0)) {
        if (idx >= 0) nextAdj.splice(idx, 1);
        detail = `Isolated ${from} from ${to} (removed shared physical adjacency barrier).`;
      } else {
        const cleanBarrier = (barrier && barrier.trim()) || `Shared partition (${from} / ${to})`;
        if (idx >= 0) {
          nextAdj[idx] = { from, to, barrier: cleanBarrier };
        } else {
          nextAdj.push({ from, to, barrier: cleanBarrier });
        }
        detail = `Linked ${from} and ${to} via barrier: "${cleanBarrier}".`;
      }
      localState.config = { ...localState.config, adjacencies: nextAdj };
      const dash = computeLocalDashboard();
      localState.auditLog.unshift({
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'TOPOLOGY_UPDATED',
        issueKey: null,
        actor: 'Safety Engineer (Preview)',
        status: dash.summary.prohibitedPairs > 0 ? 'PROHIBITED' : 'CLEAR',
        detail,
      });
      return computeLocalDashboard();
    }

    case 'runWhatIfCheck': {
      const dash = computeLocalDashboard();
      const durationMinutes = Math.round(
        (Date.parse(payload.endTime) - Date.parse(payload.startTime)) / 60000
      );
      if (Number.isNaN(durationMinutes) || durationMinutes <= 0) {
        throw new Error('Planned end time must be after planned start time.');
      }
      const proposed = {
        issueKey: 'PROPOSED',
        zoneId: payload.zoneId,
        hazardClass: payload.hazardClass,
        startTime: payload.startTime,
        endTime: payload.endTime,
      };
      const evaluation = evaluatePermit(proposed, dash.permits, dash.config);
      let safeSlot = null;
      if (evaluation.status !== 'CLEAR') {
        const res = findEarliestSafeWindow({
          zoneId: payload.zoneId,
          hazardClass: payload.hazardClass,
          durationMinutes,
          earliestStart: payload.startTime,
          allPermits: dash.permits,
          siteConfig: dash.config,
          avoidMitigate: true,
        });
        safeSlot = res.earliestSlot;
        if (!safeSlot) {
          const fallback = findEarliestSafeWindow({
            zoneId: payload.zoneId,
            hazardClass: payload.hazardClass,
            durationMinutes,
            earliestStart: payload.startTime,
            allPermits: dash.permits,
            siteConfig: dash.config,
            avoidMitigate: false,
          });
          safeSlot = fallback.earliestSlot;
        }
      }
      return { proposed, evaluation, safeSlot };
    }

    default:
      throw new Error(`Unknown resolver: ${fnName}`);
  }
}
