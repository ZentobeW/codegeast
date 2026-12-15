import test from 'node:test';
import assert from 'node:assert/strict';
import { resetForge } from './support/forgeDoubles.js';
import { createDefaultSiteConfig, PERMIT_STATUS } from '../src/engine/constants.js';
import {
  checkPermitScope,
  evaluatePermit,
  findEarliestSafeWindow,
} from '../src/engine/simopsEngine.js';

const { savePermitAndRecalculate, runWhatIfPreCheck } = await import(
  '../src/services/evaluationService.js'
);
const { getPermitsMap, savePermitsMap } = await import('../src/services/storageService.js');
const { rovoCheckCollision, rovoFindSafeWindow } = await import('../src/handlers/rovoActions.js');

const config = createDefaultSiteConfig('OPS');
const hotWork = {
  issueKey: 'OPS-2',
  zoneId: 'BAY-2',
  hazardClass: 'HOT_WORK',
  startTime: '2027-01-10T14:00:00.000Z',
  endTime: '2027-01-10T16:00:00.000Z',
};
const venting = { ...hotWork, issueKey: 'OPS-1', zoneId: 'BAY-1', hazardClass: 'FLAMMABLE_VENT' };
const proposal = { projectKey: 'OPS', ...hotWork, issueKey: undefined };

function siteWithVenting() {
  resetForge({ permissions: { OPS: ['BROWSE_PROJECTS', 'EDIT_ISSUES'] } });
  return savePermitsMap('OPS', { 'OPS-1': venting });
}

test('zone and hazard IDs are matched regardless of case, spaces, and punctuation', () => {
  for (const [zoneId, hazardClass] of [['bay-2', 'hot_work'], ['Bay 2', 'Hot Work'], [' BAY_2 ', 'HOT-WORK']]) {
    const { permit, problem } = checkPermitScope({ ...hotWork, zoneId, hazardClass }, config);
    assert.equal(problem, null);
    assert.equal(permit.zoneId, 'BAY-2');
    assert.equal(permit.hazardClass, 'HOT_WORK');
  }
});

test('a permit that cannot be evaluated is blocked, never reported CLEAR', () => {
  const broken = [
    { zoneId: 'BAY-99' },
    { zoneId: undefined },
    { hazardClass: 'WELDING' },
    { startTime: 'tomorrow' },
    { endTime: undefined },
    { endTime: hotWork.startTime },
  ];
  for (const change of broken) {
    const result = evaluatePermit({ ...hotWork, ...change }, [venting], config);
    assert.equal(result.status, PERMIT_STATUS.INVALID, JSON.stringify(change));
    assert.equal(result.isBlocked, true);
    assert.ok(result.blockReason);
  }
});

test('the safe-slot finder refuses unknown zones and hazards', () => {
  const search = { zoneId: 'BAY-2', hazardClass: 'HOT_WORK', durationMinutes: 60, earliestStart: hotWork.startTime, allPermits: [], siteConfig: config };
  assert.throws(() => findEarliestSafeWindow({ ...search, zoneId: 'BAY-99' }), /Unknown zone/);
  assert.throws(() => findEarliestSafeWindow({ ...search, hazardClass: 'WELDING' }), /Unknown hazard/);
});

test('saving an invalid permit is rejected and stores nothing', async () => {
  resetForge();
  await assert.rejects(savePermitAndRecalculate('OPS', { ...hotWork, zoneId: 'BAY-99' }), /Unknown zone/);
  assert.deepEqual(await getPermitsMap('OPS'), {});
});

test('What-If rejects an unknown zone', async () => {
  await siteWithVenting();
  await assert.rejects(runWhatIfPreCheck('OPS', { ...hotWork, zoneId: 'BAY-99' }), /Unknown zone/);
});

test('agent collision check understands "Bay 2" and reports the real block', async () => {
  await siteWithVenting();
  const result = await rovoCheckCollision({ ...proposal, zoneId: 'Bay 2', hazardClass: 'Hot Work' });
  assert.equal(result.status, 'PROHIBITED');
});

test('agent tools return an error listing valid IDs instead of a clearance', async () => {
  await siteWithVenting();
  const check = await rovoCheckCollision({ ...proposal, zoneId: 'BAY-99' });
  assert.match(check.error, /BAY-1.*BAY-6/);
  assert.equal(check.status, undefined);

  const slot = await rovoFindSafeWindow({ ...proposal, hazardClass: 'WELDING', durationMinutes: 60 });
  assert.match(slot.error, /HOT_WORK/);

  const badDate = await rovoFindSafeWindow({ ...proposal, durationMinutes: 60, earliestStart: 'soon' });
  assert.match(badDate.error, /earliestStart/);
});
