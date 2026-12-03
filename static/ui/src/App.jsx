import React, { useEffect, useState } from 'react';
import { getAppContext } from './api/bridge.js';
import ProjectCommandCenter from './components/ProjectCommandCenter.jsx';
import IssuePermitPanel from './components/IssuePermitPanel.jsx';

export default function App() {
  const [ctx, setCtx] = useState(null);
  const [previewMode, setPreviewMode] = useState('simops-command-center');
  const [previewIssueKey, setPreviewIssueKey] = useState('OPS-102');

  useEffect(() => {
    getAppContext().then((resolved) => {
      setCtx(resolved);
      setPreviewMode(resolved.moduleKey);
      if (resolved.issueKey) setPreviewIssueKey(resolved.issueKey);
    });
  }, []);

  if (!ctx) {
    return (
      <div className="sg-shell">
        <div className="sg-card">Initializing SIMOPS Guard...</div>
      </div>
    );
  }

  const activeModule = ctx.isForge ? ctx.moduleKey : previewMode;
  const activeIssueKey = ctx.isForge ? ctx.issueKey : previewIssueKey;

  return (
    <>
      {!ctx.isForge && (
        <div className="sg-preview-bar">
          <span>
            <strong>SIMOPS Guard Local Sandbox</strong> — Running live deterministic engine outside
            Jira Cloud
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className={activeModule === 'simops-command-center' ? 'active' : ''}
              onClick={() => setPreviewMode('simops-command-center')}
            >
              Project Command Center
            </button>
            <button
              type="button"
              className={activeModule === 'simops-permit-panel' ? 'active' : ''}
              onClick={() => setPreviewMode('simops-permit-panel')}
            >
              Issue Permit Gate
            </button>
            {activeModule === 'simops-permit-panel' && (
              <select
                aria-label="Select demo ticket"
                value={previewIssueKey}
                onChange={(e) => setPreviewIssueKey(e.target.value)}
              >
                {['OPS-101', 'OPS-102', 'OPS-103', 'OPS-104', 'OPS-105', 'OPS-106'].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {activeModule === 'simops-permit-panel' ? (
        <IssuePermitPanel projectKey={ctx.projectKey} issueKey={activeIssueKey} />
      ) : (
        <ProjectCommandCenter
          projectKey={ctx.projectKey}
          onInspectIssue={
            ctx.isForge
              ? null
              : (key) => {
                  setPreviewIssueKey(key);
                  setPreviewMode('simops-permit-panel');
                }
          }
        />
      )}
    </>
  );
}
