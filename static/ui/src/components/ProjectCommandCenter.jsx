import React, { useEffect, useState, useCallback } from 'react';
import { callBackend, openJiraIssue } from '../api/bridge.js';
import ZoneFloorplan from './ZoneFloorplan.jsx';
import PermitTimeline from './PermitTimeline.jsx';
import SimopsMatrix from './SimopsMatrix.jsx';
import SiteTopologyEditor from './SiteTopologyEditor.jsx';
import OverrideDialog from './OverrideDialog.jsx';
import WhatIfDialog from './WhatIfDialog.jsx';
import { copyText } from '../utils/clipboard.js';
import { exportShiftBrief } from '../utils/exportBrief.js';
import skillMarkdown from '../../../../agent/skills/simops-safety-analyst/SKILL.md?raw';

function formatWindow(startIso, endIso) {
  if (!startIso || !endIso) return 'Unscheduled';
  const datePart = startIso.slice(0, 10);
  const startTime = startIso.slice(11, 16);
  const endTime = endIso.slice(11, 16);
  return `${datePart} ${startTime}-${endTime} UTC`;
}

const GATE_STATUS = {
  ACTIVE: { tone: 'clear', label: 'JIRA GATE ACTIVE' },
  NOT_ATTACHED: { tone: 'danger', label: 'JIRA GATE NOT ATTACHED' },
  UNTESTED: { tone: 'warn', label: 'JIRA GATE NOT TESTED' },
};

export default function ProjectCommandCenter({
  projectKey,
  onInspectIssue,
  theme,
  onToggleTheme,
}) {
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState('schedule');
  const [selectedZoneId, setSelectedZoneId] = useState(null);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [isSafetyOfficer, setIsSafetyOfficer] = useState(false);
  const [gateTest, setGateTest] = useState(null);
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
      setIsSafetyOfficer(res.isSafetyOfficer);
      setGateTest(res.gateTest);
    } catch (err) {
      setError(err.message || 'Unable to load SIMOPS Guard facility state.');
    } finally {
      setLoading(false);
    }
  }, [projectKey]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleTestGate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await callBackend('testWorkflowGate', { projectKey });
      await loadDashboard();
      if (res.gateTest.status === 'ACTIVE') {
        setNotice(`Workflow gate is active. ${res.detail}`);
      } else {
        setError(
          `Workflow gate is not attached. ${res.detail} Follow step 2 of the setup guide, then test again.`
        );
      }
    } catch (err) {
      setError(err.message || 'Unable to test the workflow gate.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopySkill() {
    setError(null);
    setNotice(null);
    if (await copyText(skillMarkdown)) {
      setNotice('Copied skill.md. Save it in the skills folder of your AI client.');
    } else {
      setError('Your browser blocked copying. Get SKILL.md from the GitHub repository instead.');
    }
  }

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
      <main className="sg-app">
        <div className="sg-plate">
          <div className="sg-plate-body">
            Loading spatial interlocks and Permit-to-Work schedule for project {projectKey}...
          </div>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="sg-app">
        <div className="sg-alert danger" role="alert">
          <span>{error || 'Unable to load SIMOPS Guard.'}</span>
          <button type="button" className="sg-btn sg-btn-sm" onClick={loadDashboard}>
            Retry Load
          </button>
        </div>
      </main>
    );
  }

  const gate = GATE_STATUS[gateTest?.status] || GATE_STATUS.UNTESTED;
  const hazardLabel = (id) => data.config.hazards.find((h) => h.id === id)?.label || id;
  const permitByKey = Object.fromEntries(data.permits.map((p) => [p.issueKey, p]));

  const filteredPermits = selectedZoneId
    ? data.permits.filter((p) => p.zoneId === selectedZoneId)
    : data.permits;

  const activeInterlocks = data.collisions.filter((c) => {
    if (!selectedZoneId) return true;
    return c.zoneA === selectedZoneId || c.zoneB === selectedZoneId;
  });

  const handleOpenIssue = (key) => {
    if (onInspectIssue) {
      onInspectIssue(key);
    } else {
      openJiraIssue(key);
    }
  };

  return (
    <main className="sg-app">
      <header className="sg-masthead">
        <div>
          <div className="sg-brand-row">
            <h1 className="sg-wordmark">SIMOPS GUARD</h1>
            <span className="sg-site-tag">
              PROJECT {data.projectKey} / {data.config.siteName}
            </span>
          </div>
          <p className="sg-subtitle">
            Simultaneous Operations hazard interlocks and Jira approval gates across physically
            adjacent facility bays.
          </p>
        </div>

        <div className="sg-masthead-right">
          <div className="sg-posture-line" aria-label="Live facility interlock counts">
            <span
              className={`sg-posture-pill ${data.summary.prohibitedPairs > 0 ? 'danger' : 'clear'}`}
            >
              {data.summary.prohibitedPairs} PROHIBITED{' '}
              {data.summary.prohibitedPairs === 1 ? 'BLOCK' : 'BLOCKS'}
            </span>
            <span className={`sg-posture-pill ${data.summary.blockedPermits > 0 ? 'danger' : ''}`}>
              {data.summary.blockedPermits} PERMITS HELD
            </span>
            {data.summary.mitigationPermits > 0 && (
              <span className="sg-posture-pill warn">
                {data.summary.mitigationPermits} MITIGATE
              </span>
            )}
            <span className="sg-posture-pill">
              {data.summary.clearPermits}/{data.summary.totalPermits} CLEAR
            </span>
            <span className={`sg-posture-pill ${gate.tone}`}>{gate.label}</span>
          </div>

          <div className="sg-toolbar">
            <button
              type="button"
              className="sg-btn sg-btn-sm"
              aria-pressed={theme === 'dark'}
              onClick={onToggleTheme}
            >
              {theme === 'dark' ? 'Switch to Light Plate' : 'Switch to Dark Console'}
            </button>
            <button
              type="button"
              className="sg-btn sg-btn-sm"
              disabled={busy}
              onClick={() => setWhatIfOpen(true)}
            >
              What-If Pre-Check
            </button>
            <button
              type="button"
              className="sg-btn sg-btn-sm"
              disabled={busy}
              onClick={async () => {
                const res = await exportShiftBrief(data);
                setNotice(
                  `Exported ${res.fileName}${res.copied ? ' and copied Markdown brief to clipboard.' : '.'}`
                );
              }}
            >
              Export Shift Brief
            </button>
            <button
              type="button"
              className="sg-btn sg-btn-sm"
              disabled={busy}
              onClick={() =>
                runAction('Recalculated facility bays and synchronized Jira workflow gates.', () =>
                  callBackend('recalculateAll', { projectKey })
                )
              }
            >
              Sync Workflow Gates
            </button>
            <button
              type="button"
              className="sg-btn sg-btn-primary sg-btn-sm"
              disabled={busy}
              onClick={() =>
                data.permits.length > 0
                  ? runAction(
                      'Reset existing demo permits back to initial colliding windows (zero duplicate issues).',
                      () => callBackend('resetDemoScenario', { projectKey })
                    )
                  : runAction(
                      'Seeded 6 industrial Permit-to-Work tickets with active cross-bay blocks.',
                      () => callBackend('seedDemoScenario', { projectKey })
                    )
              }
            >
              {data.permits.length > 0 ? 'Reset Demo Windows' : 'Seed 6 Industrial Permits'}
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="sg-alert danger" role="alert">
          <span>{error}</span>
          <button type="button" className="sg-btn sg-btn-sm" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="sg-alert clear" role="status">
          <span>{notice}</span>
          <button type="button" className="sg-btn sg-btn-sm" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <details className="sg-quickstart" open={gateTest?.status === 'NOT_ATTACHED'}>
        <summary>
          Setup & Judge Quick-Start: Wire Jira Workflow Validator, Rovo Agent & MCP (3 Steps)
        </summary>
        <ol className="sg-quickstart-steps">
          <li>
            <strong>Seed or Reset Permits:</strong> Click{' '}
            <em>{data.permits.length > 0 ? 'Reset Demo Windows' : 'Seed 6 Industrial Permits'}</em>{' '}
            above to create live cross-bay collisions (Bay 1 x Bay 2 and Bay 5 x Bay 6).
          </li>
          <li>
            <strong>Activate Hard Workflow Blocking:</strong> In Jira Space Settings, open{' '}
            <strong>Workflows</strong>, edit the incoming transition into{' '}
            <strong>In Progress</strong>, click <strong>Add Rule</strong>, select{' '}
            <strong>SIMOPS Guard Approval Gate</strong>, and click <strong>Update workflow</strong>.
            Dragging a blocked permit on your Kanban board will now be rejected natively by Jira.
            <div className="sg-quickstart-action">
              <button
                type="button"
                className="sg-btn sg-btn-sm"
                disabled={busy}
                onClick={handleTestGate}
              >
                Test Workflow Gate
              </button>
              <span>
                {gateTest
                  ? `Last tested on "${gateTest.transition}" with ${gateTest.issueKey}, ${gateTest.testedAt.slice(0, 16).replace('T', ' ')} UTC.`
                  : 'Asks Jira to start a blocked demo permit, and moves it back if Jira allows it.'}
              </span>
            </div>
          </li>
          <li>
            <strong>Try Rovo & MCP:</strong> Open <strong>Ask Rovo</strong>, select{' '}
            <strong>SIMOPS Schedule Coordinator</strong>, and ask it to check overlaps or find an
            open 2-hour window in Bay 2. Switch facility profiles anytime under{' '}
            <strong>06 / Site Topology</strong>.
            <div className="sg-quickstart-action">
              <button type="button" className="sg-btn sg-btn-sm" onClick={handleCopySkill}>
                Copy skill.md
              </button>
              <span>Teaches Cursor, Claude, and other MCP clients how to use the SIMOPS tools.</span>
            </div>
          </li>
        </ol>
      </details>

      {/* Asymmetric Control-Room Split: Focal Floorplan + Overlap Timeline Left, Interlock Resolution Rail Right */}
      <div className="sg-hero-split">
        <section className="sg-plate" aria-label="Facility spatial mimic panel">
          <div className="sg-plate-header">
            <div>
              <span className="sg-plate-index">01 / SPATIAL MIMIC PANEL</span>
              <h2 className="sg-plate-title">Facility Adjacency & Active Interlocks</h2>
            </div>
            {selectedZoneId && (
              <button
                type="button"
                className="sg-btn sg-btn-sm"
                onClick={() => setSelectedZoneId(null)}
              >
                Show All Bays (Filtered: {selectedZoneId})
              </button>
            )}
          </div>

          <div className="sg-plate-body">
            <ZoneFloorplan
              zones={data.config.zones}
              adjacencies={data.config.adjacencies}
              zoneStatus={data.zoneStatus}
              edgeConflicts={data.edgeConflicts}
              envelopeLabel={data.config.envelopeLabel}
              selectedZoneId={selectedZoneId}
              onSelectZone={setSelectedZoneId}
            />
            <PermitTimeline permits={filteredPermits} onInspectIssue={handleOpenIssue} />
          </div>
        </section>

        <aside className="sg-plate" aria-label="Live collision resolution queue">
          <div className="sg-plate-header">
            <div>
              <span className="sg-plate-index">02 / LIVE INTERLOCK RAIL</span>
              <h2 className="sg-plate-title">
                Active Collisions ({activeInterlocks.length})
              </h2>
            </div>
          </div>

          <div className="sg-plate-body">
            {data.permits.length === 0 ? (
              <div className="sg-empty">
                <h3>No permits loaded yet</h3>
                <p>
                  Seed 6 industrial permits or configure the SIMOPS Permit Gate panel on any Jira
                  ticket to inspect live cross-bay collisions.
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
                  Seed 6 Industrial Permits
                </button>
              </div>
            ) : activeInterlocks.length === 0 ? (
              <div className="sg-interlock-card clear">
                <div className="sg-interlock-top">
                  <span className="sg-badge CLEAR">ALL INTERLOCKS CLEAR</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem' }}>
                  No active hazard collisions detected
                  {selectedZoneId ? ` in ${selectedZoneId}` : ' across any adjacent bay'}. All
                  scheduled permits pass the Jira workflow approval gate.
                </p>
              </div>
            ) : (
              <div className="sg-interlock-list">
                {activeInterlocks.map((collision) => {
                  const permitB = permitByKey[collision.issueB];
                  const isProhibit = collision.rule === 'PROHIBIT';
                  const isOverridden =
                    permitByKey[collision.issueA]?.evaluation?.status === 'OVERRIDDEN' &&
                    permitB?.evaluation?.status === 'OVERRIDDEN';

                  return (
                    <article
                      key={collision.pairId}
                      className={`sg-interlock-card ${isProhibit ? '' : 'warn'}`}
                    >
                      <div className="sg-interlock-top">
                        <span className="sg-interlock-pair">
                          <button
                            type="button"
                            className="sg-link-btn"
                            onClick={() => handleOpenIssue(collision.issueA)}
                          >
                            {collision.issueA}
                          </button>{' '}
                          x{' '}
                          <button
                            type="button"
                            className="sg-link-btn"
                            onClick={() => handleOpenIssue(collision.issueB)}
                          >
                            {collision.issueB}
                          </button>
                        </span>
                        <span className={`sg-badge ${collision.rule}`}>
                          {isProhibit ? 'PROHIBITED' : 'MITIGATE'}
                        </span>
                      </div>

                      <p className="sg-interlock-meta">
                        <strong className="sg-mono">
                          {collision.zoneA} ({collision.hazardA.replace('_', ' ')})
                        </strong>{' '}
                        collides with{' '}
                        <strong className="sg-mono">
                          {collision.zoneB} ({collision.hazardB.replace('_', ' ')})
                        </strong>{' '}
                        for <strong className="sg-mono">{collision.overlapMinutes}m</strong> (
                        {collision.spatialRelation === 'SAME_ZONE'
                          ? 'Same bay'
                          : collision.barrier}
                        ).
                      </p>

                      <p className="sg-interlock-rationale">{collision.rationale}</p>

                      {isProhibit && permitB && !isOverridden && (
                        <div className="sg-interlock-actions">
                          <button
                            type="button"
                            className="sg-btn sg-btn-signal sg-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              runAction(
                                `Moved ${permitB.issueKey} to earliest conflict-free slot.`,
                                () =>
                                  callBackend('applySafeWindow', {
                                    projectKey,
                                    issueKey: permitB.issueKey,
                                  })
                              )
                            }
                          >
                            Move {permitB.issueKey} to Safe Slot
                          </button>
                          <button
                            type="button"
                            className="sg-btn sg-btn-sm"
                            disabled={busy}
                            onClick={() => setOverrideTarget(permitB)}
                          >
                            Override {permitB.issueKey}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Lower Operations Workspace */}
      <nav className="sg-tabs" role="tablist" aria-label="SIMOPS workspace views">
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'schedule'}
          onClick={() => setActiveTab('schedule')}
        >
          03 / Permit Schedule ({filteredPermits.length})
        </button>
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'matrix'}
          onClick={() => setActiveTab('matrix')}
        >
          04 / SIMOPS Hazard Matrix
        </button>
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'audit'}
          onClick={() => setActiveTab('audit')}
        >
          05 / Immutable Audit Ledger ({data.auditLog.length})
        </button>
        <button
          type="button"
          role="tab"
          className="sg-tab"
          aria-selected={activeTab === 'topology'}
          onClick={() => setActiveTab('topology')}
        >
          06 / Site Topology ({data.config.adjacencies.length} Walls)
        </button>
      </nav>

      {activeTab === 'schedule' && (
        <section className="sg-plate" aria-label="Permit schedule ledger">
          <div className="sg-plate-header">
            <div>
              <span className="sg-plate-index">03 / PERMIT LEDGER</span>
              <h2 className="sg-plate-title">
                Scheduled Permits{selectedZoneId ? ` in ${selectedZoneId}` : ''}
              </h2>
            </div>
            <span className="sg-mono" style={{ fontSize: '0.76rem', color: 'var(--sg-ink-muted)' }}>
              Workflow Validator blocks Jira transitions on PROHIBITED permits
            </span>
          </div>

          <div className="sg-plate-body">
            {filteredPermits.length === 0 ? (
              <div className="sg-empty">
                <h3>No permits match {selectedZoneId || `project ${projectKey}`}</h3>
                <p>Clear the bay filter or seed the industrial demo dataset to inspect permits.</p>
                {selectedZoneId ? (
                  <button
                    type="button"
                    className="sg-btn"
                    onClick={() => setSelectedZoneId(null)}
                  >
                    Show All Bays
                  </button>
                ) : (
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
                    Seed 6 Industrial Permits
                  </button>
                )}
              </div>
            ) : (
              <div className="sg-table-wrap">
                <table className="sg-table sg-table-responsive">
                  <thead>
                    <tr>
                      <th>Permit</th>
                      <th>Gate Status</th>
                      <th>Bay & Hazard</th>
                      <th>Window (UTC)</th>
                      <th>Collisions</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPermits.map((permit) => {
                      const ev = permit.evaluation;
                      return (
                        <tr key={permit.issueKey}>
                          <td data-label="Permit">
                            <button
                              type="button"
                              className="sg-link-btn"
                              onClick={() => handleOpenIssue(permit.issueKey)}
                            >
                              {permit.issueKey}
                            </button>
                            <div style={{ fontSize: '0.82rem', color: 'var(--sg-ink-muted)', marginTop: 2 }}>
                              {permit.summary}
                            </div>
                          </td>
                          <td data-label="Gate Status">
                            <span className={`sg-badge ${ev.status}`}>
                              {ev.status.replace('_', ' ')}
                            </span>
                            {ev.overrideApplied && (
                              <div
                                style={{
                                  fontSize: '0.76rem',
                                  color: 'var(--sg-override-fg)',
                                  marginTop: 4,
                                }}
                              >
                                Signed: {ev.overrideApplied.approvedBy}
                              </div>
                            )}
                          </td>
                          <td data-label="Bay & Hazard">
                            <strong className="sg-mono">{permit.zoneId}</strong>
                            <div style={{ fontSize: '0.8rem', color: 'var(--sg-ink-muted)' }}>
                              {hazardLabel(permit.hazardClass)}
                            </div>
                          </td>
                          <td data-label="Window (UTC)" className="sg-mono" style={{ whiteSpace: 'nowrap' }}>
                            {formatWindow(permit.startTime, permit.endTime)}
                          </td>
                          <td data-label="Collisions">
                            {ev.collisions.length === 0 ? (
                              <span style={{ color: 'var(--sg-clear-fg)', fontSize: '0.82rem' }}>
                                Clear
                              </span>
                            ) : (
                              ev.collisions.map((c) => (
                                <div key={c.otherIssueKey} style={{ marginBottom: 6, fontSize: '0.8rem' }}>
                                  <span className={`sg-badge ${c.rule}`} style={{ marginRight: 6 }}>
                                    {c.rule}
                                  </span>
                                  <strong className="sg-mono">{c.otherIssueKey}</strong> ({c.otherZoneId},{' '}
                                  <span className="sg-mono">{c.overlapMinutes}m</span>)
                                </div>
                              ))
                            )}
                          </td>
                          <td data-label="Action">
                            <div className="sg-toolbar">
                              {ev.isBlocked && (
                                <>
                                  <button
                                    type="button"
                                    className="sg-btn sg-btn-signal sg-btn-sm"
                                    disabled={busy}
                                    onClick={() =>
                                      runAction(
                                        `Rescheduled ${permit.issueKey} to earliest safe slot.`,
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
                                    disabled={busy || !isSafetyOfficer}
                                    title={
                                      isSafetyOfficer
                                        ? undefined
                                        : 'Requires the Safety Officer role (Jira project administrator)'
                                    }
                                    onClick={() => setOverrideTarget(permit)}
                                  >
                                    Override
                                  </button>
                                </>
                              )}
                              {ev.status === 'OVERRIDDEN' && (
                                <button
                                  type="button"
                                  className="sg-btn sg-btn-sm"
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
                              {!ev.isBlocked && ev.status !== 'OVERRIDDEN' && (
                                <button
                                  type="button"
                                  className="sg-btn sg-btn-sm"
                                  onClick={() => handleOpenIssue(permit.issueKey)}
                                >
                                  Inspect Gate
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
          </div>
        </section>
      )}

      {!isSafetyOfficer && (activeTab === 'matrix' || activeTab === 'topology') && (
        <div className="sg-alert warn" role="note">
          <span>
            View only. Changing safety rules or site topology requires the Safety Officer role
            (Jira project administrator).
          </span>
        </div>
      )}

      {activeTab === 'matrix' && (
        <SimopsMatrix
          hazards={data.config.hazards}
          matrix={data.config.matrix}
          busy={busy}
          readOnly={!isSafetyOfficer}
          onToggleRule={(ruleChange) =>
            runAction(
              `Updated ${ruleChange.hazardA} x ${ruleChange.hazardB} to ${ruleChange.rule} (${ruleChange.scope}).`,
              () => callBackend('updateMatrixRule', { projectKey, ...ruleChange })
            )
          }
        />
      )}

      {activeTab === 'audit' && (
        <section className="sg-plate" aria-label="Immutable audit ledger">
          <div className="sg-plate-header">
            <div>
              <span className="sg-plate-index">05 / AUDIT TRAIL</span>
              <h2 className="sg-plate-title">Immutable SIMOPS Audit Ledger</h2>
            </div>
          </div>

          <div className="sg-plate-body">
            {data.auditLog.length === 0 ? (
              <div className="sg-empty">
                <h3>No audit entries yet</h3>
                <p>Every permit change, safe-slot reschedule, matrix update, and override logs here.</p>
              </div>
            ) : (
              <div className="sg-table-wrap">
                <table className="sg-table sg-table-responsive">
                  <thead>
                    <tr>
                      <th>Timestamp (UTC)</th>
                      <th>Event</th>
                      <th>Permit</th>
                      <th>Actor</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.auditLog.map((entry) => (
                      <tr key={entry.id}>
                        <td data-label="Timestamp" className="sg-mono" style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                          {entry.timestamp.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td data-label="Event">
                          <span className={`sg-badge ${entry.status || 'CLEAR'}`}>
                            {entry.action}
                          </span>
                        </td>
                        <td data-label="Permit" className="sg-mono">
                          {entry.issueKey || 'SITE'}
                        </td>
                        <td data-label="Actor">{entry.actor}</td>
                        <td data-label="Detail">{entry.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {activeTab === 'topology' && (
        <SiteTopologyEditor
          config={data.config}
          busy={busy || !isSafetyOfficer}
          onApplyPreset={(presetId) =>
            runAction(`Switched site topology preset and recalculated all workflow gates.`, () =>
              callBackend('applySitePreset', { projectKey, presetId })
            )
          }
          onUpdateZone={(payload) =>
            runAction(`Saved facility and bay labels.`, () =>
              callBackend('updateZoneDetails', { projectKey, ...payload })
            )
          }
          onToggleAdjacency={(payload) =>
            runAction(
              payload.enabled === false
                ? `Isolated ${payload.from} from ${payload.to} and recalculated all permits.`
                : `Updated physical adjacency between ${payload.from} and ${payload.to}.`,
              () => callBackend('toggleAdjacencyEdge', { projectKey, ...payload })
            )
          }
        />
      )}

      <OverrideDialog
        open={Boolean(overrideTarget)}
        permit={overrideTarget}
        busy={busy}
        onClose={() => setOverrideTarget(null)}
        onSubmit={async (payload) => {
          await runAction(
            `Recorded Safety Officer override for ${payload.issueKey}; approval gate unlocked.`,
            () => callBackend('recordSafetyOverride', { projectKey, ...payload })
          );
          setOverrideTarget(null);
        }}
      />

      <WhatIfDialog
        open={whatIfOpen}
        projectKey={projectKey}
        config={data.config}
        onClose={() => setWhatIfOpen(false)}
      />
    </main>
  );
}
