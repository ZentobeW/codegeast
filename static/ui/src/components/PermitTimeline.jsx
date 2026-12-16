import React from 'react';

const HOUR_MS = 3600000;
const MAX_INTERVALS = 6;

/**
 * Horizontal overlap timeline covering every scheduled window (UTC),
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
  const baseDay = new Date(minMs);

  // Whole-hour ticks: the axis starts on the hour and spans a multiple of the tick step
  const axisStart = Math.floor(minMs / HOUR_MS) * HOUR_MS;
  const hours = Math.max(6, Math.ceil((maxMs - axisStart) / HOUR_MS));
  const stepHours = Math.ceil(hours / MAX_INTERVALS);
  const tickCount = Math.ceil(hours / stepHours);
  const spanMs = tickCount * stepHours * HOUR_MS;

  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => axisStart + i * stepHours * HOUR_MS);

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
            <span key={t}>{new Date(t).toISOString().slice(11, 16)}</span>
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
