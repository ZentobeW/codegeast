import React from 'react';

const STATUS_STYLE = {
  PROHIBITED: { fill: '#ffeceb', stroke: '#ae2e24', text: '#ae2e24', label: 'BLOCKED' },
  MITIGATION_REQUIRED: { fill: '#fff7d6', stroke: '#974f0c', text: '#7f5f01', label: 'MITIGATE' },
  OVERRIDDEN: { fill: '#f3f0ff', stroke: '#5e4db2', text: '#5e4db2', label: 'OVERRIDDEN' },
  CLEAR: { fill: '#ffffff', stroke: '#8590a2', text: '#216e4e', label: 'CLEAR' },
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
  selectedZoneId = null,
  onSelectZone,
}) {
  const zoneMap = Object.fromEntries(zones.map((z) => [z.id, z]));
  const edgeConflictByKey = Object.fromEntries(
    edgeConflicts.map((e) => [e.edgeKey, e])
  );

  return (
    <div>
      <svg
        className="sg-floorplan-svg"
        viewBox="0 0 800 375"
        role="img"
        aria-label="Facility spatial zone adjacency and active SIMOPS collision floorplan"
      >
        {/* Adjacency connectors between physically adjacent bays */}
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
            ? '#c9372c'
            : isMitigate
              ? '#cf9f02'
              : '#c1c7d0';
          const strokeWidth = isProhibit ? 4.5 : isMitigate ? 3.5 : 2;
          const midX = (c1.x + c2.x) / 2;
          const midY = (c1.y + c2.y) / 2;

          return (
            <g key={key}>
              <line
                x1={c1.x}
                y1={c1.y}
                x2={c2.x}
                y2={c2.y}
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeDasharray={isProhibit ? 'none' : isMitigate ? '6 4' : '4 4'}
              />
              {conflict && (
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect
                    x="-46"
                    y="-11"
                    width="92"
                    height="22"
                    rx="3"
                    fill={isProhibit ? '#c9372c' : '#974f0c'}
                  />
                  <text
                    x="0"
                    y="4"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="#ffffff"
                  >
                    {isProhibit ? 'SIMOPS BLOCK' : 'MITIGATE'}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Facility Bays */}
        {zones.map((zone) => {
          const zs = zoneStatus[zone.id] || {
            status: 'CLEAR',
            permitCount: 0,
            prohibitedCount: 0,
          };
          const palette = STATUS_STYLE[zs.status] || STATUS_STYLE.CLEAR;
          const isSelected = selectedZoneId === zone.id;

          return (
            <g
              key={zone.id}
              transform={`translate(${zone.x}, ${zone.y})`}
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
              style={{ cursor: 'pointer' }}
            >
              <rect
                x="0"
                y="0"
                width={zone.width}
                height={zone.height}
                rx="6"
                fill={palette.fill}
                stroke={isSelected ? '#0c66e4' : palette.stroke}
                strokeWidth={isSelected ? 3 : zs.status === 'PROHIBITED' ? 2.5 : 1.5}
              />
              <text
                x="12"
                y="24"
                fontSize="12"
                fontWeight="700"
                fill="#172b4d"
              >
                {zone.id} · {zone.category}
              </text>
              <text
                x="12"
                y="45"
                fontSize="11.5"
                fill="#44546f"
              >
                {zone.name.replace(/^Bay \d+ — /, '')}
              </text>

              <rect
                x="12"
                y="64"
                width="92"
                height="22"
                rx="3"
                fill="#ffffff"
                stroke={palette.stroke}
                strokeWidth="1"
              />
              <text
                x="58"
                y="79"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill={palette.text}
              >
                {palette.label}
              </text>

              <text
                x="12"
                y="106"
                fontSize="11"
                fill="#44546f"
              >
                {zs.permitCount} active {zs.permitCount === 1 ? 'permit' : 'permits'}
                {zs.prohibitedCount > 0 ? ` · ${zs.prohibitedCount} block` : ''}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="sg-legend">
        <span className="sg-legend-item">
          <span className="sg-swatch" style={{ background: '#ffeceb', borderColor: '#ae2e24' }} />
          Prohibited Collision (Approval Blocked)
        </span>
        <span className="sg-legend-item">
          <span className="sg-swatch" style={{ background: '#fff7d6', borderColor: '#974f0c' }} />
          Mitigation Advisory
        </span>
        <span className="sg-legend-item">
          <span className="sg-swatch" style={{ background: '#f3f0ff', borderColor: '#5e4db2' }} />
          Safety Officer Override
        </span>
        <span className="sg-legend-item">
          <span className="sg-swatch" style={{ background: '#ffffff', borderColor: '#8590a2' }} />
          Clear Bay (Click any bay to filter)
        </span>
      </div>
    </div>
  );
}
