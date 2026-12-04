/**
 * Generates an auditor-ready Shift Safety Brief in Markdown format directly
 * from the live SIMOPS evaluation state (zero external egress).
 */
export function buildShiftBriefMarkdown(data) {
  const nowUtc = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const lines = [
    `# SIMOPS Guard Shift Safety Brief`,
    ``,
    `- **Project:** ${data.projectKey}`,
    `- **Facility:** ${data.config.siteName}`,
    `- **Industry Profile:** ${data.config.industry || 'Specialized Industrial Operations'}`,
    `- **Generated:** ${nowUtc}`,
    `- **Safety Posture:** ${data.summary.prohibitedPairs} Prohibited Blocks | ${data.summary.blockedPermits} Permits Held | ${data.summary.mitigationPermits} Mitigation Advisories | ${data.summary.clearPermits}/${data.summary.totalPermits} Clear`,
    ``,
    `## Active Cross-Zone Interlocks (${data.collisions.length})`,
    ``,
  ];

  if (data.collisions.length === 0) {
    lines.push(`No active hazard collisions across any bay or shared partition.`);
  } else {
    lines.push(`| Severity | Pair | Zones & Barrier | Overlap | Rationale |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    for (const c of data.collisions) {
      lines.push(
        `| ${c.rule} | ${c.issueA} x ${c.issueB} | ${c.zoneA} / ${c.zoneB} (${c.spatialRelation === 'SAME_ZONE' ? 'Same Bay' : c.barrier}) | ${c.overlapMinutes}m | ${c.rationale} |`
      );
    }
  }

  lines.push(``, `## Scheduled Permit-to-Work Ledger (${data.permits.length})`, ``);
  if (data.permits.length === 0) {
    lines.push(`No active permits scheduled.`);
  } else {
    lines.push(`| Permit | Gate Status | Bay | Hazard | Window (UTC) | Summary |`);
    lines.push(`| --- | --- | --- | --- | --- | --- |`);
    for (const p of data.permits) {
      const win = `${p.startTime.slice(0, 16).replace('T', ' ')} to ${p.endTime.slice(11, 16)}`;
      lines.push(
        `| ${p.issueKey} | ${p.evaluation.status} | ${p.zoneId} | ${p.hazardClass} | ${win} | ${p.summary} |`
      );
    }
  }

  const overridden = data.permits.filter((p) => p.evaluation.overrideApplied);
  if (overridden.length > 0) {
    lines.push(``, `## Active Signed Safety Officer Overrides (${overridden.length})`, ``);
    for (const p of overridden) {
      const ov = p.evaluation.overrideApplied;
      lines.push(
        `- **${p.issueKey}** (${p.zoneId}): Signed by ${ov.approvedBy} at ${ov.createdAt}. Justification: ${ov.justification}`
      );
    }
  }

  lines.push(``, `## Recent Audit Events (Latest 10)`, ``);
  const recent = (data.auditLog || []).slice(0, 10);
  if (recent.length === 0) {
    lines.push(`No audit events recorded.`);
  } else {
    for (const entry of recent) {
      lines.push(
        `- \`${entry.timestamp.replace('T', ' ').slice(0, 19)} UTC\` **${entry.action}** (${entry.actor}): ${entry.detail}`
      );
    }
  }

  return lines.join('\n');
}

export async function exportShiftBrief(data) {
  const markdown = buildShiftBriefMarkdown(data);
  const fileName = `simops-shift-brief-${data.projectKey.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.md`;

  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(markdown);
      copied = true;
    }
  } catch {
    copied = false;
  }

  let downloaded = false;
  try {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    downloaded = true;
  } catch {
    downloaded = false;
  }

  return { fileName, copied, downloaded, markdown };
}
