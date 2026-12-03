import React from 'react';
import { matrixPairKey } from '../../../../src/engine/constants.js';

const RULE_CYCLE = {
  ALLOW: 'MITIGATE',
  MITIGATE: 'PROHIBIT',
  PROHIBIT: 'ALLOW',
};

export default function SimopsMatrix({ hazards = [], matrix = {}, busy, onToggleRule }) {
  return (
    <div className="sg-card">
      <div className="sg-card-head">
        <div>
          <h2>SIMOPS Hazard Compatibility Matrix</h2>
          <p>
            Click any cell to cycle rule severity (ALLOW, MITIGATE, PROHIBIT). Changes recalculate
            all facility permits and Jira workflow gates immediately.
          </p>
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
                <td>
                  <strong>{rowH.code}</strong> — {rowH.label}
                </td>
                {hazards.map((colH) => {
                  const key = matrixPairKey(rowH.id, colH.id);
                  const entry = matrix[key] || {
                    rule: 'ALLOW',
                    scope: 'ADJACENT',
                    rationale: '',
                  };
                  const nextRule = RULE_CYCLE[entry.rule] || 'ALLOW';
                  const scopeTag = entry.scope === 'SAME_ONLY' ? 'Same' : 'Adj';

                  return (
                    <td key={colH.id} style={{ minWidth: 88 }}>
                      <button
                        type="button"
                        disabled={busy}
                        className={`sg-matrix-cell ${entry.rule}`}
                        title={`${rowH.label} x ${colH.label}: ${entry.rule} (${entry.scope}). ${entry.rationale || ''} Click to switch to ${nextRule}.`}
                        onClick={() =>
                          onToggleRule({
                            hazardA: rowH.id,
                            hazardB: colH.id,
                            rule: nextRule,
                            scope: entry.scope,
                          })
                        }
                      >
                        {entry.rule === 'ALLOW'
                          ? 'ALLOW'
                          : `${entry.rule === 'PROHIBIT' ? 'PROHIBIT' : 'MITIGATE'} (${scopeTag})`}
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
  );
}
