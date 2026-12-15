import test from 'node:test';
import assert from 'node:assert/strict';
import { resetForge } from './support/forgeDoubles.js';

const {
  resetDemoScenarioAndRecalculate,
  savePermitAndRecalculate,
  seedDemoScenarioAndRecalculate,
} = await import('../src/services/evaluationService.js');
const { getPermitsMap, savePermitsMap } = await import('../src/services/storageService.js');

const userPermit = {
  issueKey: 'OPS-50',
  zoneId: 'BAY-3',
  hazardClass: 'HIGH_VOLTAGE',
  startTime: '2027-01-10T08:00:00.000Z',
  endTime: '2027-01-10T10:00:00.000Z',
};

test('resetting demo windows keeps permits the user scheduled', async () => {
  const jira = resetForge();
  jira.statuses['OPS-50'] = 'Backlog';
  await seedDemoScenarioAndRecalculate('OPS');
  await savePermitAndRecalculate('OPS', userPermit);

  const { state, resetKeys } = await resetDemoScenarioAndRecalculate('OPS');

  const kept = state.permits.find((p) => p.issueKey === 'OPS-50');
  assert.equal(kept?.startTime, userPermit.startTime);
  assert.equal(resetKeys.length, 6);
  assert.equal(resetKeys.includes('OPS-50'), false);
});

test('resetting drops superseded demo permits and releases their Jira gate', async () => {
  const jira = resetForge();
  await seedDemoScenarioAndRecalculate('OPS');
  await seedDemoScenarioAndRecalculate('OPS');
  assert.equal(jira.properties['OPS-1'].isBlocked, true);

  await resetDemoScenarioAndRecalculate('OPS');

  assert.deepEqual(Object.keys(await getPermitsMap('OPS')).sort(), [
    'OPS-10', 'OPS-11', 'OPS-12', 'OPS-7', 'OPS-8', 'OPS-9',
  ]);
  assert.equal(jira.properties['OPS-1'].isBlocked, false);
});

test('resetting seeds a new demo when only user permits exist, without losing them', async () => {
  resetForge();
  await savePermitsMap('OPS', { 'OPS-50': userPermit });

  const { state } = await resetDemoScenarioAndRecalculate('OPS');

  assert.equal(state.permits.length, 7);
});
