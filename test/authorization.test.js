import test from 'node:test';
import assert from 'node:assert/strict';
import { resetForge } from './support/forgeDoubles.js';

const { resolverHandler } = await import('../src/handlers/resolver.js');
const { rovoCheckCollision, rovoFindSafeWindow, rovoGetSiteSummary } = await import(
  '../src/handlers/rovoActions.js'
);
const { getPermitsMap, getSiteConfig, savePermitsMap } = await import('../src/services/storageService.js');

const VIEWER = ['BROWSE_PROJECTS'];
const EDITOR = ['BROWSE_PROJECTS', 'EDIT_ISSUES'];
const OFFICER = [...EDITOR, 'ADMINISTER_PROJECTS'];
const READS = ['getSiteDashboard', 'getIssuePermitState', 'runWhatIfCheck'];
const permit = {
  issueKey: 'OPS-1',
  zoneId: 'BAY-1',
  hazardClass: 'FLAMMABLE_VENT',
  startTime: '2027-01-10T14:00:00.000Z',
  endTime: '2027-01-10T16:00:00.000Z',
};
const relaxRule = { hazardA: 'HOT_WORK', hazardB: 'FLAMMABLE_VENT', rule: 'ALLOW' };
const opsRule = async () => (await getSiteConfig('OPS')).matrix['FLAMMABLE_VENT::HOT_WORK'].rule;

const call = (name, payload, projectKey = 'OPS') =>
  resolverHandler[name]({ payload, context: { extension: { project: { key: projectKey } } } });

async function setup(permissions) {
  const jira = resetForge({ permissions });
  jira.statuses['OPS-1'] = 'Backlog';
  await savePermitsMap('OPS', { 'OPS-1': permit });
}

test('a projectKey in the payload cannot reach another project', async () => {
  await setup({ OPS: OFFICER, OTHER: OFFICER });

  const dashboard = await call('getSiteDashboard', { projectKey: 'OPS' }, 'OTHER');
  assert.equal(dashboard.projectKey, 'OTHER');
  assert.equal(dashboard.permits.length, 0);

  await call('updateMatrixRule', { projectKey: 'OPS', ...relaxRule }, 'OTHER');
  assert.equal(await opsRule(), 'PROHIBIT');
});

test('an issue from another project is rejected', async () => {
  await setup({ OPS: EDITOR, OTHER: EDITOR });
  await assert.rejects(call('savePermit', { permit }, 'OTHER'), /does not belong to project OTHER/);
  await assert.rejects(call('deletePermit', { issueKey: 'OPS-1' }, 'OTHER'), /does not belong/);

  // Two different keys in one payload must not slip the unchecked one through
  await call('savePermit', { issueKey: 'OTHER-1', permit }, 'OTHER');
  assert.deepEqual(Object.keys(await getPermitsMap('OTHER')), ['OTHER-1']);
});

test('viewers can read but every other resolver function refuses them', async () => {
  await setup({ OPS: VIEWER });
  assert.equal((await call('getSiteDashboard')).permits.length, 1);

  for (const name of Object.keys(resolverHandler).filter((n) => !READS.includes(n))) {
    await assert.rejects(call(name, { issueKey: 'OPS-1', permit, ...relaxRule }), /permission/, name);
  }
  assert.equal(await opsRule(), 'PROHIBIT');
});

test('editors can schedule and revoke, but not waive blocks or change safety rules', async () => {
  await setup({ OPS: EDITOR });
  await call('savePermit', { permit });
  await call('revokeSafetyOverride', { issueKey: 'OPS-1' });
  assert.equal((await call('getSiteDashboard')).isSafetyOfficer, false);

  const reserved = {
    recordSafetyOverride: { issueKey: 'OPS-1', justification: 'Fire watch is posted' },
    updateMatrixRule: relaxRule,
    applySitePreset: { presetId: 'ENERGY_REFINERY' },
    updateZoneDetails: { siteName: 'Renamed' },
    toggleAdjacencyEdge: { from: 'BAY-1', to: 'BAY-2' },
  };
  for (const [name, payload] of Object.entries(reserved)) {
    await assert.rejects(call(name, payload), /ADMINISTER_PROJECTS/, name);
  }
});

test('project administrators act as Safety Officer', async () => {
  await setup({ OPS: OFFICER });
  assert.equal((await call('getSiteDashboard')).isSafetyOfficer, true);
  await call('updateMatrixRule', relaxRule);
  assert.equal(await opsRule(), 'ALLOW');
});

test('a request without a Jira project context is refused', async () => {
  await setup({ OPS: EDITOR });
  await assert.rejects(resolverHandler.getSiteDashboard({ payload: { projectKey: 'OPS' }, context: {} }), /context/);
});

test('the issue panel works when Jira supplies only the issue in its context', async () => {
  await setup({ OPS: VIEWER });
  const context = { extension: { issue: { key: 'OPS-1' } } };
  const state = await resolverHandler.getIssuePermitState({ payload: {}, context });
  assert.equal(state.permit.issueKey, 'OPS-1');
});

test('agent and MCP tools reveal nothing about projects the user cannot browse', async () => {
  await setup({});
  for (const tool of [rovoCheckCollision, rovoFindSafeWindow, rovoGetSiteSummary]) {
    const result = await tool({ projectKey: 'OPS', ...permit, durationMinutes: 60 });
    assert.deepEqual(Object.keys(result), ['error']);
    assert.match(result.error, /permission/);
  }
});

test('agent and MCP tools work for users who can browse the project', async () => {
  await setup({ OPS: VIEWER });
  const result = await rovoGetSiteSummary({ projectKey: 'ops' });
  assert.equal(result.summary.totalPermits, 1);
});
