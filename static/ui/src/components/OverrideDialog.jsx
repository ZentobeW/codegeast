import React, { useEffect, useRef, useState } from 'react';

const CONTROL_OPTIONS = [
  'Dedicated fire watch posted at shared partition',
  'Continuous LEL / toxic gas monitoring verified',
  'Physical blast/spark curtain erected',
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
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form onSubmit={handleSubmit}>
        <div className="sg-dialog-body">
          <h3>Record Audited Safety Officer Override</h3>
          {permit && (
            <p style={{ marginTop: 0, color: '#44546f', fontSize: 13 }}>
              Unlocking workflow approval for <strong>{permit.issueKey}</strong> ({permit.zoneId} ·{' '}
              {permit.hazardClass}). This override binds strictly to the current conflict
              fingerprint and automatically invalidates if any new adjacent hazard is scheduled.
            </p>
          )}

          <div className="sg-field" style={{ marginBottom: 12 }}>
            <label>Verified Physical Mitigation Controls</label>
            {CONTROL_OPTIONS.map((ctrl) => (
              <label
                key={ctrl}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontWeight: 400,
                  color: '#172b4d',
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedControls.includes(ctrl)}
                  onChange={() => toggleControl(ctrl)}
                />
                {ctrl}
              </label>
            ))}
          </div>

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
              placeholder="Document engineering verification, barrier test result, and authorizing role..."
            />
          </div>
        </div>

        <div className="sg-dialog-footer">
          <button type="button" className="sg-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className="sg-btn sg-btn-primary"
            disabled={busy || justification.trim().length < 10}
          >
            {busy ? 'Recording Override...' : 'Sign Override & Unlock Gate'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
