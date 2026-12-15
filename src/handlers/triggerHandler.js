import {
  getPermitsMap,
  savePermitsMap,
  removePermitRecord,
  removeOverrideRecord,
  appendAuditLog,
} from '../services/storageService.js';
import { getEvaluatedProjectState } from '../services/evaluationService.js';

// Triggers run without a user, so every Jira call they cause must be made as the app
const ENFORCE_AS_APP = { enforce: true, asApp: true, actor: 'Jira Event Trigger' };

/**
 * Keeps the facility SIMOPS posture synchronized automatically when Jira issues
 * are updated, completed/cancelled, or deleted outside the SIMOPS Guard UI.
 */
export async function triggerHandler(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;

  const projectKey = event?.issue?.fields?.project?.key || issueKey.split('-')[0];
  const permitsMap = await getPermitsMap(projectKey);
  const existing = permitsMap[issueKey];

  if (!existing) {
    return;
  }

  if (event.eventType === 'avi:jira:deleted:issue') {
    await removePermitRecord(projectKey, issueKey);
    await removeOverrideRecord(projectKey, issueKey);
    await getEvaluatedProjectState(projectKey, ENFORCE_AS_APP);
    await appendAuditLog(projectKey, {
      action: 'JIRA_ISSUE_DELETED',
      issueKey,
      actor: 'Jira Event Trigger',
      status: 'CLEAR',
      detail: `Issue ${issueKey} was deleted; adjacent bay collisions recalculated.`,
    });
    return;
  }

  const nextSummary = event?.issue?.fields?.summary || existing.summary;
  const nextStatus = event?.issue?.fields?.status?.name || existing.jiraStatus;
  const statusCategoryKey = event?.issue?.fields?.status?.statusCategory?.key;
  const isCompletedOrCancelled =
    statusCategoryKey === 'done' || /cancel|closed|complete/i.test(nextStatus || '');

  permitsMap[issueKey] = {
    ...existing,
    summary: nextSummary,
    jiraStatus: nextStatus,
    cancelled: isCompletedOrCancelled,
    updatedAt: new Date().toISOString(),
  };

  await savePermitsMap(projectKey, permitsMap);
  await getEvaluatedProjectState(projectKey, ENFORCE_AS_APP);
}
