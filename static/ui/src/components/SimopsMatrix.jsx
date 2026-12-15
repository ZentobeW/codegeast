import React, { useState } from 'react';
import { matrixPairKey } from '../../../../src/engine/constants.js';

const RULE_CYCLE = {
  ALLOW: 'MITIGATE',
  MITIGATE: 'PROHIBIT',
  PROHIBIT: 'ALLOW',
};

export default function SimopsMatrix({ hazards = [], matrix = {}, busy, readOnly, onToggleRule }) {
  const [selectedPair, setSelectedPair] = useState({
    hazardA: 'HOT_WORK',
    hazardB: 'FLAMMABLE_VENT',
  });

  const activeKey = matrixPairKey(selectedPair.hazardA, selectedPair.hazardB);
  const activeEntry = matrix[activeKey] || {
    rule: 'ALLOW',
    scope: 'ADJACENT',
    rationale: 'No incompatibility restriction configured for this pair.',
  };

  const labelOf = (id) => hazards.find((h) => h.id === id)?.label || id;

  return (
    <section className="sg-plate" aria-label="SIMOPS Hazard Compatibility Matrix">
      <div className="sg-plate-header">
        <div>
          <span className="sg-plate-index">04 / RULE ENGINE</span>
          <h2 className="sg-plate-title">SIMOPS Hazard Compatibility Matrix</h2>
        </div>
        <span className="sg-mono" style={{ fontSize: '0.76rem', color: 'var(--sg-ink-muted)' }}>
          Select any pair to inspect or modify rule severity and zone scope
        </span>
      </div>

      <div className="sg-plate-body">
        {/* Tap- and keyboard-accessible Rule Inspector (never hover-only) */}
        <div className="sg-matrix-inspector">
          <div style={{ minWidth: 0, flex: '1 1 280px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <span className={`sg-badge ${activeEntry.rule}`}>{activeEntry.rule}</span>
              <strong>
                {labelOf(selectedPair.hazardA)} x {labelOf(selectedPair.hazardB)}
              </strong>
              <span className="sg-mono" style={{ fontSize: '0.74rem', color: 'var(--sg-ink-muted)' }}>
                Scope: {activeEntry.scope === 'SAME_ONLY' ? 'Same Bay Only' : 'Same + Adjacent Bays'}
              </span>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--sg-ink-muted)' }}>
              {activeEntry.rationale || 'Configured site exclusion rule.'}
            </p>
          </div>

          <div className="sg-toolbar">
            <button
              type="button"
              className="sg-btn sg-btn-primary sg-btn-sm"
              disabled={busy || readOnly}
              onClick={() =>
                onToggleRule({
                  hazardA: selectedPair.hazardA,
                  hazardB: selectedPair.hazardB,
                  rule: RULE_CYCLE[activeEntry.rule] || 'ALLOW',
                  scope: activeEntry.scope,
                })
              }
            >
              Switch to {RULE_CYCLE[activeEntry.rule] || 'ALLOW'}
            </button>
            <button
              type="button"
              className="sg-btn sg-btn-sm"
              disabled={busy || readOnly}
              onClick={() =>
                onToggleRule({
                  hazardA: selectedPair.hazardA,
                  hazardB: selectedPair.hazardB,
                  rule: activeEntry.rule,
                  scope: activeEntry.scope === 'ADJACENT' ? 'SAME_ONLY' : 'ADJACENT',
                })
              }
            >
              Toggle Scope ({activeEntry.scope === 'ADJACENT' ? 'Same Only' : 'Adjacent'})
            </button>
          </div>
        </div>

        <div className="sg-table-wrap">
          <table className="sg-table">
            <thead>
              <tr>
                <th>Hazard Class</th>
                {hazards.map((h) => (
                  <th key={h.id} title={h.label}>
                    {h.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hazards.map((rowH) => (
                <tr key={rowH.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span className="sg-mono" style={{ fontWeight: 800 }}>
                      {rowH.code}
                    </span>{' '}
                    {rowH.label}
                  </td>
                  {hazards.map((colH) => {
                    const key = matrixPairKey(rowH.id, colH.id);
                    const entry = matrix[key] || {
                      rule: 'ALLOW',
                      scope: 'ADJACENT',
                    };
                    const isSelected = key === activeKey;
                    const scopeTag = entry.scope === 'SAME_ONLY' ? '1B' : 'ADJ';

                    return (
                      <td key={colH.id} style={{ minWidth: 84, padding: '6px' }}>
                        <button
                          type="button"
                          disabled={busy}
                          className={`sg-matrix-cell ${entry.rule} ${isSelected ? 'selected' : ''}`}
                          aria-pressed={isSelected}
                          aria-label={`${rowH.label} and ${colH.label}: ${entry.rule}, ${entry.scope}`}
                          onClick={() => {
                            if (isSelected) {
                              if (readOnly) return;
                              onToggleRule({
                                hazardA: rowH.id,
                                hazardB: colH.id,
                                rule: RULE_CYCLE[entry.rule] || 'ALLOW',
                                scope: entry.scope,
                              });
                            } else {
                              setSelectedPair({ hazardA: rowH.id, hazardB: colH.id });
                            }
                          }}
                        >
                          {entry.rule === 'ALLOW'
                            ? 'ALLOW'
                            : `${entry.rule === 'PROHIBIT' ? 'BLOCK' : 'MIT'} / ${scopeTag}`}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
