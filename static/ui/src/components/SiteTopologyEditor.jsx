import React, { useState, useEffect } from 'react';
import { getPresetList } from '../../../../src/engine/constants.js';

const PRESETS = getPresetList();

export default function SiteTopologyEditor({
  config,
  busy,
  onApplyPreset,
  onUpdateZone,
  onToggleAdjacency,
}) {
  const [selectedZoneId, setSelectedZoneId] = useState(config.zones[0]?.id || 'BAY-1');
  const [zoneName, setZoneName] = useState('');
  const [zoneCategory, setZoneCategory] = useState('');
  const [siteName, setSiteName] = useState(config.siteName || '');

  const [edgeFrom, setEdgeFrom] = useState('BAY-1');
  const [edgeTo, setEdgeTo] = useState('BAY-2');
  const [edgeBarrier, setEdgeBarrier] = useState('Shared physical partition & ventilation duct');

  useEffect(() => {
    setSiteName(config.siteName || '');
    const z = config.zones.find((item) => item.id === selectedZoneId) || config.zones[0];
    if (z) {
      setZoneName(z.name);
      setZoneCategory(z.category);
    }
  }, [config, selectedZoneId]);

  const isEdgeActive = (a, b) =>
    config.adjacencies.some(
      (e) => (e.from === a && e.to === b) || (e.from === b && e.to === a)
    );

  const existingSelectedEdge = config.adjacencies.find(
    (e) =>
      (e.from === edgeFrom && e.to === edgeTo) ||
      (e.from === edgeTo && e.to === edgeFrom)
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* 1. Industry Facility Presets */}
      <section className="sg-plate" aria-label="Industry facility presets">
        <div className="sg-plate-header">
          <div>
            <span className="sg-plate-index">06A / INDUSTRY PROFILES</span>
            <h2 className="sg-plate-title">Switch Specialized Industry Facility Template</h2>
          </div>
          <span className="sg-mono" style={{ fontSize: '0.76rem', color: 'var(--sg-ink-muted)' }}>
            Switching updates bay names, physical walls, and hazard labels without breaking tickets
          </span>
        </div>

        <div className="sg-plate-body">
          <div className="sg-preset-grid">
            {PRESETS.map((preset) => {
              const isActive = config.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={isActive}
                  className={`sg-preset-card ${isActive ? 'active' : ''}`}
                  onClick={() => onApplyPreset(preset.id)}
                >
                  <span className="sg-plate-index">
                    {isActive ? 'ACTIVE PROFILE' : 'PRESET PROFILE'}
                  </span>
                  <strong style={{ display: 'block', fontSize: '0.94rem', marginBottom: 4 }}>
                    {preset.industry}
                  </strong>
                  <span style={{ fontSize: '0.8rem', color: 'var(--sg-ink-muted)' }}>
                    {preset.siteName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Physical Adjacency Walls Editor */}
      <section className="sg-plate" aria-label="Physical adjacency wall editor">
        <div className="sg-plate-header">
          <div>
            <span className="sg-plate-index">06B / CONTAINMENT WALLS</span>
            <h2 className="sg-plate-title">
              Physical Bay Adjacency Graph ({config.adjacencies.length} Shared Barriers)
            </h2>
          </div>
          <span className="sg-mono" style={{ fontSize: '0.76rem', color: 'var(--sg-ink-muted)' }}>
            Adding or removing a wall immediately recalculates SIMOPS blocks and Jira workflow gates
          </span>
        </div>

        <div className="sg-plate-body">
          <div className="sg-form-grid">
            <div className="sg-field">
              <label htmlFor="sg-edge-from">Zone A</label>
              <select
                id="sg-edge-from"
                value={edgeFrom}
                onChange={(e) => setEdgeFrom(e.target.value)}
              >
                {config.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.id}: {z.name.replace(/^Bay \d+:\s*/, '')}
                  </option>
                ))}
              </select>
            </div>

            <div className="sg-field">
              <label htmlFor="sg-edge-to">Zone B</label>
              <select
                id="sg-edge-to"
                value={edgeTo}
                onChange={(e) => setEdgeTo(e.target.value)}
              >
                {config.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.id}: {z.name.replace(/^Bay \d+:\s*/, '')}
                  </option>
                ))}
              </select>
            </div>

            <div className="sg-field" style={{ gridColumn: 'span 2' }}>
              <label htmlFor="sg-edge-barrier">Shared Physical Barrier / Vent Description</label>
              <input
                id="sg-edge-barrier"
                type="text"
                value={edgeBarrier}
                onChange={(e) => setEdgeBarrier(e.target.value)}
                placeholder="e.g., Shared fire partition & exhaust manifold"
              />
            </div>
          </div>

          <div className="sg-toolbar" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className="sg-btn sg-btn-primary sg-btn-sm"
              disabled={busy || edgeFrom === edgeTo}
              onClick={() =>
                onToggleAdjacency({
                  from: edgeFrom,
                  to: edgeTo,
                  barrier: edgeBarrier,
                  enabled: true,
                })
              }
            >
              {existingSelectedEdge ? 'Update Shared Barrier' : 'Link Adjacent Bays'}
            </button>
            {existingSelectedEdge && (
              <button
                type="button"
                className="sg-btn sg-btn-signal sg-btn-sm"
                disabled={busy}
                onClick={() =>
                  onToggleAdjacency({
                    from: edgeFrom,
                    to: edgeTo,
                    enabled: false,
                  })
                }
              >
                Isolate {edgeFrom} from {edgeTo}
              </button>
            )}
          </div>

          <div className="sg-table-wrap">
            <table className="sg-table sg-table-responsive">
              <thead>
                <tr>
                  <th>Adjacent Pair</th>
                  <th>Physical Barrier Description</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {config.adjacencies.map((edge) => {
                  const key = [edge.from, edge.to].sort().join('::');
                  return (
                    <tr key={key}>
                      <td data-label="Adjacent Pair" className="sg-mono" style={{ fontWeight: 700 }}>
                        {edge.from} {'<->'} {edge.to}
                      </td>
                      <td data-label="Physical Barrier">{edge.barrier}</td>
                      <td data-label="Action">
                        <button
                          type="button"
                          className="sg-btn sg-btn-sm"
                          disabled={busy}
                          onClick={() =>
                            onToggleAdjacency({
                              from: edge.from,
                              to: edge.to,
                              enabled: false,
                            })
                          }
                        >
                          Remove Wall (Isolate)
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {config.adjacencies.length === 0 && (
                  <tr>
                    <td colSpan={3} style={{ color: 'var(--sg-ink-muted)' }}>
                      All 6 bays are currently isolated. Link two bays above to enforce cross-zone
                      exclusions.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. Custom Bay & Site Labeling */}
      <section className="sg-plate" aria-label="Custom bay and site name editor">
        <div className="sg-plate-header">
          <div>
            <span className="sg-plate-index">06C / BAY LABELS</span>
            <h2 className="sg-plate-title">Customize Site Name & Bay Definitions</h2>
          </div>
        </div>

        <form
          className="sg-plate-body"
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateZone({
              siteName,
              zoneId: selectedZoneId,
              name: zoneName,
              category: zoneCategory,
            });
          }}
        >
          <div className="sg-form-grid">
            <div className="sg-field" style={{ gridColumn: 'span 2' }}>
              <label htmlFor="sg-site-name">Facility Display Name</label>
              <input
                id="sg-site-name"
                type="text"
                required
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
              />
            </div>

            <div className="sg-field">
              <label htmlFor="sg-edit-bay-select">Select Bay to Rename</label>
              <select
                id="sg-edit-bay-select"
                value={selectedZoneId}
                onChange={(e) => setSelectedZoneId(e.target.value)}
              >
                {config.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.id} ({z.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="sg-field">
              <label htmlFor="sg-edit-bay-name">Bay Display Label</label>
              <input
                id="sg-edit-bay-name"
                type="text"
                required
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
              />
            </div>

            <div className="sg-field">
              <label htmlFor="sg-edit-bay-cat">Operational Category</label>
              <input
                id="sg-edit-bay-cat"
                type="text"
                required
                value={zoneCategory}
                onChange={(e) => setZoneCategory(e.target.value)}
              />
            </div>
          </div>

          <div className="sg-toolbar">
            <button type="submit" className="sg-btn sg-btn-primary sg-btn-sm" disabled={busy}>
              Save Site & Bay Labels
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
