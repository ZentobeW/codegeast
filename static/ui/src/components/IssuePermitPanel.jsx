import React, { useEffect, useState, useCallback } from 'react';
import { callBackend, openJiraIssue } from '../api/bridge.js';
import OverrideDialog from './OverrideDialog.jsx';

function toLocalDateTimeInput(isoString) {
  if (!isoString) return '';
  return isoString.slice(0, 16);
}

function fromLocalDateTimeInput(val) {
  if (!val) return '';
  return val.length === 16 ? `${val}:00.000Z` : new Date(val).toISOString();
}

export default function IssuePermitPanel({ projectKey, issueKey, theme, onToggleTheme }) {
  const [state, setState] = useState(null);
  const [zoneId, setZoneId] = useState('BAY-2');
  const [hazardClass, setHazardClass] = useState('HOT_WORK');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [contractor, setContractor] = useState('');
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadIssue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callBackend('getIssuePermitState', { projectKey, issueKey });
      setState(res);
      if (res.permit) {
        setZoneId(res.permit.zoneId);
        setHazardClass(res.permit.hazardClass);
        setStartTime(toLocalDateTimeInput(res.permit.startTime));
        setEndTime(toLocalDateTimeInput(res.permit.endTime));
        setContractor(res.permit.contractor || '');
      } else {
        const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
        const dateStr = tomorrow.toISOString().slice(0, 10);
        setStartTime(`${dateStr}T14:00`);
        setEndTime(`${dateStr}T16:00`);
      }
    } catch (err) {
      setError(err.message || 'Unable to load permit safety status.');
    } finally {
      setLoading(false);
    }
  }, [projectKey, issueKey]);

  useEffect(() => {
    loadIssue();
  }, [loadIssue]);

  async function handleSave(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const isoStart = fromLocalDateTimeInput(startTime);
      const isoEnd = fromLocalDateTimeInput(endTime);
      if (Date.parse(isoEnd) <= Date.parse(isoStart)) {
        throw new Error('Planned end time must be after planned start time.');
      }
      await callBackend('savePermit', {
        projectKey,
        permit: {
          issueKey,
          summary: state?.issueMeta?.summary || issueKey,
          zoneId,
          hazardClass,
          startTime: isoStart,
          endTime: isoEnd,
          contractor,
        },
      });
      setNotice('Saved spatial parameters and synchronized Jira workflow validator.');
      await loadIssue();
    } catch (err) {
      setError(err.message || 'Unable to save permit parameters.');
    } finally {
      setBusy(false);
    }
  }

  async function handleApplySafeSlot() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await callBackend('applySafeWindow', { projectKey, issueKey });
      setNotice(
        `Moved ${issueKey} to ${res.appliedSlot.startTime.slice(0, 16).replace('T', ' ')} UTC. Workflow approval gate is now CLEAR.`
      );
      await loadIssue();
    } catch (err) {
      setError(err.message || 'Unable to apply safe window.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !state) {
    return (
      <main className="sg-issue-shell">
        <div className="sg-plate">
          <div className="sg-plate-body">Checking SIMOPS safety gate for {issueKey}...</div>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="sg-issue-shell">
        <div className="sg-alert danger" role="alert">
          <span>{error || 'Failed to load permit panel.'}</span>
          <button type="button" className="sg-btn sg-btn-sm" onClick={loadIssue}>
            Retry
          </button>
        </div>
      </main>
    );
  }

  const ev = state.permit?.evaluation;
  const alertClass =
    ev?.isBlocked
      ? 'danger'
      : ev?.status === 'MITIGATION_REQUIRED'
        ? 'warn'
        : ev?.status === 'OVERRIDDEN'
          ? 'override'
          : 'clear';

  return (
    <main className="sg-issue-shell">
      <div style={{ maxWidth: 920, margin: '0 auto' }}>
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <span className="sg-plate-index">SIMOPS PERMIT GATE / {issueKey}</span>
            <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
              {state.issueMeta?.summary || issueKey}
            </h1>
          </div>
          {onToggleTheme && (
            <button
              type="button"
              className="sg-btn sg-btn-sm"
              aria-pressed={theme === 'dark'}
              onClick={onToggleTheme}
            >
              {theme === 'dark' ? 'Light Plate' : 'Dark Console'}
            </button>
          )}
        </header>

        {error && (
          <div className="sg-alert danger" role="alert">
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="sg-alert clear" role="status">
            <span>{notice}</span>
          </div>
        )}

        {ev ? (
          <div className={`sg-alert ${alertClass}`}>
            <div style={{ flex: '1 1 320px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span className={`sg-badge ${ev.status}`}>{ev.status.replace('_', ' ')}</span>
                <strong>
                  {ev.isBlocked
                    ? 'Jira Approval Transition Blocked'
                    : 'Jira Approval Transition Permitted'}
                </strong>
              </div>
              {ev.blockReason && (
                <p style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>{ev.blockReason}</p>
              )}
              {ev.overrideApplied && (
                <p style={{ margin: '6px 0 0', fontSize: '0.84rem' }}>
                  Override signed by <strong>{ev.overrideApplied.approvedBy}</strong>:{' '}
                  {ev.overrideApplied.justification}
                </p>
              )}
            </div>

            <div className="sg-toolbar">
              {ev.isBlocked && state.safeSlotPreview?.earliestSlot && (
                <button
                  type="button"
                  className="sg-btn sg-btn-signal sg-btn-sm"
                  disabled={busy}
                  onClick={handleApplySafeSlot}
                >
                  Apply Safe Slot ({state.safeSlotPreview.earliestSlot.startTime.slice(11, 16)}-
                  {state.safeSlotPreview.earliestSlot.endTime.slice(11, 16)} UTC)
                </button>
              )}
              {ev.isBlocked && (
                <button
                  type="button"
                  className="sg-btn sg-btn-sm"
                  disabled={busy || !state.isSafetyOfficer}
                  title={
                    state.isSafetyOfficer
                      ? undefined
                      : 'Requires the Safety Officer role (Jira project administrator)'
                  }
                  onClick={() => setOverrideOpen(true)}
                >
                  Safety Officer Override
                </button>
              )}
              {ev.status === 'OVERRIDDEN' && (
                <button
                  type="button"
                  className="sg-btn sg-btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await callBackend('revokeSafetyOverride', { projectKey, issueKey });
                      setNotice('Safety Officer override revoked; workflow gate restored.');
                      await loadIssue();
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Revoke Override
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="sg-alert">
            <span>
              Not registered in SIMOPS Guard yet. Select a bay, hazard class, and window below to
              activate spatial interlock checks.
            </span>
          </div>
        )}

        {ev && ev.collisions.length > 0 && (
          <section className="sg-plate" style={{ marginBottom: 16 }}>
            <div className="sg-plate-header">
              <div>
                <span className="sg-plate-index">01 / ACTIVE INTERLOCKS</span>
                <h2 className="sg-plate-title">
                  Detected Cross-Zone Collisions ({ev.collisions.length})
                </h2>
              </div>
            </div>
            <div className="sg-plate-body">
              <div className="sg-interlock-list">
                {ev.collisions.map((c) => (
                  <div
                    key={c.otherIssueKey}
                    className={`sg-interlock-card ${c.rule === 'PROHIBIT' ? '' : 'warn'}`}
                  >
                    <div className="sg-interlock-top">
                      <span>
                        <span className={`sg-badge ${c.rule}`} style={{ marginRight: 8 }}>
                          {c.rule}
                        </span>
                        <button
                          type="button"
                          className="sg-link-btn"
                          onClick={() => openJiraIssue(c.otherIssueKey)}
                        >
                          {c.otherIssueKey}
                        </button>{' '}
                        <span>{c.otherSummary}</span>
                      </span>
                      <span className="sg-mono" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                        {c.overlapMinutes}m overlap
                      </span>
                    </div>
                    <p className="sg-interlock-rationale" style={{ marginBottom: 0 }}>
                      {c.otherZoneId} ({c.spatialRelation === 'SAME_ZONE' ? 'Same bay' : c.barrier})
                      : {c.otherHazardLabel}. {c.rationale}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <form className="sg-plate" onSubmit={handleSave}>
          <div className="sg-plate-header">
            <div>
              <span className="sg-plate-index">02 / PERMIT SCHEDULE</span>
              <h2 className="sg-plate-title">Spatial & Hazard Parameters</h2>
            </div>
          </div>

          <div className="sg-plate-body">
            <div className="sg-form-grid">
              <div className="sg-field">
                <label htmlFor="sg-zone">Facility Bay / Zone</label>
                <select id="sg-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                  {state.config.zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sg-field">
                <label htmlFor="sg-hazard">Hazard Class</label>
                <select
                  id="sg-hazard"
                  value={hazardClass}
                  onChange={(e) => setHazardClass(e.target.value)}
                >
                  {state.config.hazards.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sg-field">
                <label htmlFor="sg-start">Planned Start (UTC)</label>
                <input
                  id="sg-start"
                  type="datetime-local"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>

              <div className="sg-field">
                <label htmlFor="sg-end">Planned End (UTC)</label>
                <input
                  id="sg-end"
                  type="datetime-local"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>

              <div className="sg-field">
                <label htmlFor="sg-contractor">Executing Crew / Contractor</label>
                <input
                  id="sg-contractor"
                  type="text"
                  value={contractor}
                  onChange={(e) => setContractor(e.target.value)}
                  placeholder="Crew or contractor name"
                />
              </div>
            </div>

            <div className="sg-toolbar">
              <button type="submit" className="sg-btn sg-btn-primary" disabled={busy}>
                {busy ? 'Evaluating Interlocks...' : 'Save & Re-check SIMOPS'}
              </button>
            </div>
          </div>
        </form>

        <OverrideDialog
          open={overrideOpen}
          permit={state.permit}
          busy={busy}
          onClose={() => setOverrideOpen(false)}
          onSubmit={async (payload) => {
            setBusy(true);
            setError(null);
            try {
              await callBackend('recordSafetyOverride', { projectKey, ...payload });
              setOverrideOpen(false);
              setNotice('Audited Safety Officer override recorded; workflow gate unlocked.');
              await loadIssue();
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
    </main>
  );
}
