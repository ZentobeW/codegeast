import { PERMIT_STATUS } from '../engine/constants.js';
import { getEvaluatedProjectState } from './evaluationService.js';
import {
  attemptStartTransition,
  getCurrentUserDisplayName,
  getIssueSummaryAndStatus,
  syncSimopsIssueProperty,
  transitionIssueToHold,
} from './jiraService.js';
import { appendAuditLog, saveGateTest } from './storageService.js';

// Must match the errorMessage prefix of jira:workflowValidator in manifest.yml
const VALIDATOR_MESSAGE = 'SIMOPS GUARD BLOCK';

/**
 * Finds out whether the workflow validator is really attached by asking Jira to start a blocked
 * demo permit. Reading the workflow configuration instead would need an admin scope that every
 * installed site has to approve again. If Jira lets the permit through, it is moved back.
 */
export async function testWorkflowGate(projectKey) {
  const { permits } = await getEvaluatedProjectState(projectKey);
  const permit = await findWaitingDemoPermit(permits);
  if (!permit) {
    throw new Error(
      'The gate test needs a blocked demo permit that has not started. Click Reset Demo Windows first.'
    );
  }
  const { issueKey } = permit;

  if (!(await syncSimopsIssueProperty(issueKey, permit.evaluation, permit, true))) {
    throw new Error(`Could not write the SIMOPS gate property on ${issueKey}.`);
  }

  const attempt = await attemptStartTransition(issueKey);
  if (!attempt.accepted && !attempt.reason.includes(VALIDATOR_MESSAGE)) {
    throw new Error(`Gate test on ${issueKey} was inconclusive: ${attempt.reason}`);
  }

  const testedBy = await getCurrentUserDisplayName();
  const gateTest = {
    status: attempt.accepted ? 'NOT_ATTACHED' : 'ACTIVE',
    transition: attempt.transition,
    issueKey,
    testedBy,
    testedAt: new Date().toISOString(),
  };
  await saveGateTest(projectKey, gateTest);

  let detail = `Jira rejected "${attempt.transition}" on blocked permit ${issueKey}.`;
  if (attempt.accepted) {
    const hold = await transitionIssueToHold(issueKey, false);
    const movedBack = hold.transitioned || hold.alreadyInHold;
    detail = `Jira accepted "${attempt.transition}" on blocked permit ${issueKey}; ${
      movedBack ? 'it was moved back' : `move it back manually (${hold.reason})`
    }.`;
  }
  await appendAuditLog(projectKey, {
    action: 'WORKFLOW_GATE_TESTED',
    issueKey,
    actor: testedBy,
    status: attempt.accepted ? PERMIT_STATUS.PROHIBITED : PERMIT_STATUS.CLEAR,
    detail,
  });

  return { gateTest, detail };
}

async function findWaitingDemoPermit(permits) {
  for (const permit of permits) {
    if (!permit.seeded || permit.evaluation.status !== PERMIT_STATUS.PROHIBITED) continue;
    const meta = await getIssueSummaryAndStatus(permit.issueKey, false);
    if (meta?.statusCategoryKey === 'new') return permit;
  }
  return null;
}
