import React, { useEffect, useState } from 'react';
import { getAppContext } from './api/bridge.js';
import ProjectCommandCenter from './components/ProjectCommandCenter.jsx';
import IssuePermitPanel from './components/IssuePermitPanel.jsx';

function readInitialTheme() {
  try {
    const saved = window.localStorage.getItem('simops-guard-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors inside restricted iframes
  }
  return 'light';
}

export default function App() {
  const [ctx, setCtx] = useState(null);
  const [theme, setTheme] = useState(readInitialTheme);
  const [previewMode, setPreviewMode] = useState('simops-command-center');
  const [previewIssueKey, setPreviewIssueKey] = useState('OPS-102');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('simops-guard-theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    getAppContext().then((resolved) => {
      setCtx(resolved);
      setPreviewMode(resolved.moduleKey);
      if (resolved.issueKey) setPreviewIssueKey(resolved.issueKey);
    });
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  if (!ctx) {
    return (
      <main className="sg-app">
        <div className="sg-plate">
          <div className="sg-plate-body">Initializing SIMOPS Guard control plate...</div>
        </div>
      </main>
    );
  }

  const activeModule = ctx.isForge ? ctx.moduleKey : previewMode;
  const activeIssueKey = ctx.isForge ? ctx.issueKey : previewIssueKey;

  return (
    <>
      {!ctx.isForge && (
        <div className="sg-sandbox-bar" role="region" aria-label="Local sandbox controls">
          <span className="sg-mono">
            LOCAL SANDBOX / DETERMINISTIC ENGINE ACTIVE OUTSIDE JIRA
          </span>
          <div className="sg-sandbox-controls">
            <button
              type="button"
              className="sg-sandbox-btn"
              aria-pressed={activeModule === 'simops-command-center'}
              onClick={() => setPreviewMode('simops-command-center')}
            >
              Project Command Center
            </button>
            <button
              type="button"
              className="sg-sandbox-btn"
              aria-pressed={activeModule === 'simops-permit-panel'}
              onClick={() => setPreviewMode('simops-permit-panel')}
            >
              Issue Permit Gate
            </button>
            {activeModule === 'simops-permit-panel' && (
              <select
                className="sg-sandbox-select"
                aria-label="Select demo permit"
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
        <IssuePermitPanel
          projectKey={ctx.projectKey}
          issueKey={activeIssueKey}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      ) : (
        <ProjectCommandCenter
          projectKey={ctx.projectKey}
          theme={theme}
          onToggleTheme={toggleTheme}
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
