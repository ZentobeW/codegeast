import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSiteConfig,
  buildDemoPermitTemplates,
  getPresetList,
  PERMIT_STATUS,
  RULES,
  matrixPairKey,
} from './constants.js';
import {
  computeTimeOverlap,
  getSpatialRelation,
  evaluatePermit,
  evaluateSite,
  findEarliestSafeWindow,
} from './simopsEngine.js';

test('computeTimeOverlap handles strict overlap and allows back-to-back shifts', () => {
  const overlap = computeTimeOverlap(
    '2026-12-04T13:00:00.000Z',
    '2026-12-04T16:00:00.000Z',
    '2026-12-04T14:00:00.000Z',
    '2026-12-04T16:30:00.000Z'
  );
  assert.equal(overlap.overlapMinutes, 120);
  assert.equal(overlap.overlapStart, '2026-12-04T14:00:00.000Z');
  assert.equal(overlap.overlapEnd, '2026-12-04T16:00:00.000Z');

  // Exactly back-to-back [13:00, 16:00) and [16:00, 18:00) must NOT collide
  const adjacentShifts = computeTimeOverlap(
    '2026-12-04T13:00:00.000Z',
    '2026-12-04T16:00:00.000Z',
    '2026-12-04T16:00:00.000Z',
    '2026-12-04T18:00:00.000Z'
  );
  assert.equal(adjacentShifts, null);
});

test('getSpatialRelation classifies same, adjacent, and isolated zones accurately', () => {
  const config = createDefaultSiteConfig('OPS');
  assert.equal(getSpatialRelation('BAY-1', 'BAY-1', config.adjacencies).relation, 'SAME_ZONE');
  assert.equal(getSpatialRelation('BAY-1', 'BAY-2', config.adjacencies).relation, 'ADJACENT_ZONE');
  assert.equal(getSpatialRelation('BAY-2', 'BAY-1', config.adjacencies).relation, 'ADJACENT_ZONE');
  assert.equal(getSpatialRelation('BAY-1', 'BAY-6', config.adjacencies).relation, 'ISOLATED');
});

test('adjacent-zone PROHIBIT rule blocks Hot Work in Bay 2 during Flammable Venting in Bay 1', () => {
  const config = createDefaultSiteConfig('OPS');
  const permits = [
    {
      issueKey: 'OPS-1',
      summary: 'Solvent Venting Bay 1',
      zoneId: 'BAY-1',
      hazardClass: 'FLAMMABLE_VENT',
      startTime: '2026-12-04T13:00:00.000Z',
      endTime: '2026-12-04T16:00:00.000Z',
    },
    {
      issueKey: 'OPS-2',
      summary: 'Hot Work Welding Bay 2',
      zoneId: 'BAY-2',
      hazardClass: 'HOT_WORK',
      startTime: '2026-12-04T14:00:00.000Z',
      endTime: '2026-12-04T16:30:00.000Z',
    },
  ];

  const evalRes = evaluatePermit(permits[1], permits, config);
  assert.equal(evalRes.status, PERMIT_STATUS.PROHIBITED);
  assert.equal(evalRes.isBlocked, true);
  assert.equal(evalRes.collisions.length, 1);
  assert.equal(evalRes.collisions[0].otherIssueKey, 'OPS-1');
  assert.equal(evalRes.collisions[0].spatialRelation, 'ADJACENT_ZONE');
  assert.equal(evalRes.collisions[0].overlapMinutes, 120);
  assert.match(evalRes.blockReason, /OPS-1/);
});

test('non-adjacent isolated bays allow otherwise incompatible hazards simultaneously', () => {
  const config = createDefaultSiteConfig('OPS');
  const permits = [
    {
      issueKey: 'OPS-1',
      zoneId: 'BAY-1',
      hazardClass: 'FLAMMABLE_VENT',
      startTime: '2026-12-04T13:00:00.000Z',
      endTime: '2026-12-04T16:00:00.000Z',
    },
    {
      issueKey: 'OPS-6',
      zoneId: 'BAY-6',
      hazardClass: 'HOT_WORK',
      startTime: '2026-12-04T14:00:00.000Z',
      endTime: '2026-12-04T16:00:00.000Z',
    },
  ];

  const evalRes = evaluatePermit(permits[1], permits, config);
  assert.equal(evalRes.status, PERMIT_STATUS.CLEAR);
  assert.equal(evalRes.isBlocked, false);
});

test('Safety Officer override unlocks matching conflict fingerprint but auto-invalidates if a new hazard appears', () => {
  const config = createDefaultSiteConfig('OPS');
  const p1 = {
    issueKey: 'OPS-1',
    zoneId: 'BAY-1',
    hazardClass: 'FLAMMABLE_VENT',
    startTime: '2026-12-04T13:00:00.000Z',
    endTime: '2026-12-04T16:00:00.000Z',
  };
  const p2 = {
    issueKey: 'OPS-2',
    zoneId: 'BAY-2',
    hazardClass: 'HOT_WORK',
    startTime: '2026-12-04T14:00:00.000Z',
    endTime: '2026-12-04T16:30:00.000Z',
  };

  const initial = evaluatePermit(p2, [p1, p2], config);
  assert.equal(initial.status, PERMIT_STATUS.PROHIBITED);

  const override = {
    approvedBy: 'Chief Safety Officer',
    justification: 'Verified positive pressure fire barrier and continuous LEL meter.',
    conflictFingerprint: initial.conflictFingerprint,
    createdAt: '2026-12-04T09:00:00.000Z',
  };

  const overridden = evaluatePermit(p2, [p1, p2], config, override);
  assert.equal(overridden.status, PERMIT_STATUS.OVERRIDDEN);
  assert.equal(overridden.isBlocked, false);

  // Add a NEW prohibited collision (NDT in adjacent Bay 5) -> old override MUST invalidate!
  const p3 = {
    issueKey: 'OPS-3',
    zoneId: 'BAY-5',
    hazardClass: 'RADIATION_NDT',
    startTime: '2026-12-04T15:00:00.000Z',
    endTime: '2026-12-04T16:00:00.000Z',
  };
  const invalidated = evaluatePermit(p2, [p1, p2, p3], config, override);
  assert.equal(invalidated.status, PERMIT_STATUS.PROHIBITED);
  assert.equal(invalidated.isBlocked, true);
  assert.equal(invalidated.overrideStale, true);
});

test('findEarliestSafeWindow skips colliding intervals and yields exact first conflict-free slot', () => {
  const config = createDefaultSiteConfig('OPS');
  const permits = [
    {
      issueKey: 'OPS-1',
      zoneId: 'BAY-1',
      hazardClass: 'FLAMMABLE_VENT',
      startTime: '2026-12-04T13:00:00.000Z',
      endTime: '2026-12-04T16:00:00.000Z',
    },
    {
      issueKey: 'OPS-2',
      zoneId: 'BAY-2',
      hazardClass: 'HOT_WORK',
      startTime: '2026-12-04T14:00:00.000Z',
      endTime: '2026-12-04T16:30:00.000Z',
    },
  ];

  const slotResult = findEarliestSafeWindow({
    zoneId: 'BAY-2',
    hazardClass: 'HOT_WORK',
    durationMinutes: 150,
    earliestStart: '2026-12-04T14:00:00.000Z',
    allPermits: permits,
    siteConfig: config,
    excludeIssueKey: 'OPS-2',
  });

  assert.equal(slotResult.earliestSlot.startTime, '2026-12-04T16:00:00.000Z');
  assert.equal(slotResult.earliestSlot.endTime, '2026-12-04T18:30:00.000Z');

  // Verify moving OPS-2 to the suggested slot resolves the collision completely
  const rescheduled = {
    ...permits[1],
    startTime: slotResult.earliestSlot.startTime,
    endTime: slotResult.earliestSlot.endTime,
  };
  const recheck = evaluatePermit(rescheduled, [permits[0], rescheduled], config);
  assert.equal(recheck.status, PERMIT_STATUS.CLEAR);
  assert.equal(recheck.isBlocked, false);
});

test('evaluateSite computes complete demo posture and reflects live matrix edits', () => {
  const config = createDefaultSiteConfig('OPS');
  const demoPermits = buildDemoPermitTemplates(new Date('2026-12-03T12:00:00.000Z')).map(
    (tpl, idx) => ({
      ...tpl,
      issueKey: `OPS-${idx + 1}`,
    })
  );

  const siteResult = evaluateSite(demoPermits, config);
  assert.equal(siteResult.summary.totalPermits, 6);
  assert.equal(siteResult.summary.prohibitedPairs, 2);
  assert.equal(siteResult.summary.blockedPermits, 4);
  assert.equal(siteResult.summary.clearPermits, 1);

  // Relaxing HOT_WORK x FLAMMABLE_VENT to ALLOW immediately clears that pair
  config.matrix[matrixPairKey('HOT_WORK', 'FLAMMABLE_VENT')] = {
    rule: RULES.ALLOW,
    scope: 'ADJACENT',
    rationale: 'Test relaxation',
  };
  const relaxedResult = evaluateSite(demoPermits, config);
  assert.equal(relaxedResult.summary.prohibitedPairs, 1);
  assert.equal(relaxedResult.summary.blockedPermits, 2);
});

test('all 4 specialized industry presets construct valid 6-bay configs', () => {
  const presets = getPresetList();
  assert.equal(presets.length, 4);
  for (const p of presets) {
    const cfg = createDefaultSiteConfig('OPS', p.id);
    assert.equal(cfg.zones.length, 6);
    assert.equal(cfg.hazards.length, 6);
    assert.ok(cfg.adjacencies.length >= 6);
    assert.ok(cfg.envelopeLabel.length > 5);
  }
});

test('toggling a physical adjacency wall dynamically clears or triggers cross-bay blocks', () => {
  const config = createDefaultSiteConfig('OPS', 'HYPERSCALE_DATACENTER');
  const permits = [
    {
      issueKey: 'OPS-1',
      zoneId: 'BAY-1',
      hazardClass: 'FLAMMABLE_VENT',
      startTime: '2026-12-04T13:00:00.000Z',
      endTime: '2026-12-04T16:00:00.000Z',
    },
    {
      issueKey: 'OPS-2',
      zoneId: 'BAY-2',
      hazardClass: 'HOT_WORK',
      startTime: '2026-12-04T14:00:00.000Z',
      endTime: '2026-12-04T16:30:00.000Z',
    },
  ];

  // Adjacent by default -> PROHIBITED
  assert.equal(evaluatePermit(permits[1], permits, config).status, PERMIT_STATUS.PROHIBITED);

  // Remove physical wall between BAY-1 and BAY-2 -> CLEAR
  config.adjacencies = config.adjacencies.filter(
    (e) => !((e.from === 'BAY-1' && e.to === 'BAY-2') || (e.from === 'BAY-2' && e.to === 'BAY-1'))
  );
  assert.equal(evaluatePermit(permits[1], permits, config).status, PERMIT_STATUS.CLEAR);
});
