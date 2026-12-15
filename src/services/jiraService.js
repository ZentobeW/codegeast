import apiPkg, { route } from '@forge/api';

const api = apiPkg?.default || apiPkg;
const SIMOPS_PROPERTY_KEY = 'simops_guard';

export class ProjectPermissionError extends Error {}

function getJiraClient(useApp = false) {
  return useApp ? api.asApp() : api.asUser();
}

export async function getCurrentUserDisplayName() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return 'Jira Operator';
    const me = await res.json();
    return me.displayName || me.emailAddress || 'Jira Operator';
  } catch {
    return 'Jira Operator';
  }
}

/**
 * Whether the current user holds `permission` on the project.
 * Consent errors from asUser() are left to propagate: Forge uses them to prompt the user.
 */
export async function hasProjectPermission(projectKey, permission) {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${permission}`,
    { headers: { Accept: 'application/json' } }
  );
  return Boolean(res.ok && (await res.json()).permissions?.[permission]?.havePermission);
}

/**
 * Throws unless the current user holds `permission` on the project. Forge storage is not
 * permission-checked by Jira, so every user-facing read or write of it must pass through here.
 */
export async function requireProjectPermission(projectKey, permission) {
  if (!(await hasProjectPermission(projectKey, permission))) {
    throw new ProjectPermissionError(
      `You need the ${permission} permission in Jira project ${projectKey}, or the project does not exist.`
    );
  }
}

export async function getIssueSummaryAndStatus(issueKey, useApp = false) {
  const client = getJiraClient(useApp);
  const res = await client.requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,project`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    return null;
  }
  const data = await res.json();
  return {
    issueKey: data.key,
    projectKey: data.fields?.project?.key || issueKey.split('-')[0],
    summary: data.fields?.summary || issueKey,
    jiraStatus: data.fields?.status?.name || 'Open',
    statusCategoryKey: data.fields?.status?.statusCategory?.key || 'new',
    assignee: data.fields?.assignee?.displayName || 'Unassigned',
  };
}

/**
 * Synchronizes the deterministic `simops_guard` Jira Entity Property on the issue.
 * The native `jira:workflowValidator` reads `issue.properties['simops_guard']`
 * to hard-block transitions whenever `status == 'PROHIBITED'`.
 */
export async function syncSimopsIssueProperty(issueKey, evaluation, permit, useApp = true) {
  const payload = {
    status: evaluation.status,
    isBlocked: evaluation.isBlocked,
    blockReason: evaluation.blockReason,
    zoneId: permit?.zoneId || null,
    hazardClass: permit?.hazardClass || null,
    startTime: permit?.startTime || null,
    endTime: permit?.endTime || null,
    prohibitedCount: evaluation.prohibitedCount,
    mitigateCount: evaluation.mitigateCount,
    evaluatedAt: new Date().toISOString(),
  };

  try {
    const client = getJiraClient(useApp);
    const res = await client.requestJira(
      route`/rest/api/3/issue/${issueKey}/properties/${SIMOPS_PROPERTY_KEY}`,
      {
        method: 'PUT',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    return res.ok;
  } catch (err) {
    console.error(`Failed syncing simops_guard property for ${issueKey}:`, err);
    return false;
  }
}

export async function postEvidenceComment(issueKey, title, lines, useApp = false) {
  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'panel',
          attrs: { panelType: 'warning' },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: title, marks: [{ type: 'strong' }] }],
            },
            ...lines.map((line) => ({
              type: 'paragraph',
              content: [{ type: 'text', text: line }],
            })),
          ],
        },
      ],
    },
  };

  try {
    const res = await getJiraClient(useApp).requestJira(
      route`/rest/api/3/issue/${issueKey}/comment`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    return res.ok;
  } catch (err) {
    console.error(`Failed posting evidence comment on ${issueKey}:`, err);
    return false;
  }
}

/**
 * Transitions a Jira issue back to a "To Do / Backlog" (statusCategory.key === 'new')
 * column when a newly introduced SIMOPS collision triggers an Emergency Stop-Work Hold
 * or when Demo Windows are reset. Works across any Jira workflow without hardcoded status names.
 */
export async function transitionIssueToHold(issueKey, useApp = false) {
  const client = getJiraClient(useApp);
  try {
    const meta = await getIssueSummaryAndStatus(issueKey, useApp);
    if (!meta) return { transitioned: false, reason: 'Issue not found' };
    if (meta.statusCategoryKey === 'new') {
      return { transitioned: false, alreadyInHold: true, status: meta.jiraStatus };
    }

    const transRes = await client.requestJira(
      route`/rest/api/3/issue/${issueKey}/transitions`,
      { headers: { Accept: 'application/json' } }
    );
    if (!transRes.ok) {
      return { transitioned: false, reason: `HTTP ${transRes.status}` };
    }
    const data = await transRes.json();
    const transitions = data.transitions || [];

    const holdTransition =
      transitions.find(
        (t) =>
          t.to?.statusCategory?.key === 'new' &&
          /backlog|to do|open|hold|pending/i.test(t.to?.name || t.name || '')
      ) || transitions.find((t) => t.to?.statusCategory?.key === 'new');

    if (!holdTransition) {
      return { transitioned: false, reason: 'No transition to To Do/Backlog status available' };
    }

    const execRes = await client.requestJira(
      route`/rest/api/3/issue/${issueKey}/transitions`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ transition: { id: holdTransition.id } }),
      }
    );

    if (!execRes.ok) {
      return { transitioned: false, reason: `Transition failed HTTP ${execRes.status}` };
    }

    return {
      transitioned: true,
      fromStatus: meta.jiraStatus,
      toStatus: holdTransition.to?.name || holdTransition.name,
    };
  } catch (err) {
    console.error(`Failed transitioning ${issueKey} to hold:`, err);
    return { transitioned: false, reason: err.message };
  }
}

/**
 * Asks Jira, as the current user, to move an issue into its first "In Progress" category status.
 * Returns whether Jira accepted it and, if not, Jira's own reason.
 */
export async function attemptStartTransition(issueKey) {
  const client = getJiraClient(false);
  const listRes = await client.requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    headers: { Accept: 'application/json' },
  });
  const transitions = listRes.ok ? (await listRes.json()).transitions || [] : [];
  const start = transitions.find((t) => t.to?.statusCategory?.key === 'indeterminate');
  if (!start) {
    return { accepted: false, transition: null, reason: 'no transition to an In Progress status is available to you' };
  }

  const res = await client.requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ transition: { id: start.id } }),
  });
  return { accepted: res.ok, transition: start.name, reason: res.ok ? '' : await res.text() };
}

async function resolveDefaultIssueTypeId(projectKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Unable to inspect project ${projectKey} (HTTP ${res.status})`);
  }
  const project = await res.json();
  const types = project.issueTypes || [];
  const preferred =
    types.find((t) => !t.subtask && /task|change|incident|service/i.test(t.name)) ||
    types.find((t) => !t.subtask) ||
    types[0];

  if (!preferred) {
    throw new Error(`Project ${projectKey} has no creatable issue types.`);
  }
  return preferred.id;
}

/**
 * 1-Click Demo Scenario Seeder: creates real Jira issues in the active project
 * representing 6 simultaneous industrial Permit-to-Work operations.
 */
export async function createDemoJiraIssues(projectKey, templates) {
  const issueTypeId = await resolveDefaultIssueTypeId(projectKey);
  const createdPermits = [];

  for (const tpl of templates) {
    const payload = {
      fields: {
        project: { key: projectKey },
        issuetype: { id: issueTypeId },
        summary: tpl.summary,
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: tpl.description }],
            },
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: `SIMOPS Scope — Zone: ${tpl.zoneId} | Hazard: ${tpl.hazardClass} | Window: ${tpl.startTime} to ${tpl.endTime} | Contractor: ${tpl.contractor}`,
                },
              ],
            },
          ],
        },
        labels: ['simops-ptw', tpl.zoneId.toLowerCase()],
      },
    };

    const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed creating demo issue (${tpl.seedId}): ${res.status} ${errText}`);
    }

    const created = await res.json();
    createdPermits.push({
      issueKey: created.key,
      projectKey,
      summary: tpl.summary,
      zoneId: tpl.zoneId,
      hazardClass: tpl.hazardClass,
      startTime: tpl.startTime,
      endTime: tpl.endTime,
      contractor: tpl.contractor,
      jiraStatus: 'Open',
      cancelled: false,
      seeded: true,
    });
  }

  return createdPermits;
}
