import React, { useEffect, useRef, useState } from 'react';
import { callBackend } from '../api/bridge.js';

export default function WhatIfDialog({ open, projectKey, config, onClose }) {
  const dialogRef = useRef(null);
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);

  const [zoneId, setZoneId] = useState('BAY-2');
  const [hazardClass, setHazardClass] = useState('HOT_WORK');
  const [startTime, setStartTime] = useState(`${tomorrow}T14:00`);
  const [endTime, setEndTime] = useState(`${tomorrow}T16:00`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError(null);
      setResult(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleCheck(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const isoStart = startTime.length === 16 ? `${startTime}:00.000Z` : new Date(startTime).toISOString();
      const isoEnd = endTime.length === 16 ? `${endTime}:00.000Z` : new Date(endTime).toISOString();
      const res = await callBackend('runWhatIfCheck', {
        projectKey,
        zoneId,
        hazardClass,
        startTime: isoStart,
        endTime: isoEnd,
      });
      setResult(res);
    } catch (err) {
      setError(err.message || 'Unable to run pre-check.');
    } finally {
      setBusy(false);
    }
  }

  const ev = result?.evaluation;

  return (
    <dialog
      ref={dialogRef}
      className="sg-dialog"
      aria-labelledby="sg-whatif-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={handleCheck}>
        <div className="sg-dialog-head">
          <span className="sg-plate-index">PRE-TICKET SIMULATION</span>
          <h3 id="sg-whatif-title">What-If Permit Pre-Check</h3>
        </div>

        <div className="sg-dialog-body">
          <p style={{ marginTop: 0, fontSize: '0.84rem', color: 'var(--sg-ink-muted)' }}>
            Test any proposed bay, hazard class, and work window against live scheduled permits
            before opening a Jira ticket.
          </p>

          <div className="sg-form-grid">
            <div className="sg-field">
              <label htmlFor="sg-wi-zone">Target Bay / Zone</label>
              <select id="sg-wi-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                {config.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sg-field">
              <label htmlFor="sg-wi-hazard">Hazard Class</label>
              <select
                id="sg-wi-hazard"
                value={hazardClass}
                onChange={(e) => setHazardClass(e.target.value)}
              >
                {config.hazards.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sg-field">
              <label htmlFor="sg-wi-start">Proposed Start (UTC)</label>
              <input
                id="sg-wi-start"
                type="datetime-local"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>

            <div className="sg-field">
              <label htmlFor="sg-wi-end">Proposed End (UTC)</label>
              <input
                id="sg-wi-end"
                type="datetime-local"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <div className="sg-alert danger" role="alert">
              <span>{error}</span>
            </div>
          )}

          {ev && (
            <div
              className={`sg-alert ${
                ev.status === 'PROHIBITED'
                  ? 'danger'
                  : ev.status === 'MITIGATION_REQUIRED'
                    ? 'warn'
                    : 'clear'
              }`}
              style={{ flexDirection: 'column', alignItems: 'flex-start' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className={`sg-badge ${ev.status}`}>{ev.status.replace('_', ' ')}</span>
                <strong>
                  {ev.isBlocked
                    ? 'Would be BLOCKED from Jira approval'
                    : ev.status === 'MITIGATION_REQUIRED'
                      ? 'Permitted with mitigation advisory'
                      : 'Clear to schedule (zero collisions)'}
                </strong>
              </div>

              {ev.collisions.map((c) => (
                <div key={c.otherIssueKey} style={{ fontSize: '0.8rem', marginTop: 4 }}>
                  <strong className="sg-mono">{c.otherIssueKey}</strong> ({c.otherZoneId},{' '}
                  {c.overlapMinutes}m overlap): {c.rationale}
                </div>
              ))}

              {result.safeSlot && (
                <div
                  className="sg-mono"
                  style={{
                    marginTop: 8,
                    padding: '6px 8px',
                    borderRadius: 2,
                    background: 'var(--sg-plate)',
                    color: 'var(--sg-clear-fg)',
                    border: '1px solid var(--sg-clear-border)',
                    fontSize: '0.78rem',
                    width: '100%',
                  }}
                >
                  Earliest Clear Window: {result.safeSlot.startTime.slice(0, 16).replace('T', ' ')}{' '}
                  to {result.safeSlot.endTime.slice(11, 16)} UTC
                </div>
              )}
            </div>
          )}
        </div>

        <div className="sg-dialog-footer">
          <button type="button" className="sg-btn" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button type="submit" className="sg-btn sg-btn-primary" disabled={busy}>
            {busy ? 'Evaluating...' : 'Evaluate Proposal'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
