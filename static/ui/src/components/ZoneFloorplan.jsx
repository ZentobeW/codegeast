import React from 'react';

const STATUS_META = {
  PROHIBITED: {
    fill: 'url(#sg-hazard-hatch)',
    stroke: 'var(--sg-danger-fg)',
    badgeFill: 'var(--sg-danger-solid)',
    badgeText: 'var(--sg-danger-solid-fg)',
    label: 'BLOCKED',
  },
  MITIGATION_REQUIRED: {
    fill: 'var(--sg-warn-bg)',
    stroke: 'var(--sg-warn-border)',
    badgeFill: 'var(--sg-warn-bg)',
    badgeText: 'var(--sg-warn-fg)',
    label: 'MITIGATE',
  },
  OVERRIDDEN: {
    fill: 'var(--sg-override-bg)',
    stroke: 'var(--sg-override-border)',
    badgeFill: 'var(--sg-override-bg)',
    badgeText: 'var(--sg-override-fg)',
    label: 'OVERRIDDEN',
  },
  CLEAR: {
    fill: 'var(--sg-plate)',
    stroke: 'var(--sg-border)',
    badgeFill: 'var(--sg-clear-bg)',
    badgeText: 'var(--sg-clear-fg)',
    label: 'CLEAR',
  },
};

function centerOf(zone) {
  return {
    x: zone.x + zone.width / 2,
    y: zone.y + zone.height / 2,
  };
}

export default function ZoneFloorplan({
  zones = [],
  adjacencies = [],
  zoneStatus = {},
  edgeConflicts = [],
  envelopeLabel = 'SECTOR NORTH / 6-BAY PHYSICAL CONTAINMENT ENVELOPE',
  selectedZoneId = null,
  onSelectZone,
}) {
  const zoneMap = Object.fromEntries(zones.map((z) => [z.id, z]));
  const edgeConflictByKey = Object.fromEntries(edgeConflicts.map((e) => [e.edgeKey, e]));

  return (
    <div>
      <svg
        className="sg-floorplan-svg"
        viewBox="0 0 800 390"
        width="800"
        height="390"
        role="img"
        aria-label="Facility spatial zone adjacency schematic and active SIMOPS interlock blocks"
      >
        <defs>
          {/* Diagonal hazard hatching used strictly on PROHIBITED bays (accessible non-color signal) */}
          <pattern
            id="sg-hazard-hatch"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="10" height="10" fill="var(--sg-danger-bg)" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="10"
              stroke="var(--sg-danger-fg)"
              strokeOpacity="0.22"
              strokeWidth="3"
            />
          </pattern>
        </defs>

        {/* Outer facility containment perimeter */}
        <rect
          x="16"
          y="14"
          width="768"
          height="362"
          rx="3"
          fill="none"
          stroke="var(--sg-border-subtle)"
          strokeWidth="1.2"
          strokeDasharray="6 4"
        />
        <text
          x="28"
          y="30"
          fontSize="10"
          fontWeight="700"
          fill="var(--sg-ink-muted)"
          fontFamily="var(--sg-font-mono)"
        >
          {envelopeLabel}
        </text>

        {/* Physical adjacency connectors (drawn underneath bay plates) */}
        {adjacencies.map((edge) => {
          const from = zoneMap[edge.from];
          const to = zoneMap[edge.to];
          if (!from || !to) return null;
          const c1 = centerOf(from);
          const c2 = centerOf(to);
          const key = [edge.from, edge.to].sort().join('::');
          const conflict = edgeConflictByKey[key];
          const isProhibit = conflict?.rule === 'PROHIBIT';
          const isMitigate = conflict?.rule === 'MITIGATE';

          const strokeColor = isProhibit
            ? 'var(--sg-danger-solid)'
            : isMitigate
              ? 'var(--sg-warn-border)'
              : 'var(--sg-border-subtle)';
          const strokeWidth = isProhibit ? 5 : isMitigate ? 3.5 : 2;

          return (
            <line
              key={key}
              className="sg-interlock-line"
              x1={c1.x}
              y1={c1.y + 8}
              x2={c2.x}
              y2={c2.y + 8}
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeDasharray={isProhibit ? 'none' : isMitigate ? '6 4' : '3 4'}
            />
          );
        })}

        {/* Industrial Bays */}
        {zones.map((zone, idx) => {
          const zs = zoneStatus[zone.id] || {
            status: 'CLEAR',
            permitCount: 0,
            prohibitedCount: 0,
          };
          const meta = STATUS_META[zs.status] || STATUS_META.CLEAR;
          const isSelected = selectedZoneId === zone.id;
          const shortTitle = zone.name.replace(/^Bay \d+:\s*/, '');
          const bayNum = String(idx + 1).padStart(2, '0');

          return (
            <g
              key={zone.id}
              className="sg-bay-group"
              transform={`translate(${zone.x}, ${zone.y + 8})`}
              onClick={() => onSelectZone(isSelected ? null : zone.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectZone(isSelected ? null : zone.id);
                }
              }}
              tabIndex={0}
              role="button"
              aria-pressed={isSelected}
              aria-label={`${zone.name}, status ${meta.label}, ${zs.permitCount} active permits`}
            >
              <rect
                className="sg-bay-rect"
                x="0"
                y="0"
                width={zone.width}
                height={zone.height}
                rx="3"
                fill={meta.fill}
                stroke={isSelected ? 'var(--sg-focus)' : meta.stroke}
                strokeWidth={isSelected ? 3 : zs.status === 'PROHIBITED' ? 2.5 : 1.5}
              />

              {/* Registration corner index */}
              <rect
                x="0"
                y="0"
                width="34"
                height="24"
                fill={zs.status === 'PROHIBITED' ? 'var(--sg-danger-solid)' : 'var(--sg-plate-alt)'}
              />
              <text
                x="17"
                y="16"
                textAnchor="middle"
                fontSize="11"
                fontWeight="800"
                fontFamily="var(--sg-font-mono)"
                fill={
                  zs.status === 'PROHIBITED' ? 'var(--sg-danger-solid-fg)' : 'var(--sg-ink)'
                }
              >
                {bayNum}
              </text>

              <text
                x="44"
                y="16"
                fontSize="11"
                fontWeight="800"
                fontFamily="var(--sg-font-mono)"
                fill="var(--sg-ink)"
              >
                {zone.id} / {zone.category.toUpperCase()}
              </text>

              <line
                x1="0"
                y1="24"
                x2={zone.width}
                y2="24"
                stroke="var(--sg-border-subtle)"
                strokeWidth="1"
              />

              <text x="12" y="46" fontSize="13" fontWeight="700" fill="var(--sg-ink)">
                {shortTitle}
              </text>

              <rect
                x="12"
                y="60"
                width="96"
                height="22"
                rx="2"
                fill={meta.badgeFill}
                stroke={meta.stroke}
                strokeWidth="1"
              />
              <text
                x="60"
                y="75"
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fontFamily="var(--sg-font-mono)"
                fill={meta.badgeText}
              >
                {meta.label}
              </text>

              <text
                x="12"
                y="104"
                fontSize="11"
                fontFamily="var(--sg-font-mono)"
                fill="var(--sg-ink-muted)"
              >
                {zs.permitCount} {zs.permitCount === 1 ? 'PERMIT' : 'PERMITS'}
                {zs.prohibitedCount > 0 ? ` / ${zs.prohibitedCount} BLOCK` : ''}
              </text>
            </g>
          );
        })}

        {/* Active interlock badges rendered above bays so labels never clip */}
        {adjacencies.map((edge) => {
          const from = zoneMap[edge.from];
          const to = zoneMap[edge.to];
          if (!from || !to) return null;
          const key = [edge.from, edge.to].sort().join('::');
          const conflict = edgeConflictByKey[key];
          if (!conflict) return null;
          const c1 = centerOf(from);
          const c2 = centerOf(to);
          const midX = (c1.x + c2.x) / 2;
          const midY = (c1.y + c2.y) / 2;
          const isProhibit = conflict.rule === 'PROHIBIT';
          const lines = [isProhibit ? 'BLOCK' : 'MITIGATE', ...conflict.issueKeys];

          // Side-by-side bays leave a narrow gap: stack the label so it stays inside it
          const sideBySide = Math.abs(c2.x - c1.x) > Math.abs(c2.y - c1.y);
          const gap = Math.abs(c2.x - c1.x) - (from.width + to.width) / 2;
          const width = sideBySide ? Math.max(40, gap - 2) : 120;
          const texts = sideBySide ? lines : [`${lines[0]} ${lines.slice(1).join(' x ')}`];
          const height = texts.length * 11 + 10;

          return (
            <g
              key={`badge-${key}`}
              transform={`translate(${midX}, ${midY + 8})`}
              style={{ pointerEvents: 'none' }}
            >
              <rect
                x={-width / 2}
                y={-height / 2}
                width={width}
                height={height}
                rx="2"
                fill={isProhibit ? 'var(--sg-danger-solid)' : 'var(--sg-warn-border)'}
                stroke="var(--sg-plate)"
                strokeWidth="1.5"
              />
              <text
                textAnchor="middle"
                fontSize={sideBySide ? 8.5 : 9.5}
                fontWeight="800"
                fontFamily="var(--sg-font-mono)"
                fill={isProhibit ? 'var(--sg-danger-solid-fg)' : '#ffffff'}
              >
                {texts.map((line, i) => (
                  <tspan key={line} x="0" y={-height / 2 + 13 + i * 11}>
                    {line}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="sg-floorplan-legend">
        <span className="sg-legend-item">
          <span className="sg-legend-swatch prohibit" />
          Hatched: Prohibited SIMOPS Block
        </span>
        <span className="sg-legend-item">
          <span className="sg-legend-swatch mitigate" />
          Mitigation Advisory
        </span>
        <span className="sg-legend-item">
          <span className="sg-legend-swatch override" />
          Signed Safety Override
        </span>
        <span className="sg-legend-item">
          <span className="sg-legend-swatch clear" />
          Clear Bay (Select any bay to filter schedule)
        </span>
      </div>
    </div>
  );
}
