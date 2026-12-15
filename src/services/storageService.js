import { kvs } from '@forge/kvs';
import { createDefaultSiteConfig } from '../engine/constants.js';

const MAX_AUDIT_ENTRIES = 200;

function keyConfig(projectKey) {
  return `simops:config:${projectKey}`;
}

function keyPermits(projectKey) {
  return `simops:permits:${projectKey}`;
}

function keyOverrides(projectKey) {
  return `simops:overrides:${projectKey}`;
}

function keyAudit(projectKey) {
  return `simops:audit:${projectKey}`;
}

function keyGateTest(projectKey) {
  return `simops:gate:${projectKey}`;
}

export async function getSiteConfig(projectKey) {
  const saved = await kvs.get(keyConfig(projectKey));
  if (saved && saved.zones && saved.matrix) {
    return saved;
  }
  const initial = createDefaultSiteConfig(projectKey);
  await kvs.set(keyConfig(projectKey), initial);
  return initial;
}

export async function saveSiteConfig(projectKey, config) {
  const next = {
    ...config,
    projectKey,
    updatedAt: new Date().toISOString(),
  };
  await kvs.set(keyConfig(projectKey), next);
  return next;
}

export async function getPermitsMap(projectKey) {
  const data = await kvs.get(keyPermits(projectKey));
  return data && typeof data === 'object' ? data : {};
}

export async function savePermitsMap(projectKey, permitsMap) {
  await kvs.set(keyPermits(projectKey), permitsMap);
  return permitsMap;
}

export async function upsertPermitRecord(projectKey, permit) {
  const permitsMap = await getPermitsMap(projectKey);
  permitsMap[permit.issueKey] = {
    ...permitsMap[permit.issueKey],
    ...permit,
    updatedAt: new Date().toISOString(),
  };
  await savePermitsMap(projectKey, permitsMap);
  return permitsMap;
}

export async function removePermitRecord(projectKey, issueKey) {
  const permitsMap = await getPermitsMap(projectKey);
  if (permitsMap[issueKey]) {
    delete permitsMap[issueKey];
    await savePermitsMap(projectKey, permitsMap);
  }
  return permitsMap;
}

export async function getOverridesMap(projectKey) {
  const data = await kvs.get(keyOverrides(projectKey));
  return data && typeof data === 'object' ? data : {};
}

export async function setOverrideRecord(projectKey, issueKey, overrideRecord) {
  const overrides = await getOverridesMap(projectKey);
  overrides[issueKey] = overrideRecord;
  await kvs.set(keyOverrides(projectKey), overrides);
  return overrides;
}

export async function removeOverrideRecord(projectKey, issueKey) {
  const overrides = await getOverridesMap(projectKey);
  if (overrides[issueKey]) {
    delete overrides[issueKey];
    await kvs.set(keyOverrides(projectKey), overrides);
  }
  return overrides;
}

export async function getGateTest(projectKey) {
  return (await kvs.get(keyGateTest(projectKey))) || null;
}

export async function saveGateTest(projectKey, gateTest) {
  await kvs.set(keyGateTest(projectKey), gateTest);
}

export async function getAuditLog(projectKey) {
  const entries = await kvs.get(keyAudit(projectKey));
  return Array.isArray(entries) ? entries : [];
}

export async function appendAuditLog(projectKey, entry) {
  const entries = await getAuditLog(projectKey);
  const record = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const updated = [record, ...entries].slice(0, MAX_AUDIT_ENTRIES);
  await kvs.set(keyAudit(projectKey), updated);
  return record;
}
