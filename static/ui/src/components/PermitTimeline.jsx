import React from 'react';

/**
 * Horizontal overlap timeline anchored to the schedule window (08:00 - 20:00 UTC)
 * so operators see colliding time intervals directly under the spatial floorplan.
 */
export default function PermitTimeline({ permits = [], onInspectIssue }) {
  if (!permits.length) return null;

  // Derive day window from earliest permit
  const validTimes = permits
    .map((p) => ({ s: Date.parse(p.startTime), e: Date.parse(p.endTime) }))
    .filter((t) => !Number.isNaN(t.s) && !Number.isNaN(t.e) && t.e > t.s);

  if (!validTimes.length) return null;

  const minMs = Math.min(...validTimes.map((t) => t.s));
  const maxMs = Math.max(...validTimes.map((t) => t.e));
  const startHour = Math.max(0, Math.floor(new Date(minMs).getUTCHours() / 2) * 2 - 1);
  const endHour = Math.min(24, Math.ceil(new Date(maxMs).getUTCHours() / 2) * 2 + 2);
  const baseDay = new Date(minMs);
  const axisStart = Date.UTC(
    baseDay.getUTCFullYear(),
    baseDay.getUTCMonth(),
    baseDay.getUTCDate(),
    startHour,
    0,
    0
  );
  const axisEnd = Date.UTC(
    baseDay.getUTCFullYear(),
    baseDay.getUTCMonth(),
    baseDay.getUTCDate(),
    Math.max(startHour + 6, endHour),
    0,
    0
  );
  const spanMs = Math.max(1, axisEnd - axisStart);

  const ticks = [];
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i += 1) {
    const t = new Date(axisStart + (spanMs * i) / tickCount);
    ticks.push(t.toISOString().slice(11, 16));
  }

  return (
    <div className="sg-timeline" aria-label="Permit overlap timeline">
      <div className="sg-timeline-head">
        <h3 className="sg-timeline-title">Scheduled Window Overlap Strip (UTC)</h3>
        <span className="sg-mono" style={{ fontSize: '0.72rem', color: 'var(--sg-ink-muted)' }}>
          {baseDay.toISOString().slice(0, 10)}
        </span>
      </div>

      <div className="sg-timeline-hours">
        <span className="sg-mono" style={{ fontSize: '0.7rem', color: 'var(--sg-ink-muted)' }}>
          PERMIT / BAY
        </span>
        <div className="sg-timeline-ticks">
          {ticks.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      </div>

      {permits.map((permit) => {
        const s = Date.parse(permit.startTime);
        const e = Date.parse(permit.endTime);
        const leftPct = Math.max(0, Math.min(96, ((s - axisStart) / spanMs) * 100));
        const widthPct = Math.max(6, Math.min(100 - leftPct, ((e - s) / spanMs) * 100));
        const timeText = `${permit.startTime.slice(11, 16)}-${permit.endTime.slice(11, 16)}`;

        return (
          <div className="sg-timeline-row" key={permit.issueKey}>
            <div className="sg-timeline-label">
              <button
                type="button"
                className="sg-link-btn"
                onClick={() => onInspectIssue && onInspectIssue(permit.issueKey)}
              >
                {permit.issueKey}
              </button>
              <span className="sg-mono" style={{ fontSize: '0.7rem', color: 'var(--sg-ink-muted)' }}>
                {permit.zoneId}
              </span>
            </div>

            <div className="sg-timeline-track">
              <div
                className={`sg-timeline-bar ${permit.evaluation.status}`}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                title={`${permit.issueKey} (${permit.zoneId}, ${permit.hazardClass}): ${timeText} UTC`}
              >
                {timeText} {permit.hazardClass.replace('_', ' ')}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
