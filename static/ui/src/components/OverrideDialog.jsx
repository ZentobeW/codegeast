import React, { useEffect, useRef, useState } from 'react';

const CONTROL_OPTIONS = [
  'Dedicated fire watch posted at shared partition',
  'Continuous LEL and toxic gas monitoring verified',
  'Physical blast and spark curtain erected',
  'Shared ventilation duct isolated and locked',
  'Zone perimeter cordon verified by Shift Supervisor',
];

export default function OverrideDialog({ open, permit, busy, onClose, onSubmit }) {
  const dialogRef = useRef(null);
  const [justification, setJustification] = useState('');
  const [selectedControls, setSelectedControls] = useState([
    CONTROL_OPTIONS[0],
    CONTROL_OPTIONS[1],
  ]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setJustification('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function toggleControl(control) {
    setSelectedControls((prev) =>
      prev.includes(control) ? prev.filter((c) => c !== control) : [...prev, control]
    );
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!permit || justification.trim().length < 10) return;
    onSubmit({
      issueKey: permit.issueKey,
      justification: justification.trim(),
      mitigationControls: selectedControls,
    });
  }

  return (
    <dialog
      ref={dialogRef}
      className="sg-dialog"
      aria-labelledby="sg-override-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={handleSubmit}>
        <div className="sg-dialog-head">
          <span className="sg-plate-index">AUDITED GATE EXCEPTION</span>
          <h3 id="sg-override-title">Sign Safety Officer Override</h3>
        </div>

        <div className="sg-dialog-body">
          {permit && (
            <p style={{ marginTop: 0, fontSize: '0.86rem', color: 'var(--sg-ink-muted)' }}>
              Unlocking workflow approval for <strong className="sg-mono">{permit.issueKey}</strong>{' '}
              ({permit.zoneId}, {permit.hazardClass}). This override binds to the current conflict
              fingerprint and automatically invalidates if any new adjacent hazard is scheduled.
            </p>
          )}

          <fieldset
            style={{ border: 'none', padding: 0, margin: '0 0 14px' }}
          >
            <legend style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: 6 }}>
              Verified Physical Mitigation Controls
            </legend>
            {CONTROL_OPTIONS.map((ctrl) => (
              <label key={ctrl} className="sg-checkbox-row">
                <input
                  type="checkbox"
                  checked={selectedControls.includes(ctrl)}
                  onChange={() => toggleControl(ctrl)}
                />
                <span>{ctrl}</span>
              </label>
            ))}
          </fieldset>

          <div className="sg-field">
            <label htmlFor="sg-override-justification">
              Safety Officer Justification (minimum 10 characters)
            </label>
            <textarea
              id="sg-override-justification"
              rows={3}
              required
              minLength={10}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Record barrier verification, gas monitor reading, and authorizing role."
            />
          </div>
        </div>

        <div className="sg-dialog-footer">
          <button type="button" className="sg-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className="sg-btn sg-btn-signal"
            disabled={busy || justification.trim().length < 10}
          >
            {busy ? 'Recording Override...' : 'Sign Override & Unlock Gate'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
