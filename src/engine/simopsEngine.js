import {
  RULES,
  SCOPES,
  PERMIT_STATUS,
  matrixPairKey,
} from './constants.js';

const RULE_PRIORITY = {
  [RULES.ALLOW]: 0,
  [RULES.MITIGATE]: 1,
  [RULES.PROHIBIT]: 2,
};

/**
 * Computes half-open time-window intersection [startA, endA) ∩ [startB, endB).
 * Adjacent shifts (e.g., 14:00-16:00 and 16:00-18:00) do not overlap.
 */
export function computeTimeOverlap(startA, endA, startB, endB) {
  const sA = Date.parse(startA);
  const eA = Date.parse(endA);
  const sB = Date.parse(startB);
  const eB = Date.parse(endB);

  if ([sA, eA, sB, eB].some(Number.isNaN) || eA <= sA || eB <= sB) {
    return null;
  }

  const overlapStart = Math.max(sA, sB);
  const overlapEnd = Math.min(eA, eB);

  if (overlapStart >= overlapEnd) {
    return null;
  }

  return {
    overlapStart: new Date(overlapStart).toISOString(),
    overlapEnd: new Date(overlapEnd).toISOString(),
    overlapMinutes: Math.round((overlapEnd - overlapStart) / 60000),
  };
}

/**
 * Determines spatial relationship between two facility zones.
 * Returns { relation: 'SAME_ZONE' | 'ADJACENT_ZONE' | 'ISOLATED', barrier: string | null }
 */
export function getSpatialRelation(zoneA, zoneB, adjacencies = []) {
  if (!zoneA || !zoneB) {
    return { relation: 'ISOLATED', barrier: null };
  }
  if (zoneA === zoneB) {
    return { relation: 'SAME_ZONE', barrier: 'Shared physical work bay' };
  }
  const edge = adjacencies.find(
    (e) =>
      (e.from === zoneA && e.to === zoneB) ||
      (e.from === zoneB && e.to === zoneA)
  );
  if (edge) {
    return {
      relation: 'ADJACENT_ZONE',
      barrier: edge.barrier || 'Adjacent zone boundary',
    };
  }
  return { relation: 'ISOLATED', barrier: null };
}

/**
 * Resolves the effective SIMOPS rule for a pair of hazards given spatial proximity.
 */
export function resolveEffectiveRule(hazardA, hazardB, spatialRelation, matrix = {}) {
  if (spatialRelation === 'ISOLATED') {
    return {
      rule: RULES.ALLOW,
      rationale: 'Zones are physically isolated (non-adjacent).',
    };
  }

  const entry = matrix[matrixPairKey(hazardA, hazardB)];
  if (!entry) {
    return {
      rule: RULES.ALLOW,
      rationale: 'No incompatibility restriction defined for this hazard pair.',
    };
  }

  if (spatialRelation === 'SAME_ZONE' || entry.scope === SCOPES.ADJACENT) {
    return {
      rule: entry.rule,
      rationale: entry.rationale || 'Configured SIMOPS compatibility restriction.',
    };
  }

  // SAME_ONLY rules downgrade one severity tier across an adjacent physical partition
  if (entry.rule === RULES.PROHIBIT) {
    return {
      rule: RULES.MITIGATE,
      rationale: `${entry.rationale} (Adjacent bay: downgraded to controlled mitigation).`,
    };
  }

  return {
    rule: RULES.ALLOW,
    rationale: 'Same-zone restriction does not extend across adjacent partition.',
  };
}

/**
 * Produces a deterministic fingerprint of all collisions affecting a permit.
 * If any new colliding permit or hazard changes later, an existing Safety Officer
 * override automatically invalidates rather than silently masking a new risk.
 */
export function buildConflictFingerprint(collisions) {
  return collisions
    .map(
      (c) =>
        `${c.otherIssueKey}:${c.otherZoneId}:${c.otherHazardClass}:${c.rule}:${c.overlapStart}:${c.overlapEnd}`
    )
    .sort()
    .join('|');
}

function getZoneName(zones, zoneId) {
  return zones.find((z) => z.id === zoneId)?.name || zoneId;
}

function getHazardLabel(hazards, hazardId) {
  return hazards.find((h) => h.id === hazardId)?.label || hazardId;
}

const comparableId = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function resolveId(kind, value, options) {
  const wanted = comparableId(value);
  const match = wanted && options.find((o) => comparableId(o.id) === wanted);
  if (match) return { id: match.id, problem: null };
  const valid = options.map((o) => o.id).join(', ');
  return { id: value, problem: `Unknown ${kind} "${value ?? ''}". Valid IDs: ${valid}.` };
}

/**
 * Checks that a permit can be evaluated at all, and maps loose IDs ("Bay 2") to the configured ones.
 * `problem` is a readable reason, or null when the returned permit is safe to evaluate.
 */
export function checkPermitScope(permit, { zones = [], hazards = [] }) {
  const zone = resolveId('zone', permit?.zoneId, zones);
  const hazard = resolveId('hazard class', permit?.hazardClass, hazards);
  const hasWindow = Date.parse(permit?.endTime) > Date.parse(permit?.startTime);

  return {
    permit: { ...permit, zoneId: zone.id, hazardClass: hazard.id },
    problem:
      zone.problem ||
      hazard.problem ||
      (hasWindow ? null : 'Planned start and end must be valid times, with the end after the start.'),
  };
}

/**
 * Evaluates a single permit (existing or hypothetical) against all other permits in the project.
 * A permit that cannot be evaluated is blocked as INVALID: no answer must never read as CLEAR.
 */
export function evaluatePermit(inputPermit, allPermits, siteConfig, activeOverride = null) {
  const { zones = [], adjacencies = [], hazards = [], matrix = {} } = siteConfig;
  const collisions = [];

  const { permit: targetPermit, problem } = checkPermitScope(inputPermit, siteConfig);
  if (problem) {
    return {
      issueKey: targetPermit.issueKey || 'PROPOSED',
      status: PERMIT_STATUS.INVALID,
      isBlocked: true,
      collisions: [],
      prohibitedCount: 0,
      mitigateCount: 0,
      blockReason: problem,
      conflictFingerprint: '',
      overrideApplied: null,
      overrideStale: false,
    };
  }

  for (const other of allPermits) {
    if (!other || other.issueKey === targetPermit.issueKey) continue;
    if (other.archived || other.cancelled) continue;

    const overlap = computeTimeOverlap(
      targetPermit.startTime,
      targetPermit.endTime,
      other.startTime,
      other.endTime
    );
    if (!overlap) continue;

    const spatial = getSpatialRelation(targetPermit.zoneId, other.zoneId, adjacencies);
    if (spatial.relation === 'ISOLATED') continue;

    const { rule, rationale } = resolveEffectiveRule(
      targetPermit.hazardClass,
      other.hazardClass,
      spatial.relation,
      matrix
    );

    if (rule === RULES.ALLOW) continue;

    collisions.push({
      otherIssueKey: other.issueKey,
      otherSummary: other.summary || other.issueKey,
      otherZoneId: other.zoneId,
      otherZoneName: getZoneName(zones, other.zoneId),
      otherHazardClass: other.hazardClass,
      otherHazardLabel: getHazardLabel(hazards, other.hazardClass),
      spatialRelation: spatial.relation,
      barrier: spatial.barrier,
      rule,
      rationale,
      overlapStart: overlap.overlapStart,
      overlapEnd: overlap.overlapEnd,
      overlapMinutes: overlap.overlapMinutes,
    });
  }

  collisions.sort((a, b) => {
    const severityDiff = RULE_PRIORITY[b.rule] - RULE_PRIORITY[a.rule];
    if (severityDiff !== 0) return severityDiff;
    return a.otherIssueKey.localeCompare(b.otherIssueKey);
  });

  const prohibited = collisions.filter((c) => c.rule === RULES.PROHIBIT);
  const mitigated = collisions.filter((c) => c.rule === RULES.MITIGATE);
  const fingerprint = buildConflictFingerprint(collisions);

  let status = PERMIT_STATUS.CLEAR;
  let overrideApplied = null;
  let overrideStale = false;

  if (prohibited.length > 0) {
    if (activeOverride && activeOverride.conflictFingerprint === fingerprint) {
      status = PERMIT_STATUS.OVERRIDDEN;
      overrideApplied = activeOverride;
    } else {
      status = PERMIT_STATUS.PROHIBITED;
      if (activeOverride) overrideStale = true;
    }
  } else if (mitigated.length > 0) {
    if (activeOverride && activeOverride.conflictFingerprint === fingerprint) {
      status = PERMIT_STATUS.OVERRIDDEN;
      overrideApplied = activeOverride;
    } else {
      status = PERMIT_STATUS.MITIGATION_REQUIRED;
    }
  }

  const primaryBlock = prohibited[0] || null;
  const blockReason =
    status === PERMIT_STATUS.PROHIBITED && primaryBlock
      ? `${getHazardLabel(hazards, targetPermit.hazardClass)} in ${targetPermit.zoneId} collides with ${primaryBlock.otherIssueKey} (${primaryBlock.otherHazardLabel} in ${primaryBlock.otherZoneId}, ${primaryBlock.spatialRelation === 'SAME_ZONE' ? 'same zone' : 'adjacent zone'}, ${primaryBlock.overlapMinutes}m overlap). Reschedule or record Safety Officer override.`
      : null;

  return {
    issueKey: targetPermit.issueKey || 'PROPOSED',
    status,
    isBlocked: status === PERMIT_STATUS.PROHIBITED,
    collisions,
    prohibitedCount: prohibited.length,
    mitigateCount: mitigated.length,
    blockReason,
    conflictFingerprint: fingerprint,
    overrideApplied,
    overrideStale,
  };
}

/**
 * Evaluates all permits across a Jira project and computes facility-wide safety posture,
 * active zone statuses, and colliding adjacency edges for the SVG Floorplan.
 */
export function evaluateSite(permits, siteConfig, overridesByKey = {}) {
  const evaluatedPermits = permits.map((permit) => {
    const evaluation = evaluatePermit(
      permit,
      permits,
      siteConfig,
      overridesByKey[permit.issueKey] || null
    );
    return { ...permit, evaluation };
  });

  const zoneStatus = {};
  for (const zone of siteConfig.zones || []) {
    zoneStatus[zone.id] = {
      zoneId: zone.id,
      status: PERMIT_STATUS.CLEAR,
      permitCount: 0,
      prohibitedCount: 0,
      mitigateCount: 0,
    };
  }

  const edgeConflictMap = new Map();
  const uniqueCollisionPairs = new Map();

  for (const permit of evaluatedPermits) {
    const zs = zoneStatus[permit.zoneId];
    if (zs) {
      zs.permitCount += 1;
      zs.prohibitedCount += permit.evaluation.prohibitedCount;
      zs.mitigateCount += permit.evaluation.mitigateCount;
      if (permit.evaluation.isBlocked) {
        zs.status = PERMIT_STATUS.PROHIBITED;
      } else if (
        permit.evaluation.status === PERMIT_STATUS.MITIGATION_REQUIRED &&
        zs.status !== PERMIT_STATUS.PROHIBITED
      ) {
        zs.status = PERMIT_STATUS.MITIGATION_REQUIRED;
      } else if (
        permit.evaluation.status === PERMIT_STATUS.OVERRIDDEN &&
        zs.status === PERMIT_STATUS.CLEAR
      ) {
        zs.status = PERMIT_STATUS.OVERRIDDEN;
      }
    }

    for (const c of permit.evaluation.collisions) {
      const pairId = [permit.issueKey, c.otherIssueKey].sort().join('::');
      if (!uniqueCollisionPairs.has(pairId)) {
        uniqueCollisionPairs.set(pairId, {
          pairId,
          issueA: permit.issueKey,
          zoneA: permit.zoneId,
          hazardA: permit.hazardClass,
          issueB: c.otherIssueKey,
          zoneB: c.otherZoneId,
          hazardB: c.otherHazardClass,
          spatialRelation: c.spatialRelation,
          barrier: c.barrier,
          rule: c.rule,
          rationale: c.rationale,
          overlapStart: c.overlapStart,
          overlapEnd: c.overlapEnd,
          overlapMinutes: c.overlapMinutes,
        });
      }

      if (c.spatialRelation === 'ADJACENT_ZONE') {
        const edgeKey = [permit.zoneId, c.otherZoneId].sort().join('::');
        const existing = edgeConflictMap.get(edgeKey);
        if (!existing || RULE_PRIORITY[c.rule] > RULE_PRIORITY[existing.rule]) {
          edgeConflictMap.set(edgeKey, {
            edgeKey,
            from: permit.zoneId,
            to: c.otherZoneId,
            rule: c.rule,
            issueKeys: [permit.issueKey, c.otherIssueKey].sort(),
          });
        }
      }
    }
  }

  const allCollisions = Array.from(uniqueCollisionPairs.values()).sort(
    (a, b) => RULE_PRIORITY[b.rule] - RULE_PRIORITY[a.rule]
  );

  return {
    permits: evaluatedPermits,
    zoneStatus,
    edgeConflicts: Array.from(edgeConflictMap.values()),
    collisions: allCollisions,
    summary: {
      totalPermits: evaluatedPermits.length,
      blockedPermits: evaluatedPermits.filter((p) => p.evaluation.isBlocked).length,
      overriddenPermits: evaluatedPermits.filter(
        (p) => p.evaluation.status === PERMIT_STATUS.OVERRIDDEN
      ).length,
      mitigationPermits: evaluatedPermits.filter(
        (p) => p.evaluation.status === PERMIT_STATUS.MITIGATION_REQUIRED
      ).length,
      clearPermits: evaluatedPermits.filter(
        (p) => p.evaluation.status === PERMIT_STATUS.CLEAR
      ).length,
      prohibitedPairs: allCollisions.filter((c) => c.rule === RULES.PROHIBIT).length,
      mitigatePairs: allCollisions.filter((c) => c.rule === RULES.MITIGATE).length,
    },
  };
}

/**
 * Deterministic O(n log n) earliest collision-free time slot finder.
 * Finds up to `maxSuggestions` safe intervals starting on or after `earliestStart`.
 */
export function findEarliestSafeWindow({
  zoneId: zoneInput,
  hazardClass: hazardInput,
  durationMinutes,
  earliestStart,
  allPermits,
  siteConfig,
  excludeIssueKey = null,
  avoidMitigate = false,
  maxSuggestions = 3,
  horizonHours = 72,
}) {
  const zone = resolveId('zone', zoneInput, siteConfig.zones || []);
  const hazard = resolveId('hazard class', hazardInput, siteConfig.hazards || []);
  if (zone.problem || hazard.problem) {
    throw new Error(zone.problem || hazard.problem);
  }
  const zoneId = zone.id;
  const hazardClass = hazard.id;

  const durationMs = Math.max(15, Number(durationMinutes) || 60) * 60000;
  const startMs = Date.parse(earliestStart);
  if (Number.isNaN(startMs)) {
    throw new Error('Invalid earliestStart ISO 8601 timestamp');
  }

  // Round up to clean 15-minute boundary
  const stepMs = 15 * 60000;
  const alignedStartMs = Math.ceil(startMs / stepMs) * stepMs;
  const horizonEndMs = alignedStartMs + horizonHours * 3600000;

  const { adjacencies = [], matrix = {} } = siteConfig;
  const blockingIntervals = [];

  for (const other of allPermits) {
    if (!other || other.issueKey === excludeIssueKey) continue;
    if (other.archived || other.cancelled) continue;

    const spatial = getSpatialRelation(zoneId, other.zoneId, adjacencies);
    if (spatial.relation === 'ISOLATED') continue;

    const { rule } = resolveEffectiveRule(
      hazardClass,
      other.hazardClass,
      spatial.relation,
      matrix
    );

    const blocks =
      rule === RULES.PROHIBIT || (avoidMitigate && rule === RULES.MITIGATE);
    if (!blocks) continue;

    const s = Date.parse(other.startTime);
    const e = Date.parse(other.endTime);
    if (!Number.isNaN(s) && !Number.isNaN(e) && e > s && e > alignedStartMs) {
      blockingIntervals.push([s, e]);
    }
  }

  // Sort & merge overlapping blocking intervals
  blockingIntervals.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const interval of blockingIntervals) {
    if (merged.length === 0 || interval[0] > merged[merged.length - 1][1]) {
      merged.push([...interval]);
    } else {
      merged[merged.length - 1][1] = Math.max(
        merged[merged.length - 1][1],
        interval[1]
      );
    }
  }

  const suggestions = [];
  let cursor = alignedStartMs;

  for (const [blockStart, blockEnd] of merged) {
    while (cursor + durationMs <= blockStart && suggestions.length < maxSuggestions) {
      suggestions.push({
        startTime: new Date(cursor).toISOString(),
        endTime: new Date(cursor + durationMs).toISOString(),
        durationMinutes: Math.round(durationMs / 60000),
      });
      cursor += durationMs;
    }
    if (suggestions.length >= maxSuggestions) break;
    if (cursor < blockEnd) {
      cursor = Math.ceil(blockEnd / stepMs) * stepMs;
    }
  }

  while (cursor + durationMs <= horizonEndMs && suggestions.length < maxSuggestions) {
    suggestions.push({
      startTime: new Date(cursor).toISOString(),
      endTime: new Date(cursor + durationMs).toISOString(),
      durationMinutes: Math.round(durationMs / 60000),
    });
    cursor += durationMs;
  }

  return {
    zoneId,
    hazardClass,
    avoidMitigate,
    earliestSlot: suggestions[0] || null,
    alternatives: suggestions,
  };
}
