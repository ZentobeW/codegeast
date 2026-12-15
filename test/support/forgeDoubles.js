import { register } from 'node:module';

/**
 * Replaces the `@forge/*` packages with in-memory doubles so handlers and services
 * can be tested without a Forge runtime. Import this file before importing any handler.
 */
const kvsSource = `
  const store = globalThis.__forge.kvs;
  export const kvs = {
    get: async (key) => structuredClone(store.get(key)),
    set: async (key, value) => void store.set(key, structuredClone(value)),
  };`;

const resolverSource = `
  export default class Resolver {
    functions = {};
    define(name, fn) { this.functions[name] = fn; }
    getDefinitions() { return this.functions; }
  }`;

const apiSource = `
  export const route = (parts, ...values) =>
    parts.reduce((out, part, i) => out + part + (i < values.length ? encodeURIComponent(values[i]) : ''), '');
  const client = (identity) => ({
    requestJira: (url, options = {}) => globalThis.__forge.requestJira(identity, url, options),
  });
  export default { asUser: () => client('user'), asApp: () => client('app') };`;

const toUrl = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
const doubles = {
  '@forge/kvs': toUrl(kvsSource),
  '@forge/resolver': toUrl(resolverSource),
  '@forge/api': toUrl(apiSource),
};

register(
  toUrl(`
    const doubles = ${JSON.stringify(doubles)};
    export const resolve = (specifier, context, next) =>
      doubles[specifier]
        ? { url: doubles[specifier], format: 'module', shortCircuit: true }
        : next(specifier, context);`)
);

const CATEGORY = { Backlog: 'new', 'In Progress': 'indeterminate', Done: 'done' };
const reply = (body, status = 200) => ({
  ok: status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

/** Clears all state. `permissions` maps a project key to what the current user may do there. */
export function resetForge({ permissions = {} } = {}) {
  const jira = {
    permissions,
    statuses: {},
    properties: {},
    comments: [],
    nextIssue: 1,
    userAvailable: true,
    validatorAttached: false,
    refuseTransitions: null,
  };

  async function requestJira(identity, url, { method = 'GET', body } = {}) {
    if (identity === 'user' && !jira.userAvailable) throw new Error('No user in this context');
    const { pathname, searchParams } = new URL(url, 'https://jira.test');
    const issueKey = pathname.match(/\/issue\/([^/]+)/)?.[1];

    if (pathname.endsWith('/myself')) return reply({ displayName: 'Test User' });
    if (pathname.endsWith('/mypermissions')) {
      const granted = identity === 'user' && jira.permissions[searchParams.get('projectKey')];
      if (!granted) return reply({ errorMessages: ['No project'] }, 404);
      const name = searchParams.get('permissions');
      return reply({ permissions: { [name]: { havePermission: granted.includes(name) } } });
    }
    if (pathname.includes('/project/')) return reply({ issueTypes: [{ id: '1', name: 'Task' }] });
    if (pathname.endsWith('/issue') && method === 'POST') {
      const key = `${JSON.parse(body).fields.project.key}-${jira.nextIssue++}`;
      jira.statuses[key] = 'Backlog';
      return reply({ key });
    }
    if (pathname.includes('/properties/')) {
      jira.properties[issueKey] = JSON.parse(body);
      return reply({});
    }
    if (pathname.endsWith('/comment')) {
      jira.comments.push(issueKey);
      return reply({});
    }
    if (pathname.endsWith('/transitions')) {
      const names = ['Backlog', 'In Progress'];
      if (method === 'POST') {
        const target = names[JSON.parse(body).transition.id];
        if (jira.refuseTransitions) return reply({ errorMessages: [jira.refuseTransitions] }, 400);
        const gate = jira.properties[issueKey];
        if (jira.validatorAttached && target === 'In Progress' && gate?.isBlocked) {
          return reply({ errorMessages: [`SIMOPS GUARD BLOCK: ${gate.blockReason}`] }, 400);
        }
        jira.statuses[issueKey] = target;
        return reply({});
      }
      return reply({
        transitions: names.map((name, id) => ({
          id: String(id),
          name,
          to: { name, statusCategory: { key: CATEGORY[name] } },
        })),
      });
    }
    const name = jira.statuses[issueKey];
    if (!name) return reply({}, 404);
    return reply({
      key: issueKey,
      fields: { summary: issueKey, status: { name, statusCategory: { key: CATEGORY[name] } } },
    });
  }

  globalThis.__forge.kvs.clear();
  globalThis.__forge.requestJira = requestJira;
  return jira;
}

globalThis.__forge = { kvs: new Map(), requestJira: null };
