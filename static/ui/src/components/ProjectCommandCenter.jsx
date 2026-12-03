import React, { useEffect, useState, useCallback } from 'react';
import { callBackend, openJiraIssue } from '../api/bridge.js';
import ZoneFloorplan from './ZoneFloorplan.jsx';
import SimopsMatrix from './SimopsMatrix.jsx';
import OverrideDialog from './OverrideDialog.jsx';

function formatWindow(startIso, endIso) {
  if (!startIso || !endIso) return 'Unscheduled';
  const s = new Date(startIso);
  const e = new Date(endIso);
  const datePart = s.toISOString().slice(0, 10);
  const startTime = s.toISOString().slice(11, 16);
  const endTime = e.toISOString().slice(11, 16);
  return `${datePart} · ${startTime}–${endTime} UTC`;
}

export default function ProjectCommandCenter({ projectKey, onInspectIssue }) {
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('operations');
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callBackend('getSiteDashboard', { projectKey });
      setData(res);
    } catch (err) {
      setError(err.message || 'Unable to load SIMOPS Guard facility state.');
    } finally {
      setLoading(false);
    }
  }, [projectKey]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function runAction(label, fn) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fn();
      if (res?.state) {
        setData(res.state);
      } else if (res?.permits) {
        setData(res);
      }
      if (label) setNotice(label);
    } catch (err) {
      setError(err.message || 'Operation failed.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="sg-shell">
        <div className="sg-card">Loading facility SIMOPS posture for project {projectKey}...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="sg-shell">
        <div className="sg-banner danger">
          {error || 'Unable to load SIMOPS Guard.'}{' '}
          <button type="button" className="sg-btn sg-btn-sm" onClick={loadDashboard}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const hazardLabel = (id) =>
    data.config.hazards.find((h) => h.id === id)?.label || id;

  const filteredPermits = selectedZoneId
    ? data.permits.filter((p) => p.zoneId === selectedZoneId)
    : data.permits;

  return (
    <div className="sg-shell">
      <header className="sg-header">
        <div>
          <h1>SIMOPS Guard — {data.config.siteName}</h1>
          <p>
            Project <strong>{data.projectKey}</strong> · Deterministic spatial hazard exclusion and
            Jira workflow approval gate
          </p>
        </div>
        <div className="sg-actions">
          <button
            type="button"
            className="sg-btn"
            disabled={busy}
            onClick={() =>
              runAction('Recalculated all permits and synchronized Jira workflow gates.', () =>
                callBackend('recalculateAll', { projectKey })
              )
            }
          >
            Recalculate & Sync Gates
          </button>
          <button
            type="button"
            className="sg-btn sg-btn-primary"
            disabled={busy}
            onClick={() =>
              runAction(
                'Seeded 6 industrial Permit-to-Work tickets with live cross-zone collisions.',
                () => callBackend('seedDemoScenario', { projectKey })
              )
            }
          >
            Seed Industrial Demo
          </button>
        </div>
      </header>

      {error && <div className="sg-banner danger" style={{ marginTop: 12 }}>{error}</div>}
      {notice && <div className="sg-banner clear" style={{ marginTop: 12 }}>{notice}</div>}

      <section className="sg-posture-strip" aria-label="Facility safety posture">
        <div className={`sg-metric ${data.summary.blockedPermits > 0 ? 'danger' : ''}`}>
          <div className="sg-metric-label">Workflow-Blocked Permits</div>
          <div className="sg-metric-value tabular">{data.summary.blockedPermits}</div>
        </div>
        <div className={`sg-metric ${data.summary.prohibitedPairs > 0 ? 'danger' : ''}`}>
          <div className="sg-metric-label">Prohibited Collisions</div>
          <div className="sg-metric-value tabular">{data.summary.prohibitedPairs}</div>
        </div>
        <div className={`sg-metric ${data.summary.mitigationPermits > 0 ? 'warn' : ''}`}>
          <div className="sg-metric-label">Mitigation Advisories</div>
          <div className="sg-metric-value tabular">{data.summary.mitigationPermits}</div>
        </div>
        <div className="sg-metric">
          <div className="sg-metric-label">Active / Clear Permits</div>
          <div className="sg-metric-value tabular">
            {data.summary.clearPermits} / {data.summary.totalPermits}
          </div>
        </div>
      </section>

      <nav className="sg-tabs" role="tablist" aria-label="SIMOPS Command Center sections">
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'operations'}
          onClick={() => setActiveTab('operations')}
        >
          Floorplan & Permit Queue ({data.permits.length})
        </button>
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'matrix'}
          onClick={() => setActiveTab('matrix')}
        >
          SIMOPS Hazard Matrix
        </button>
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'audit'}
          onClick={() => setActiveTab('audit')}
        >
          Audit Ledger ({data.auditLog.length})
        </button>
      </nav>

      {activeTab === 'operations' && (
        <>
          <section className="sg-card">
            <div className="sg-card-head">
              <div>
                <h2>Facility Spatial Adjacency Floorplan</h2>
                <p>
                  Solid crimson lines mark active prohibited cross-zone collisions. Click any bay to
                  filter the permit queue below.
                </p>
              </div>
              {selectedZoneId && (
                <button
                  type="button"
                  className="sg-btn sg-btn-sm"
                  onClick={() => setSelectedZoneId(null)}
                >
                  Clear filter ({selectedZoneId})
                </button>
              )}
            </div>
            <ZoneFloorplan
              zones={data.config.zones}
              adjacencies={data.config.adjacencies}
              zoneStatus={data.zoneStatus}
              edgeConflicts={data.edgeConflicts}
              selectedZoneId={selectedZoneId}
              onSelectZone={setSelectedZoneId}
            />
          </section>

          <section className="sg-card">
            <div className="sg-card-head">
              <div>
                <h2>
                  Active Permit-to-Work Queue
                  {selectedZoneId ? ` — ${selectedZoneId}` : ''}
                </h2>
                <p>
                  Permits marked PROHIBITED are hard-blocked from Jira approval by the native
                  SIMOPS Guard Workflow Validator.
                </p>
              </div>
            </div>

            {filteredPermits.length === 0 ? (
              <div className="sg-empty">
                <h3>No permits scheduled in {selectedZoneId || `project ${projectKey}`}</h3>
                <p>
                  Open any Jira ticket and configure its SIMOPS Permit Gate panel, or click Seed
                  Industrial Demo to populate realistic cross-bay operations immediately.
                </p>
                <button
                  type="button"
                  className="sg-btn sg-btn-primary"
                  disabled={busy}
                  onClick={() =>
                    runAction('Seeded 6 industrial Permit-to-Work tickets.', () =>
                      callBackend('seedDemoScenario', { projectKey })
                    )
                  }
                >
                  Seed Industrial Demo
                </button>
              </div>
            ) : (
              <div className="sg-table-wrap">
                <table className="sg-table">
                  <thead>
                    <tr>
                      <th>Permit</th>
                      <th>Safety Gate</th>
                      <th>Bay & Hazard</th>
                      <th>Scheduled Window</th>
                      <th>Active Collisions</th>
                      <th>Resolution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPermits.map((permit) => {
                      const ev = permit.evaluation;
                      return (
                        <tr key={permit.issueKey}>
                          <td>
                            <button
                              type="button"
                              className="sg-link-btn tabular"
                              onClick={() =>
                                onInspectIssue
                                  ? onInspectIssue(permit.issueKey)
                                  : openJiraIssue(permit.issueKey)
                              }
                            >
                              {permit.issueKey}
                            </button>
                            <div style={{ fontSize: 12, color: '#44546f', marginTop: 2 }}>
                              {permit.summary}
                            </div>
                          </td>
                          <td>
                            <span className={`sg-badge ${ev.status}`}>
                              {ev.status.replace('_', ' ')}
                            </span>
                            {ev.overrideApplied && (
                              <div style={{ fontSize: 11, color: '#5e4db2', marginTop: 4 }}>
                                Signed by {ev.overrideApplied.approvedBy}
                              </div>
                            )}
                          </td>
                          <td>
                            <strong>{permit.zoneId}</strong>
                            <div style={{ fontSize: 12, color: '#44546f' }}>
                              {hazardLabel(permit.hazardClass)}
                            </div>
                          </td>
                          <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                            {formatWindow(permit.startTime, permit.endTime)}
                          </td>
                          <td>
                            {ev.collisions.length === 0 ? (
                              <span style={{ color: '#216e4e', fontSize: 12 }}>
                                No conflicting permits
                              </span>
                            ) : (
                              ev.collisions.map((c) => (
                                <div
                                  key={`${permit.issueKey}-${c.otherIssueKey}`}
                                  style={{ marginBottom: 6, fontSize: 12 }}
                                >
                                  <span className={`sg-badge ${c.rule}`} style={{ marginRight: 6 }}>
                                    {c.rule}
                                  </span>
                                  <strong>{c.otherIssueKey}</strong> ({c.otherZoneId} ·{' '}
                                  {c.spatialRelation === 'SAME_ZONE' ? 'same bay' : 'adjacent'}) ·{' '}
                                  <span className="tabular">{c.overlapMinutes}m</span>
                                  <div style={{ color: '#44546f', marginTop: 2 }}>{c.rationale}</div>
                                </div>
                              ))
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {ev.isBlocked && (
                                <>
                                  <button
                                    type="button"
                                    className="sg-btn sg-btn-primary sg-btn-sm"
                                    disabled={busy}
                                    onClick={() =>
                                      runAction(
                                        `Rescheduled ${permit.issueKey} to earliest collision-free slot.`,
                                        () =>
                                          callBackend('applySafeWindow', {
                                            projectKey,
                                            issueKey: permit.issueKey,
                                          })
                                      )
                                    }
                                  >
                                    Move to Safe Slot
                                  </button>
                                  <button
                                    type="button"
                                    className="sg-btn sg-btn-sm"
                                    disabled={busy}
                                    onClick={() => setOverrideTarget(permit)}
                                  >
                                    Safety Override
                                  </button>
                                </>
                              )}
                              {ev.status === 'OVERRIDDEN' && (
                                <button
                                  type="button"
                                  className="sg-btn sg-btn-danger sg-btn-sm"
                                  disabled={busy}
                                  onClick={() =>
                                    runAction(
                                      `Revoked override on ${permit.issueKey}; approval gate restored.`,
                                      () =>
                                        callBackend('revokeSafetyOverride', {
                                          projectKey,
                                          issueKey: permit.issueKey,
                                        })
                                    )
                                  }
                                >
                                  Revoke Override
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {activeTab === 'matrix' && (
        <SimopsMatrix
          hazards={data.config.hazards}
          matrix={data.config.matrix}
          busy={busy}
          onToggleRule={(ruleChange) =>
            runAction(
              `Updated ${ruleChange.hazardA} x ${ruleChange.hazardB} to ${ruleChange.rule}.`,
              () => callBackend('updateMatrixRule', { projectKey, ...ruleChange })
            )
          }
        />
      )}

      {activeTab === 'audit' && (
        <section className="sg-card">
          <div className="sg-card-head">
            <div>
              <h2>Immutable SIMOPS Audit Ledger</h2>
              <p>Every workflow gate evaluation, safe-window move, matrix edit, and Safety Officer override.</p>
            </div>
          </div>

          {data.auditLog.length === 0 ? (
            <div className="sg-empty">
              <h3>No audit events recorded yet</h3>
              <p>Actions taken in the Command Center or Issue Permit Gate appear here automatically.</p>
            </div>
          ) : (
            <div className="sg-table-wrap">
              <table className="sg-table">
                <thead>
                  <tr>
                    <th>Timestamp (UTC)</th>
                    <th>Action</th>
                    <th>Permit</th>
                    <th>Actor</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {data.auditLog.map((entry) => (
                    <tr key={entry.id}>
                      <td className="tabular" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        {entry.timestamp.replace('T', ' ').slice(0, 19)}
                      </td>
                      <td>
                        <span className={`sg-badge ${entry.status || 'CLEAR'}`}>
                          {entry.action}
                        </span>
                      </td>
                      <td className="tabular">{entry.issueKey || '—'}</td>
                      <td>{entry.actor}</td>
                      <td>{entry.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <OverrideDialog
        open={Boolean(overrideTarget)}
        permit={overrideTarget}
        busy={busy}
        onClose={() => setOverrideTarget(null)}
        onSubmit={async (payload) => {
          await runAction(
            `Recorded audited Safety Officer override for ${payload.issueKey}; approval gate unlocked.`,
            () => callBackend('recordSafetyOverride', { projectKey, ...payload })
          );
          setOverrideTarget(null);
        }}
      />
    </div>
  );
}
