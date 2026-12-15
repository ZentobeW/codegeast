import test from 'node:test';
import assert from 'node:assert/strict';
import { resetForge } from './support/forgeDoubles.js';

const service = await import('../src/services/evaluationService.js');
const { triggerHandler } = await import('../src/handlers/triggerHandler.js');
const { savePermitsMap, saveSiteConfig } = await import('../src/services/storageService.js');
const { createDefaultSiteConfig } = await import('../src/engine/constants.js');
const { evaluatePermit } = await import('../src/engine/simopsEngine.js');

const window = { startTime: '2027-01-10T14:00:00.000Z', endTime: '2027-01-10T16:00:00.000Z' };
const venting = { issueKey: 'OPS-1', zoneId: 'BAY-1', hazardClass: 'FLAMMABLE_VENT', ...window };
const welding = { issueKey: 'OPS-2', zoneId: 'BAY-2', hazardClass: 'HOT_WORK', ...window };

async function site(permits, statuses) {
  const jira = resetForge();
  Object.assign(jira.statuses, statuses);
  await savePermitsMap('OPS', Object.fromEntries(permits.map((p) => [p.issueKey, p])));
  return jira;
}

const updated = (issueKey, name, categoryKey) => ({
  eventType: 'avi:jira:updated:issue',
  issue: {
    key: issueKey,
    fields: { project: { key: 'OPS' }, status: { name, statusCategory: { key: categoryKey } } },
  },
});

test('switching the site preset holds active work that becomes prohibited', async () => {
  const jira = await site([venting, welding], { 'OPS-1': 'Backlog', 'OPS-2': 'In Progress' });
  const isolated = createDefaultSiteConfig('OPS');
  await saveSiteConfig('OPS', { ...isolated, adjacencies: [] });

  const state = await service.applySitePresetAndRecalculate('OPS', 'ENERGY_REFINERY');

  assert.equal(jira.statuses['OPS-2'], 'Backlog');
  assert.deepEqual(state.heldIssues.map((h) => h.issueKey), ['OPS-2']);
});

test('moving a blocked permit to In Progress in Jira is reversed by the trigger as the app', async () => {
  const jira = await site([venting, welding], { 'OPS-1': 'Backlog', 'OPS-2': 'In Progress' });
  jira.userAvailable = false; // Jira event triggers run without a user

  await triggerHandler(updated('OPS-2', 'In Progress', 'indeterminate'));

  assert.equal(jira.statuses['OPS-2'], 'Backlog');
  assert.deepEqual(jira.comments, ['OPS-2']);
});

test('the trigger leaves allowed active work alone', async () => {
  const jira = await site([welding], { 'OPS-2': 'In Progress' });
  jira.userAvailable = false;
  await triggerHandler(updated('OPS-2', 'In Progress', 'indeterminate'));
  assert.equal(jira.statuses['OPS-2'], 'In Progress');
});

test('removing a permit holds a neighbour whose override no longer matches', async () => {
  const lift = { issueKey: 'OPS-3', zoneId: 'BAY-1', hazardClass: 'RADIATION_NDT', ...window };
  const jira = await site([venting, welding, lift], {
    'OPS-1': 'Backlog', 'OPS-2': 'In Progress', 'OPS-3': 'Backlog',
  });
  assert.equal(evaluatePermit(welding, [venting, lift], createDefaultSiteConfig('OPS')).prohibitedCount, 2);
  jira.statuses['OPS-2'] = 'Backlog';
  await service.recordOverrideAndRecalculate('OPS', { issueKey: 'OPS-2', justification: 'Fire watch is posted' });
  jira.statuses['OPS-2'] = 'In Progress';

  await service.deletePermitAndRecalculate('OPS', 'OPS-3');

  assert.equal(jira.statuses['OPS-2'], 'Backlog');
});
