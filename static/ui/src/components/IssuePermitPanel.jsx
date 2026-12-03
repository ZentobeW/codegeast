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

export default function IssuePermitPanel({ projectKey, issueKey }) {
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
        throw new Error('End time must be after start time.');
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
      setNotice('Saved SIMOPS parameters and synchronized Jira workflow validator.');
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
        `Rescheduled ${issueKey} to ${res.appliedSlot.startTime.slice(0, 16).replace('T', ' ')} UTC. Workflow approval gate is now CLEAR.`
      );
      await loadIssue();
    } catch (err) {
      setError(err.message || 'Unable to apply safe window.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !state) {
    return <div className="sg-panel">Checking SIMOPS safety gate for {issueKey}...</div>;
  }

  if (!state) {
    return (
      <div className="sg-panel">
        <div className="sg-banner danger">{error || 'Failed to load permit panel.'}</div>
      </div>
    );
  }

  const ev = state.permit?.evaluation;
  const bannerClass =
    ev?.status === 'PROHIBITED'
      ? 'danger'
      : ev?.status === 'MITIGATION_REQUIRED'
        ? 'warn'
        : ev?.status === 'OVERRIDDEN'
          ? 'override'
          : 'clear';

  return (
    <div className="sg-panel">
      {error && <div className="sg-banner danger">{error}</div>}
      {notice && <div className="sg-banner clear">{notice}</div>}

      {ev ? (
        <div className={`sg-banner ${bannerClass}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong>
              Workflow Gate: {ev.status.replace('_', ' ')}
              {ev.isBlocked ? ' — Approval Transition Blocked' : ' — Approval Permitted'}
            </strong>
            <span className={`sg-badge ${ev.status}`}>{ev.status.replace('_', ' ')}</span>
          </div>
          {ev.blockReason && <p style={{ margin: '6px 0 0' }}>{ev.blockReason}</p>}
          {ev.overrideApplied && (
            <p style={{ margin: '6px 0 0' }}>
              Override signed by <strong>{ev.overrideApplied.approvedBy}</strong>:{' '}
              "{ev.overrideApplied.justification}"
            </p>
          )}
        </div>
      ) : (
        <div className="sg-banner">
          This issue is not yet registered in SIMOPS Guard. Assign a facility bay, hazard class, and
          work window below to activate real-time spatial collision protection.
        </div>
      )}

      {ev && ev.collisions.length > 0 && (
        <div className="sg-card">
          <div className="sg-card-head">
            <div>
              <h2>Detected Spatial Collisions ({ev.collisions.length})</h2>
              <p>Cross-bay hazard conflicts overlapping this ticket's scheduled window.</p>
            </div>
            <div className="sg-actions">
              {ev.isBlocked && state.safeSlotPreview?.earliestSlot && (
                <button
                  type="button"
                  className="sg-btn sg-btn-primary sg-btn-sm"
                  disabled={busy}
                  onClick={handleApplySafeSlot}
                >
                  Apply Safe Slot (
                  {state.safeSlotPreview.earliestSlot.startTime.slice(11, 16)}–
                  {state.safeSlotPreview.earliestSlot.endTime.slice(11, 16)} UTC)
                </button>
              )}
              {ev.isBlocked && (
                <button
                  type="button"
                  className="sg-btn sg-btn-sm"
                  disabled={busy}
                  onClick={() => setOverrideOpen(true)}
                >
                  Safety Officer Override
                </button>
              )}
              {ev.status === 'OVERRIDDEN' && (
                <button
                  type="button"
                  className="sg-btn sg-btn-danger sg-btn-sm"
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

          {ev.collisions.map((c) => (
            <div
              key={c.otherIssueKey}
              style={{
                padding: '8px 10px',
                border: '1px solid #dcdfe4',
                borderRadius: 4,
                marginBottom: 8,
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  <span className={`sg-badge ${c.rule}`} style={{ marginRight: 8 }}>
                    {c.rule}
                  </span>
                  <button
                    type="button"
                    className="sg-link-btn tabular"
                    onClick={() => openJiraIssue(c.otherIssueKey)}
                  >
                    {c.otherIssueKey}
                  </button>{' '}
                  — {c.otherSummary}
                </span>
                <span className="tabular" style={{ color: '#44546f', whiteSpace: 'nowrap' }}>
                  {c.overlapMinutes}m overlap
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#44546f', marginTop: 4 }}>
                {c.otherZoneId} ({c.spatialRelation === 'SAME_ZONE' ? 'Same bay' : c.barrier}) ·{' '}
                {c.otherHazardLabel} · {c.rationale}
              </div>
            </div>
          ))}
        </div>
      )}

      <form className="sg-card" onSubmit={handleSave}>
        <div className="sg-card-head">
          <div>
            <h2>Permit-to-Work Spatial Parameters</h2>
            <p>Updating these fields re-evaluates adjacent bays and updates the Jira workflow gate.</p>
          </div>
        </div>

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
              placeholder="e.g., FabWorks Mechanical"
            />
          </div>
        </div>

        <div className="sg-actions">
          <button type="submit" className="sg-btn sg-btn-primary" disabled={busy}>
            {busy ? 'Evaluating...' : 'Save & Re-check SIMOPS'}
          </button>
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
  );
}
