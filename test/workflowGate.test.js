import test from 'node:test';
import assert from 'node:assert/strict';
import { resetForge } from './support/forgeDoubles.js';

const { resolverHandler } = await import('../src/handlers/resolver.js');
const call = (name) =>
  resolverHandler[name]({ payload: {}, context: { extension: { project: { key: 'OPS' } } } });

async function seededSite() {
  const jira = resetForge({ permissions: { OPS: ['BROWSE_PROJECTS', 'EDIT_ISSUES'] } });
  await call('seedDemoScenario');
  return jira;
}

test('the gate is ACTIVE when Jira rejects a blocked permit with our message', async () => {
  const jira = await seededSite();
  jira.validatorAttached = true;
  assert.equal((await call('getSiteDashboard')).gateTest, null);

  const { gateTest } = await call('testWorkflowGate');

  assert.equal(gateTest.status, 'ACTIVE');
  assert.equal(gateTest.transition, 'In Progress');
  assert.deepEqual((await call('getSiteDashboard')).gateTest, gateTest);
});

test('the gate is NOT_ATTACHED when Jira lets a blocked permit through, and the permit is moved back', async () => {
  const jira = await seededSite();
  const { gateTest } = await call('testWorkflowGate');
  assert.equal(gateTest.status, 'NOT_ATTACHED');
  assert.equal(jira.statuses[gateTest.issueKey], 'Backlog');
});

test('a refusal for another reason proves nothing and keeps the last result', async () => {
  const jira = await seededSite();
  jira.refuseTransitions = 'Assignee is required';
  await assert.rejects(call('testWorkflowGate'), /Assignee is required/);
  assert.equal((await call('getSiteDashboard')).gateTest, null);
});

test('only demo permits are ever used for the test', async () => {
  const jira = await seededSite();
  for (const key of Object.keys(jira.statuses)) jira.statuses[key] = 'In Progress';
  await assert.rejects(call('testWorkflowGate'), /Reset Demo Windows/);
});
