'use client';

import React, { useMemo, useState } from 'react';
import {
  Rocket,
  ShieldCheck,
  FolderGit2,
  Globe,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Terminal,
  FlaskConical,
  Bug,
  KeyRound,
  FileCheck2,
} from 'lucide-react';
import { fmtDate, postProjectAction } from './types';

interface ProductionAndIntegrationsHubProps {
  project: any;
  workItems: any[];
  releases: any[];
  testCases: any[];
  staffOptions?: any[];
  onRefresh: () => Promise<void>;
}

const ENV_STAGES = ['DEVELOPMENT', 'STAGING', 'UAT', 'PRODUCTION'] as const;

export default function ProductionAndIntegrationsHub({
  project,
  workItems,
  releases,
  testCases,
  staffOptions = [],
  onRefresh,
}: ProductionAndIntegrationsHubProps) {
  const projReleases = useMemo(
    () => releases.filter((r) => !r.projectId || r.projectId === project.id),
    [releases, project.id]
  );
  const projTests = useMemo(
    () => testCases.filter((tc) => tc.projectId === project.id),
    [testCases, project.id]
  );
  const connectors: any[] = project.credentialEntries || [];
  const handovers: any[] = project.staffHandovers || [];
  const docs: any[] = project.documents || [];

  const [subTab, setSubTab] = useState<'pipeline' | 'qa' | 'integrations' | 'handover'>('pipeline');
  const [handoverForm, setHandoverForm] = useState({
    employeeId: '',
    docTitle: '',
    docUrl: '',
    docSummary: '',
    technologiesUsed: 'Next.js 15, Fastify, PostgreSQL, Prisma, Monnify Webhook',
  });
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [busy, setBusy] = useState(false);

  const [relForm, setRelForm] = useState({
    versionTag: `v1.${projReleases.length}.0`,
    title: '',
    environment: 'STAGING',
    plannedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    rollbackPlan: 'Revert container tag / git release and restore previous stable build.',
    releaseNotes: '',
  });

  const [tcForm, setTcForm] = useState({
    title: '',
    suiteName: 'Production Smoke & Regression',
    workItemId: '',
    steps: '',
    expectedResult: '',
  });

  const [connForm, setConnForm] = useState({
    toolName: '',
    category: 'ENVIRONMENT_URL',
    environment: 'PRODUCTION',
    loginUrl: '',
    notes: '',
    githubRepoUrl: project.githubRepoUrl || '',
    githubBranch: project.githubBranch || 'main',
  });

  // Automated Production Go-Live Readiness Gate Score (5 enterprise checks)
  const readiness = useMemo(() => {
    const blockedBugs = workItems.filter((w) => w.status === 'BLOCKED' || (w.itemType === 'BUG' && w.status !== 'DONE')).length;
    const hasApprovedSpec = docs.some((d) => d.approvalStatus === 'APPROVED') || docs.length > 0;
    const passCount = projTests.filter((t) => t.lastRunStatus === 'PASS').length;
    const qaPassPct = projTests.length > 0 ? Math.round((passCount / projTests.length) * 100) : 0;
    const hasReleaseRollback = projReleases.some((r) => Boolean(r.rollbackPlan));
    const hasExternalLink = Boolean(project.githubRepoUrl) || connectors.length > 0;

    const checks = [
      { label: 'Zero Open Blocker Bugs', ok: blockedBugs === 0, detail: `${blockedBugs} open bugs/blockers` },
      { label: 'PRD / Technical Spec Documented', ok: hasApprovedSpec, detail: `${docs.length} project spec(s)` },
      { label: 'QA Regression Suite >= 80% Pass', ok: projTests.length > 0 && qaPassPct >= 80, detail: `${qaPassPct}% (${passCount}/${projTests.length} passed)` },
      { label: 'Release & Rollback Plan Ready', ok: hasReleaseRollback || projReleases.length > 0, detail: `${projReleases.length} release(s)` },
      { label: 'GitHub / External Environment Linked', ok: hasExternalLink, detail: project.githubRepoUrl ? 'GitHub connected' : `${connectors.length} endpoints` },
    ];
    const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
    return { checks, score, qaPassPct };
  }, [workItems, docs, projTests, projReleases, project.githubRepoUrl, connectors]);

  const createRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relForm.versionTag.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE_RELEASE', projectId: project.id, ...relForm }),
      });
      setRelForm({
        versionTag: `v1.${projReleases.length + 1}.0`,
        title: '',
        environment: 'STAGING',
        plannedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        rollbackPlan: 'Revert container tag / git release and restore previous stable build.',
        releaseNotes: '',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const updateReleaseStatus = async (releaseId: string, status: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_RELEASE_STATUS', releaseId, status }),
    });
    await onRefresh();
  };

  const createTestCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tcForm.title.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CREATE_TEST_CASE', projectId: project.id, ...tcForm }),
      });
      setTcForm({ title: '', suiteName: 'Production Smoke & Regression', workItemId: '', steps: '', expectedResult: '' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const updateTestStatus = async (testCaseId: string, lastRunStatus: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_TEST_CASE_STATUS', testCaseId, lastRunStatus }),
    });
    await onRefresh();
  };

  const saveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connForm.toolName.trim()) return;
    setBusy(true);
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SAVE_EXTERNAL_CONNECTOR', projectId: project.id, ...connForm }),
      });
      setConnForm((p) => ({ ...p, toolName: '', loginUrl: '', notes: '' }));
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const deleteConnector = async (id: string) => {
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_EXTERNAL_CONNECTOR', id }),
    });
    await onRefresh();
  };

  const gitWebhookCurl = `curl -X POST https://bemserp.work/api/projects/webhooks/github \\
  -H "Content-Type: application/json" \\
  -d '{"projectCode":"${project.projectCode}","event":"push","branch":"${project.githubBranch || 'main'}"}'`;

  return (
    <div className="space-y-4">
      {/* Production Go-Live Readiness Gate Score Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-700">
              <Rocket className="h-3 w-3" /> Production Lifecycle &amp; External Integrations
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">
              End-to-End Release Pipeline, QA Verification &amp; External Systems
            </h3>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Production Readiness</div>
              <div className={`text-lg font-black ${readiness.score >= 80 ? 'text-emerald-700' : 'text-amber-600'}`}>
                {readiness.score}% Ready
              </div>
            </div>
            <ShieldCheck className={`h-7 w-7 ${readiness.score >= 80 ? 'text-emerald-600' : 'text-amber-500'}`} />
          </div>
        </div>

        {/* 5 Automated Go-Live Gate Checks */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {readiness.checks.map((c, i) => (
            <div
              key={i}
              className={`rounded-xl border p-2.5 text-xs ${
                c.ok ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                {c.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                )}
                <span className="truncate">{c.label}</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-1 pl-5">{c.detail}</div>
            </div>
          ))}
        </div>

        {/* Sub-Navigation */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setSubTab('pipeline')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'pipeline' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Rocket className="h-3.5 w-3.5" /> Environment &amp; Release Pipeline ({projReleases.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('qa')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'qa' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" /> QA Test Matrix &amp; UAT ({projTests.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('integrations')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'integrations' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Globe className="h-3.5 w-3.5" /> External Systems, GitHub &amp; Webhooks ({connectors.length + (project.githubRepoUrl ? 1 : 0)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('handover')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'handover' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" /> Staff Technical Handovers &amp; Closure ({handovers.length})
          </button>
        </div>
      </div>

      {/* 1. Environment Promotion & Production Release Pipeline */}
      {subTab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ENV_STAGES.map((env) => {
              const envReleases = projReleases.filter((r) => String(r.environment || 'PRODUCTION').toUpperCase() === env);
              const envEndpoints = connectors.filter((c) => String(c.environment || '').toUpperCase() === env);
              return (
                <div key={env} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-800">{env}</span>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {envReleases.length} build(s)
                    </span>
                  </div>
                  {envEndpoints.map((ep) => (
                    <a
                      key={ep.id}
                      href={ep.loginUrl || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-orange-300"
                    >
                      <span className="truncate">{ep.toolName}: {ep.loginUrl}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                    </a>
                  ))}
                  {envReleases.length === 0 ? (
                    <p className="text-[11px] text-slate-400 py-4 text-center">No release promoted to {env} yet.</p>
                  ) : (
                    envReleases.map((rel) => (
                      <div key={rel.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-black text-orange-700">{rel.versionTag}</span>
                          <select
                            value={rel.status}
                            onChange={(e) => void updateReleaseStatus(rel.id, e.target.value)}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold"
                          >
                            {['PLANNED', 'DEV_COMPLETE', 'QA_VERIFIED', 'RELEASE_CANDIDATE', 'APPROVED', 'DEPLOYED', 'VERIFIED'].map((st) => (
                              <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                            ))}
                          </select>
                        </div>
                        <div className="font-bold text-slate-900">{rel.title}</div>
                        <div className="text-[10px] text-slate-500">Target: {fmtDate(rel.plannedDate)}</div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={createRelease} className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs h-fit">
            <h4 className="text-sm font-black text-slate-900">Cut New Release Build</h4>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={relForm.versionTag}
                onChange={(e) => setRelForm((p) => ({ ...p, versionTag: e.target.value }))}
                placeholder="v1.0.0"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono font-bold"
              />
              <select
                value={relForm.environment}
                onChange={(e) => setRelForm((p) => ({ ...p, environment: e.target.value }))}
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-bold"
              >
                {ENV_STAGES.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>
            <input
              required
              value={relForm.title}
              onChange={(e) => setRelForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Release title (e.g. Production Rollout v1)"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <input
              type="date"
              value={relForm.plannedDate}
              onChange={(e) => setRelForm((p) => ({ ...p, plannedDate: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <textarea
              rows={2}
              value={relForm.rollbackPlan}
              onChange={(e) => setRelForm((p) => ({ ...p, rollbackPlan: e.target.value }))}
              placeholder="Emergency Rollback Plan..."
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-orange-600 py-2 font-bold text-white hover:bg-orange-700">
              + Schedule Release Build
            </button>
          </form>
        </div>
      )}

      {/* 2. QA Test Matrix & UAT Sign-off */}
      {subTab === 'qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-black text-slate-900">QA Test Suite &amp; UAT Matrix ({projTests.length})</span>
              <span className="font-bold text-emerald-700">{readiness.qaPassPct}% Passing</span>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {projTests.length === 0 ? (
                <p className="py-10 text-center text-slate-400">No QA test cases defined yet. Add test scenarios on the right.</p>
              ) : (
                projTests.map((tc) => (
                  <div key={tc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50">
                    <div>
                      <div className="font-bold text-slate-900">{tc.title}</div>
                      <div className="text-[11px] text-slate-500">
                        Suite: {tc.suiteName} {tc.workItem ? `· Linked to ${tc.workItem.itemKey}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {(['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void updateTestStatus(tc.id, st)}
                          className={`rounded-md px-2 py-1 text-[10px] font-extrabold transition ${
                            tc.lastRunStatus === st
                              ? st === 'PASS'
                                ? 'bg-emerald-600 text-white'
                                : st === 'FAIL'
                                ? 'bg-red-600 text-white'
                                : st === 'BLOCKED'
                                ? 'bg-amber-500 text-white'
                                : 'bg-slate-800 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await postProjectAction({
                              action: 'RAISE_BUG_FROM_TEST_CASE',
                              projectId: project.id,
                              testCaseId: tc.id,
                            });
                            await onRefresh();
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="ml-1 inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-extrabold text-rose-700 hover:bg-rose-100"
                        title="Automatically create a linked Bug ticket in the project backlog"
                      >
                        <Bug className="h-3 w-3" /> + Raise Bug
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <form onSubmit={createTestCase} className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs h-fit">
            <h4 className="text-sm font-black text-slate-900">Add QA / UAT Test Case</h4>
            <input
              required
              value={tcForm.title}
              onChange={(e) => setTcForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Test scenario (e.g. Verify Biometric Check-in Offline Fallback)"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <select
              value={tcForm.workItemId}
              onChange={(e) => setTcForm((p) => ({ ...p, workItemId: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              <option value="">Link to Story / Bug (Optional)...</option>
              {workItems.map((w) => <option key={w.id} value={w.id}>{w.itemKey} · {w.title}</option>)}
            </select>
            <textarea
              rows={2}
              value={tcForm.expectedResult}
              onChange={(e) => setTcForm((p) => ({ ...p, expectedResult: e.target.value }))}
              placeholder="Expected pass result..."
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-slate-900 py-2 font-bold text-white">
              + Add Test Case
            </button>
          </form>
        </div>
      )}

      {/* 3. External Systems, GitHub, Environments & Webhook Bridge */}
      {subTab === 'integrations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            {/* Git & Webhook Automation Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
                  <FolderGit2 className="h-4 w-4 text-orange-600" /> GitHub / GitLab &amp; CI/CD Webhook Bridge
                </span>
                {project.githubRepoUrl && (
                  <a href={project.githubRepoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-orange-700 hover:underline">
                    Open Repo ({project.githubBranch || 'main'}) <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <p className="text-slate-500">
                Reference <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-orange-700">BEMS-XXX</code> in commits or PR titles to link code changes directly to project issues.
              </p>
              <div className="rounded-xl border border-slate-200 bg-slate-900 p-3 text-[11px] font-mono text-slate-100 flex items-start justify-between gap-2">
                <pre className="overflow-x-auto whitespace-pre-wrap">{gitWebhookCurl}</pre>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(gitWebhookCurl);
                    setCopiedCmd(true);
                    setTimeout(() => setCopiedCmd(false), 2000);
                  }}
                  className="shrink-0 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-bold text-white hover:bg-slate-700"
                >
                  {copiedCmd ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* Connected External Systems List */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs">
              <div className="font-black text-slate-900">Connected External Tools &amp; Live Environments ({connectors.length})</div>
              {connectors.length === 0 ? (
                <p className="text-slate-400 py-4 text-center">
                  Connect Figma, Swagger/Postman API Docs, Staging/Production URLs, Sentry, or Slack/WhatsApp channels on the right.
                </p>
              ) : (
                connectors.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-600">
                          {c.category} · {c.environment}
                        </span>
                        <span className="font-bold text-slate-900">{c.toolName}</span>
                      </div>
                      {c.loginUrl && (
                        <a href={c.loginUrl} target="_blank" rel="noreferrer" className="text-[11px] text-orange-700 hover:underline truncate block mt-0.5">
                          {c.loginUrl}
                        </a>
                      )}
                      {c.notes && <div className="text-[11px] text-slate-500 mt-0.5">{c.notes}</div>}
                    </div>
                    <button type="button" onClick={() => void deleteConnector(c.id)} className="text-slate-400 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Add External System Connector Form */}
          <form onSubmit={saveConnector} className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5 text-xs h-fit">
            <h4 className="text-sm font-black text-slate-900">Connect External System / Environment</h4>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={connForm.category}
                onChange={(e) => setConnForm((p) => ({ ...p, category: e.target.value }))}
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-bold"
              >
                <option value="ENVIRONMENT_URL">Live Environment URL</option>
                <option value="FIGMA_DESIGN">Figma / UI Prototype</option>
                <option value="API_DOCS">Swagger / Postman API</option>
                <option value="MONITORING">Sentry / Cloud Logs</option>
                <option value="CHAT_BRIDGE">Slack / WhatsApp Bot</option>
                <option value="CI_CD">GitHub Actions / CI-CD</option>
              </select>
              <select
                value={connForm.environment}
                onChange={(e) => setConnForm((p) => ({ ...p, environment: e.target.value }))}
                className="rounded-lg border border-slate-200 px-2 py-1.5 font-bold"
              >
                {ENV_STAGES.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </div>
            <input
              required
              value={connForm.toolName}
              onChange={(e) => setConnForm((p) => ({ ...p, toolName: e.target.value }))}
              placeholder="System Name (e.g. Production Web App, Figma Design System)"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <input
              value={connForm.loginUrl}
              onChange={(e) => setConnForm((p) => ({ ...p, loginUrl: e.target.value }))}
              placeholder="Endpoint / Dashboard URL (https://...)"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-100">
              <input
                value={connForm.githubRepoUrl}
                onChange={(e) => setConnForm((p) => ({ ...p, githubRepoUrl: e.target.value }))}
                placeholder="GitHub Repo URL"
                className="col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
              <input
                value={connForm.githubBranch}
                onChange={(e) => setConnForm((p) => ({ ...p, githubBranch: e.target.value }))}
                placeholder="main"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
            <textarea
              rows={2}
              value={connForm.notes}
              onChange={(e) => setConnForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Integration notes, webhook channel, or health SLA..."
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
            />
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-orange-600 py-2 font-bold text-white hover:bg-orange-700">
              + Save External System Link
            </button>
          </form>
        </div>
      )}

      {/* 4. Staff Technical Handover Dossiers & Production Operational Closure */}
      {subTab === 'handover' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">
                  Staff Technical &amp; Operational Handover Dossiers ({handovers.length})
                </h4>
                <p className="text-xs text-slate-500">
                  Mandatory engineering, infrastructure, and operations knowledge transfer before project closure or release sign-off.
                </p>
              </div>
            </div>

            {handovers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                No staff handover dossiers submitted yet. Use the form on the right to submit architecture, credentials &amp; operational handover notes.
              </div>
            ) : (
              <div className="space-y-2.5">
                {handovers.map((h: any) => (
                  <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-black text-slate-900">
                          {h.docTitle || 'Technical Handover Dossier'}
                        </span>
                        <div className="text-[11px] text-slate-500">
                          Submitted by <strong>{h.employee?.legalName || 'Engineer'}</strong> ({h.employee?.jobTitle || 'Staff'})
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            h.submissionStatus === 'VERIFIED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {h.submissionStatus}
                        </span>
                        {h.submissionStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await postProjectAction({
                                action: 'UPSERT_STAFF_HANDOVER',
                                projectId: project.id,
                                employeeId: h.employeeId,
                                submissionStatus: 'VERIFIED',
                              });
                              await onRefresh();
                            }}
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                          >
                            Verify Sign-Off ✓
                          </button>
                        )}
                      </div>
                    </div>
                    {h.docSummary && <p className="text-xs text-slate-700 whitespace-pre-wrap">{h.docSummary}</p>}
                    {h.docUrl && (
                      <a
                        href={h.docUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
                      >
                        Open Handover Document / Runbook <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!handoverForm.docTitle.trim()) return;
              setBusy(true);
              try {
                await postProjectAction({
                  action: 'UPSERT_STAFF_HANDOVER',
                  projectId: project.id,
                  employeeId: handoverForm.employeeId || undefined,
                  docTitle: handoverForm.docTitle.trim(),
                  docUrl: handoverForm.docUrl.trim() || null,
                  docSummary: `${handoverForm.docSummary.trim()}\n\nTech Stack: ${handoverForm.technologiesUsed}`,
                  submissionStatus: 'SUBMITTED',
                });
                setHandoverForm({ ...handoverForm, docTitle: '', docUrl: '', docSummary: '' });
                await onRefresh();
              } finally {
                setBusy(false);
              }
            }}
            className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3 text-xs h-fit"
          >
            <h4 className="text-sm font-black text-slate-900">Submit Staff Handover Dossier</h4>
            <select
              value={handoverForm.employeeId}
              onChange={(e) => setHandoverForm({ ...handoverForm, employeeId: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-semibold"
            >
              <option value="">Current Signed-In Staff</option>
              {staffOptions.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.legalName} ({s.jobTitle || s.role})
                </option>
              ))}
            </select>
            <input
              required
              value={handoverForm.docTitle}
              onChange={(e) => setHandoverForm({ ...handoverForm, docTitle: e.target.value })}
              placeholder="Handover Title (e.g. Backend API & DB Migration Handover)"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 font-semibold"
            />
            <input
              value={handoverForm.docUrl}
              onChange={(e) => setHandoverForm({ ...handoverForm, docUrl: e.target.value })}
              placeholder="External Runbook / Repo / Video Walkthrough URL"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
            <input
              value={handoverForm.technologiesUsed}
              onChange={(e) => setHandoverForm({ ...handoverForm, technologiesUsed: e.target.value })}
              placeholder="Technologies, Services & Infrastructure Used"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
            <textarea
              required
              rows={4}
              value={handoverForm.docSummary}
              onChange={(e) => setHandoverForm({ ...handoverForm, docSummary: e.target.value })}
              placeholder="Operational runbook notes, cron jobs, env vars, known edge cases, and support escalation contacts..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-slate-900 py-2 font-bold text-white hover:bg-slate-800"
            >
              Submit Handover Dossier for Verification
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
