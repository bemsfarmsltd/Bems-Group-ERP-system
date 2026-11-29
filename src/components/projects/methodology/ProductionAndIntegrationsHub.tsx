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
  FlaskConical,
  Bug,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  GitBranch,
  GitPullRequest,
  GitCommit,
  Play,
  RefreshCw,
  DollarSign,
  Wrench,
} from 'lucide-react';
import { fmtDate, postProjectAction } from './types';

interface ProductionAndIntegrationsHubProps {
  project: any;
  workItems: any[];
  releases: any[];
  testCases: any[];
  staffOptions?: any[];
  actorRole?: string;
  onRefresh: () => Promise<void>;
}

const ENV_STAGES = ['DEVELOPMENT', 'STAGING', 'UAT', 'PRODUCTION'] as const;

const VAULT_CATEGORIES = [
  { key: 'TECH_STACK', label: 'Tool / Technology Stack' },
  { key: 'CLOUD_HOSTING', label: 'Cloud / Hosting / Server' },
  { key: 'DATABASE', label: 'Database / Redis / Storage' },
  { key: 'GITHUB', label: 'GitHub PAT / Deploy Token' },
  { key: 'SAAS_SUBSCRIPTION', label: 'SaaS / API Subscription' },
  { key: 'AUTH_OAUTH', label: 'Auth / OAuth / 2FA Recovery' },
  { key: 'DOMAIN_SSL', label: 'Domain / DNS / SSL' },
];

function parseVaultNotes(raw?: string | null): {
  text: string;
  authType?: string;
  billingCycle?: string;
  costNgn?: number | null;
  renewalDate?: string | null;
  financeReqNumber?: string | null;
} {
  if (!raw) return { text: '' };
  try {
    const p = JSON.parse(raw);
    if (typeof p === 'object' && p !== null) return p;
    return { text: String(raw) };
  } catch {
    return { text: String(raw) };
  }
}

export default function ProductionAndIntegrationsHub({
  project,
  workItems,
  releases,
  testCases,
  staffOptions = [],
  actorRole = 'GMD',
  onRefresh,
}: ProductionAndIntegrationsHubProps) {
  const isAdminViewer = ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(String(actorRole || 'GMD').toUpperCase());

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

  const [subTab, setSubTab] = useState<'github' | 'vault' | 'pipeline' | 'qa' | 'handover'>('github');
  const [integrationProvider, setIntegrationProvider] = useState<'GITHUB' | 'GITLAB_BITBUCKET' | 'CLOUD_UPTIME' | 'FIGMA_DESIGN' | 'SLACK_SENTRY'>('GITHUB');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const notify = (m: string) => {
    setToast(m);
    setErrMsg(null);
    setTimeout(() => setToast(null), 4000);
  };

  // GitHub 2-Way Execution Engine State
  const [repoUrlInput, setRepoUrlInput] = useState(project.githubRepoUrl || '');
  const [repoBranchInput, setRepoBranchInput] = useState(project.githubBranch || 'main');
  const [ghData, setGhData] = useState<any>(null);
  const [ghLoading, setGhLoading] = useState(false);
  const [accountRepos, setAccountRepos] = useState<any[]>([]);
  const [ghUsername, setGhUsername] = useState<string | null>(null);
  const [showGhConnectModal, setShowGhConnectModal] = useState(false);
  const [ghTokenInput, setGhTokenInput] = useState('');
  const [ghConnecting, setGhConnecting] = useState(false);

  React.useEffect(() => {
    void postProjectAction({
      action: 'GITHUB_LIST_ACCOUNT_REPOS',
      projectId: project.id,
      orgName: 'bemsfarmsltd',
    }).then((res) => {
      if (res?.repos) setAccountRepos(res.repos);
      if (res?.username) setGhUsername(res.username);
    });
  }, [project.id]);

  const [newBranchForm, setNewBranchForm] = useState({
    workItemId: '',
    branchName: '',
    baseBranch: project.githubBranch || 'main',
  });
  const [newPrForm, setNewPrForm] = useState({
    title: '',
    head: '',
    base: project.githubBranch || 'main',
    body: '',
  });
  const [workflowDispatchForm, setWorkflowDispatchForm] = useState({
    workflowFile: 'deploy.yml',
    ref: project.githubBranch || 'main',
  });

  // Multi-System Ecosystem Connectors (GitLab/Bitbucket, Cloud Uptime, Figma, Slack/WhatsApp & Sentry)
  const findSavedConnector = (cat: string) =>
    connectors.find((c: any) => String(c.category || '').toUpperCase() === cat);

  const savedGitLab = findSavedConnector('GITLAB_BITBUCKET');
  const savedCloud = findSavedConnector('CLOUD_UPTIME');
  const savedFigma = findSavedConnector('FIGMA_DESIGN');
  const savedChannel = findSavedConnector('SLACK_WHATSAPP');

  const [gitAltForm, setGitAltForm] = useState({
    provider: savedGitLab?.toolName || 'GitLab Enterprise',
    repoUrl: savedGitLab?.loginUrl || '',
    branch: savedGitLab?.username || 'main',
    notes: savedGitLab?.notes || '',
  });

  const [cloudForm, setCloudForm] = useState({
    provider: savedCloud?.toolName || 'Vercel / Cloud Production',
    productionUrl: savedCloud?.loginUrl || '',
    deployWebhookUrl: savedCloud?.notes || '',
  });
  const [pingResult, setPingResult] = useState<any>(null);
  const [pinging, setPinging] = useState(false);

  const [figmaForm, setFigmaForm] = useState({
    title: savedFigma?.toolName || `${project.title} — UI/UX & Architecture Spec`,
    figmaUrl: savedFigma?.loginUrl || '',
    notes: savedFigma?.notes || '',
  });

  const [channelForm, setChannelForm] = useState({
    channelName: savedChannel?.toolName || `#${String(project.projectCode || 'proj').toLowerCase()}-alerts`,
    webhookUrl: savedChannel?.loginUrl || '',
    meetingUrl: savedChannel?.username && savedChannel.username !== 'system-connector' ? savedChannel.username : 'https://meet.google.com/new',
    testMessage: `Milestone & release check for ${project.projectCode} (${project.title})`,
  });
  const [incidentSimTitle, setIncidentSimTitle] = useState('TypeError: PaymentGateway timeout on /api/checkout');

  // Encrypted Vault + Finance Subscription State
  const [vaultForm, setVaultForm] = useState({
    toolName: '',
    category: 'TECH_STACK',
    environment: 'PROD',
    loginUrl: '',
    username: '',
    secret: '',
    authType: 'PASSWORD_2FA',
    billingCycle: 'MONTHLY',
    costNgn: '',
    renewalDate: '',
    connectToFinance: true,
    notes: '',
  });
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({});

  // Releases & QA State
  const [relForm, setRelForm] = useState({
    versionTag: `v1.${projReleases.length}.0`,
    title: '',
    environment: 'STAGING',
    plannedDate: new Date(Date.now() + 7 * 86400000).toISOString().split(0 as any)[0]?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    rollbackPlan: 'Revert container tag / git release and restore previous stable build.',
    releaseNotes: '',
    publishToGitHub: true,
  });

  const [tcForm, setTcForm] = useState({
    title: '',
    suiteName: 'Production Smoke & Regression',
    workItemId: '',
    steps: '',
    expectedResult: '',
  });

  const [handoverForm, setHandoverForm] = useState({
    employeeId: '',
    docTitle: '',
    docUrl: '',
    docSummary: '',
    technologiesUsed: 'Next.js 15, Fastify, PostgreSQL, Prisma, Monnify Webhook',
  });

  // Automated Production Go-Live Readiness Gate Score (5 enterprise checks)
  const readiness = useMemo(() => {
    const blockedBugs = workItems.filter(
      (w) => w.status === 'BLOCKED' || (w.itemType === 'BUG' && w.status !== 'DONE')
    ).length;
    const hasApprovedSpec = docs.some((d) => d.approvalStatus === 'APPROVED') || docs.length > 0;
    const passCount = projTests.filter((t) => t.lastRunStatus === 'PASS').length;
    const qaPassPct = projTests.length > 0 ? Math.round((passCount / projTests.length) * 100) : 0;
    const hasReleaseRollback = projReleases.some((r) => Boolean(r.rollbackPlan));
    const hasExternalLink = Boolean(project.githubRepoUrl) || connectors.length > 0;

    const checks = [
      { label: 'Zero Open Blocker Bugs', ok: blockedBugs === 0, detail: `${blockedBugs} open bugs/blockers` },
      { label: 'PRD / Technical Spec Documented', ok: hasApprovedSpec, detail: `${docs.length} project spec(s)` },
      {
        label: 'QA Regression Suite >= 80% Pass',
        ok: projTests.length > 0 && qaPassPct >= 80,
        detail: `${qaPassPct}% (${passCount}/${projTests.length} passed)`,
      },
      {
        label: 'Release & Rollback Plan Ready',
        ok: hasReleaseRollback || projReleases.length > 0,
        detail: `${projReleases.length} release(s)`,
      },
      {
        label: 'GitHub / Vault Tools Connected',
        ok: hasExternalLink,
        detail: project.githubRepoUrl ? 'GitHub repo linked' : `${connectors.length} vault entries`,
      },
    ];
    const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
    return { checks, score, qaPassPct };
  }, [workItems, docs, projTests, projReleases, project.githubRepoUrl, connectors]);

  // GitHub Actions
  const handleSaveAndSyncGitHub = async (autoAdvanceIssues = false) => {
    setGhLoading(true);
    setErrMsg(null);
    try {
      if (repoUrlInput.trim() !== (project.githubRepoUrl || '')) {
        await fetch('/api/projects', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: project.id,
            githubRepoUrl: repoUrlInput.trim(),
            githubBranch: repoBranchInput.trim() || 'main',
            githubSyncEnabled: Boolean(repoUrlInput.trim()),
          }),
        });
      }
      const res = await postProjectAction({
        action: 'GITHUB_SYNC_TELEMETRY',
        projectId: project.id,
        githubRepoUrl: repoUrlInput.trim() || project.githubRepoUrl,
        autoAdvanceIssues,
      });
      if (res.error) {
        setErrMsg(res.error);
      } else {
        setGhData(res);
        if (autoAdvanceIssues) {
          await onRefresh();
          notify('Synced live GitHub commits, PRs & auto-advanced matching BEMS-XXX tickets!');
        } else {
          notify(`Connected to GitHub repository ${res.repo?.fullName}!`);
        }
      }
    } finally {
      setGhLoading(false);
    }
  };

  const handleCreateGitHubBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchForm.branchName.trim()) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await postProjectAction({
        action: 'GITHUB_CREATE_BRANCH',
        projectId: project.id,
        ...newBranchForm,
      });
      if (res.error) {
        setErrMsg(res.error);
      } else {
        notify(`Created branch "${res.branchName}" directly on GitHub!`);
        setNewBranchForm({ ...newBranchForm, branchName: '' });
        await handleSaveAndSyncGitHub(false);
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGitHubPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrForm.title.trim() || !newPrForm.head.trim()) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await postProjectAction({
        action: 'GITHUB_CREATE_PR',
        projectId: project.id,
        ...newPrForm,
      });
      if (res.error) {
        setErrMsg(res.error);
      } else {
        notify(`Opened Pull Request #${res.pr?.number} on GitHub!`);
        setNewPrForm({ ...newPrForm, title: '', body: '' });
        await handleSaveAndSyncGitHub(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMergeGitHubPr = async (pullNumber: number) => {
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await postProjectAction({
        action: 'GITHUB_MERGE_PR',
        projectId: project.id,
        pullNumber,
      });
      if (res.error) setErrMsg(res.error);
      else {
        notify(`Merged PR #${pullNumber} on GitHub!`);
        await handleSaveAndSyncGitHub(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerGitHubWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await postProjectAction({
        action: 'GITHUB_TRIGGER_WORKFLOW',
        projectId: project.id,
        ...workflowDispatchForm,
      });
      if (res.error) setErrMsg(res.error);
      else notify(`Dispatched GitHub Actions workflow "${workflowDispatchForm.workflowFile}" on ${workflowDispatchForm.ref}!`);
    } finally {
      setBusy(false);
    }
  };

  // Encrypted Vault + Finance Subscription Handlers
  const handleSaveVaultEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultForm.toolName.trim() || !vaultForm.username.trim() || !vaultForm.secret.trim()) return;
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await fetch('/api/projects/handover', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          toolName: vaultForm.toolName.trim(),
          category: vaultForm.category,
          environment: vaultForm.environment,
          loginUrl: vaultForm.loginUrl.trim() || null,
          username: vaultForm.username.trim(),
          secret: vaultForm.secret,
          authType: vaultForm.authType,
          billingCycle: vaultForm.billingCycle,
          costNgn: Number(vaultForm.costNgn || 0),
          renewalDate: vaultForm.renewalDate || null,
          connectToFinance: vaultForm.connectToFinance && Number(vaultForm.costNgn || 0) > 0,
          notes: vaultForm.notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrMsg(json.error || 'Failed to save encrypted credential.');
      } else {
        setVaultForm({
          ...vaultForm,
          toolName: '',
          loginUrl: '',
          username: '',
          secret: '',
          costNgn: '',
          notes: '',
        });
        await onRefresh();
        notify(
          vaultForm.connectToFinance && Number(vaultForm.costNgn || 0) > 0
            ? 'Encrypted credential saved & Subscription Requisition automatically sent to Finance!'
            : 'Encrypted tool & credential saved in Admin Vault (AES-256-GCM)!'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRevealSecret = async (credentialId: string) => {
    if (revealedSecrets[credentialId]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[credentialId];
        return next;
      });
      return;
    }
    setErrMsg(null);
    const res = await fetch('/api/projects/handover', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REVEAL_SECRET', credentialId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrMsg(json.error || 'Only GMD / Super Admin can decrypt project credentials.');
      return;
    }
    setRevealedSecrets((prev) => ({ ...prev, [credentialId]: json.secret }));
  };

  const handlePushSubscriptionToFinance = async (credentialId: string, costNgn?: number) => {
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await fetch('/api/projects/handover', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'PUSH_SUBSCRIPTION_TO_FINANCE',
          credentialId,
          costNgn: costNgn || 25000,
        }),
      });
      const json = await res.json();
      if (!res.ok) setErrMsg(json.error || 'Failed to raise Finance subscription requisition.');
      else {
        await onRefresh();
        notify(`Raised Finance Requisition ${json.requestNumber} under ${project.projectCode} budget!`);
      }
    } finally {
      setBusy(false);
    }
  };

  const createRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relForm.versionTag.trim()) return;
    setBusy(true);
    try {
      await postProjectAction({
        action: 'CREATE_RELEASE',
        projectId: project.id,
        ...relForm,
      });
      if (relForm.publishToGitHub && project.githubRepoUrl) {
        await postProjectAction({
          action: 'GITHUB_CREATE_RELEASE_TAG',
          projectId: project.id,
          tagName: relForm.versionTag.trim(),
          name: `${relForm.versionTag} — ${relForm.title || project.title}`,
          releaseNotes: relForm.releaseNotes || relForm.rollbackPlan,
          targetCommitish: project.githubBranch || 'main',
        });
      }
      setRelForm({
        versionTag: `v1.${projReleases.length + 1}.0`,
        title: '',
        environment: 'STAGING',
        plannedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        rollbackPlan: 'Revert container tag / git release and restore previous stable build.',
        releaseNotes: '',
        publishToGitHub: true,
      });
      await onRefresh();
      notify('Release build scheduled!');
    } finally {
      setBusy(false);
    }
  };

  const updateReleaseStatus = async (releaseId: string, status: string) => {
    await postProjectAction({ action: 'UPDATE_RELEASE_STATUS', releaseId, status });
    await onRefresh();
  };

  const createTestCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tcForm.title.trim()) return;
    setBusy(true);
    try {
      await postProjectAction({ action: 'CREATE_TEST_CASE', projectId: project.id, ...tcForm });
      setTcForm({ title: '', suiteName: 'Production Smoke & Regression', workItemId: '', steps: '', expectedResult: '' });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const updateTestStatus = async (testCaseId: string, lastRunStatus: string) => {
    await postProjectAction({ action: 'UPDATE_TEST_CASE_STATUS', testCaseId, lastRunStatus });
    await onRefresh();
  };

  const gitWebhookCurl = `curl -X POST http://localhost:4000/api/projects \\
  -H "Content-Type: application/json" \\
  -d '{"action":"GITHUB_WEBHOOK_EVENT","projectCode":"${project.projectCode}","prState":"MERGED","message":"fix: complete deployment [${workItems[0]?.itemKey || 'BEMS-101'}]"}'`;

  return (
    <div className="space-y-4">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between shadow-2xs">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)}>✕</button>
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex items-center justify-between shadow-2xs">
          <span>{errMsg}</span>
          <button type="button" onClick={() => setErrMsg(null)}>✕</button>
        </div>
      )}

      {/* Production Go-Live Readiness Gate Score Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-700">
              <Rocket className="h-3 w-3" /> Stage 6 · Multi-System Integrations, Admin Credential Ledger, Release Pipeline &amp; QA
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">
              Connected Systems (GitHub, GitLab, Cloud/Vercel, Figma, Slack/WhatsApp &amp; Sentry), Project Credentials View &amp; QA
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
            onClick={() => setSubTab('github')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              subTab === 'github' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FolderGit2 className="h-3.5 w-3.5 text-orange-500" /> Connected Systems &amp; DevOps (5)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('vault')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              subTab === 'vault' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Lock className="h-3.5 w-3.5 text-orange-500" /> View Project Credentials &amp; Subscriptions ({connectors.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('pipeline')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              subTab === 'pipeline' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Rocket className="h-3.5 w-3.5" /> Environment &amp; Release Pipeline ({projReleases.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('qa')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              subTab === 'qa' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" /> QA Test Matrix &amp; UAT ({projTests.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('handover')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              subTab === 'handover' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" /> View Staff Docs &amp; Tech Stack Handover ({handovers.length})
          </button>
        </div>
      </div>

      {/* =====================================================================
          1. MULTI-SYSTEM INTEGRATIONS HUB (GITHUB, GITLAB/BITBUCKET, CLOUD UPTIME, FIGMA, SLACK/WHATSAPP & SENTRY)
         ===================================================================== */}
      {subTab === 'github' && (
        <div className="space-y-4">
          {/* 5-System Integration Selector Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {[
              {
                id: 'GITHUB',
                title: '1. GitHub Cloud',
                subtitle: project.githubRepoUrl ? 'Repo Connected' : '1-Click Auth & 2-Way Sync',
                connected: Boolean(project.githubRepoUrl || ghUsername),
              },
              {
                id: 'GITLAB_BITBUCKET',
                title: '2. GitLab & Bitbucket',
                subtitle: savedGitLab?.loginUrl ? 'Enterprise Git Linked' : 'Self-Hosted / Cloud Git',
                connected: Boolean(savedGitLab?.loginUrl),
              },
              {
                id: 'CLOUD_UPTIME',
                title: '3. Cloud & Live Server',
                subtitle: savedCloud?.loginUrl ? 'Uptime & Deploy Hook' : 'Vercel / AWS / Hostinger',
                connected: Boolean(savedCloud?.loginUrl),
              },
              {
                id: 'FIGMA_DESIGN',
                title: '4. Figma & UI Studio',
                subtitle: savedFigma?.loginUrl ? 'Design Embed Active' : 'Live Prototype & Specs',
                connected: Boolean(savedFigma?.loginUrl),
              },
              {
                id: 'SLACK_SENTRY',
                title: '5. Slack, Meet & Sentry',
                subtitle: savedChannel?.loginUrl ? 'Alerts & War-Room Active' : 'Notifications & Auto-Bugs',
                connected: Boolean(savedChannel?.loginUrl),
              },
            ].map((sys) => {
              const active = integrationProvider === sys.id;
              return (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => setIntegrationProvider(sys.id as any)}
                  className={`rounded-2xl border p-3.5 text-left transition flex flex-col justify-between gap-1.5 ${
                    active
                      ? 'border-orange-500 bg-orange-50/50 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900">{sys.title}</span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        sys.connected ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 truncate">{sys.subtitle}</span>
                </button>
              );
            })}
          </div>

          {integrationProvider === 'GITHUB' && (
          <div className="space-y-4">
          {/* Connect & Sync Bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                  1-Click Automated GitHub Integration &amp; Execution Engine
                </span>
                <h4 className="text-sm font-black text-slate-900">
                  Authenticate GitHub Account in 1 Click, Pick a Repo from Dropdown &amp; Auto-Install Webhook
                </h4>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ghUsername ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    GitHub Connected (@{ghUsername})
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    window.open(
                      'https://github.com/settings/tokens/new?description=BEMS%20ERP%201-Click%20Project%20Integration&scopes=repo,workflow,read:org,admin:repo_hook',
                      'bems_github_auth',
                      'width=760,height=780'
                    );
                    setShowGhConnectModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-slate-800 shadow-2xs"
                >
                  <FolderGit2 className="h-3.5 w-3.5 text-orange-400" />
                  {ghUsername ? 'Reconnect GitHub Account' : '🔗 1-Click Authenticate GitHub'}
                </button>
              </div>
            </div>

            {/* Automated Repository Picker Dropdown + 1-Click Bind & Auto-Webhook */}
            <div className="grid grid-cols-1 gap-2 md:grid-cols-12 items-center">
              <div className="md:col-span-5">
                <select
                  value={repoUrlInput}
                  onChange={async (e) => {
                    const url = e.target.value;
                    if (!url) return;
                    setRepoUrlInput(url);
                    const found = accountRepos.find((r) => r.htmlUrl === url);
                    const branch = found?.defaultBranch || 'main';
                    setRepoBranchInput(branch);
                    setGhLoading(true);
                    try {
                      const bindRes = await postProjectAction({
                        action: 'GITHUB_BIND_REPO_AND_WEBHOOK',
                        projectId: project.id,
                        githubRepoUrl: url,
                        githubBranch: branch,
                        installWebhook: true,
                      });
                      await onRefresh();
                      notify(bindRes.webhookNote || 'GitHub repository bound & webhook configured!');
                      const syncRes = await postProjectAction({
                        action: 'GITHUB_SYNC_TELEMETRY',
                        projectId: project.id,
                        githubRepoUrl: url,
                      });
                      if (!syncRes.error) setGhData(syncRes);
                    } finally {
                      setGhLoading(false);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                >
                  <option value="">
                    {accountRepos.length > 0
                      ? `Select from ${accountRepos.length} Detected GitHub Repositories...`
                      : 'Select GitHub Repository...'}
                  </option>
                  {accountRepos.map((r: any) => (
                    <option key={r.id || r.fullName} value={r.htmlUrl}>
                      {r.fullName} ({r.private ? 'Private' : 'Public'} · {r.defaultBranch})
                    </option>
                  ))}
                </select>
              </div>
              <input
                value={repoUrlInput}
                onChange={(e) => setRepoUrlInput(e.target.value)}
                placeholder="Or paste https://github.com/owner/repo"
                className="md:col-span-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
              />
              <button
                type="button"
                disabled={ghLoading}
                onClick={() => void handleSaveAndSyncGitHub(false)}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${ghLoading ? 'animate-spin' : ''}`} />
                {ghLoading ? 'Syncing...' : 'Pull Live Repo'}
              </button>
              <button
                type="button"
                disabled={ghLoading}
                onClick={() => void handleSaveAndSyncGitHub(true)}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white hover:bg-orange-700"
                title="Scans recent commits for BEMS-XXX keys and auto-moves matching tasks to In Progress / Done"
              >
                ⚡ Sync &amp; Advance Issues
              </button>
            </div>
          </div>

          {/* 1-Click GitHub Authentication Popup Modal */}
          {showGhConnectModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!ghTokenInput.trim()) return;
                  setGhConnecting(true);
                  setErrMsg(null);
                  try {
                    const res = await postProjectAction({
                      action: 'GITHUB_ONE_CLICK_CONNECT',
                      projectId: project.id,
                      token: ghTokenInput.trim(),
                    });
                    if (res.error) {
                      setErrMsg(res.error);
                    } else {
                      setGhUsername(res.username);
                      if (res.repos) setAccountRepos(res.repos);
                      setGhTokenInput('');
                      setShowGhConnectModal(false);
                      await onRefresh();
                      notify(
                        `Connected to GitHub as @${res.username}! ${res.repos?.length || 0} repositories loaded into the dropdown.`
                      );
                    }
                  } finally {
                    setGhConnecting(false);
                  }
                }}
                className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 text-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="h-5 w-5 text-orange-600" />
                    <h3 className="text-sm font-black text-slate-900">1-Click GitHub Account Authorization</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGhConnectModal(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <div className="font-bold text-slate-900">How this 1-Click GitHub Popup works:</div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-600">
                    <li>
                      We just opened GitHub&apos;s authorization page in a popup window with <strong>all required BEMS ERP permissions (`repo`, `workflow`, `read:org`, `admin:repo_hook`) pre-checked</strong>.
                    </li>
                    <li>
                      Click the green <strong>Generate token</strong> button at the bottom of that GitHub window and paste it below.
                    </li>
                    <li>
                      BEMS ERP will <strong>encrypt it in the Admin Vault (AES-256-GCM)</strong>, load all your private &amp; public repositories into the dropdown, and <strong>auto-install the GitHub Webhook</strong> whenever you select a repo!
                    </li>
                  </ol>
                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        'https://github.com/settings/tokens/new?description=BEMS%20ERP%201-Click%20Project%20Integration&scopes=repo,workflow,read:org,admin:repo_hook',
                        'bems_github_auth',
                        'width=760,height=780'
                      )
                    }
                    className="inline-flex items-center gap-1 text-orange-600 font-bold hover:underline pt-1"
                  >
                    Re-open GitHub Authorization Popup Window <ExternalLink className="h-3 w-3" />
                  </button>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Paste Authorized GitHub Token (`ghp_...` or `github_pat_...`)
                  </label>
                  <input
                    autoFocus
                    required
                    type="password"
                    value={ghTokenInput}
                    onChange={(e) => setGhTokenInput(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-xs text-slate-900"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowGhConnectModal(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={ghConnecting}
                    className="rounded-xl bg-orange-600 px-4 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    {ghConnecting ? 'Verifying with GitHub...' : 'Connect GitHub & Load All Repos →'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 3-Column Execution Actions: Create Branch from Task | Open Pull Request | Dispatch GitHub Actions Workflow */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Execute 1: Create Feature Branch on GitHub */}
            <form
              onSubmit={handleCreateGitHubBranch}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-orange-600" />
                <h5 className="font-black text-slate-900">1. Create Feature Branch on GitHub</h5>
              </div>
              <p className="text-[11px] text-slate-500">
                Select a BEMS task to auto-generate a branch (`feature/BEMS-101-...`) on GitHub and move the task to `IN PROGRESS`.
              </p>
              <select
                value={newBranchForm.workItemId}
                onChange={(e) => {
                  const id = e.target.value;
                  const item = workItems.find((w) => w.id === id);
                  const slug = item
                    ? `feature/${item.itemKey}-${String(item.title || '')
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, '')
                        .slice(0, 28)}`
                    : '';
                  setNewBranchForm({ ...newBranchForm, workItemId: id, branchName: slug || newBranchForm.branchName });
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold"
              >
                <option value="">Select BEMS Task to branch from...</option>
                {workItems.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.itemKey} · {w.title}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  value={newBranchForm.branchName}
                  onChange={(e) => setNewBranchForm({ ...newBranchForm, branchName: e.target.value })}
                  placeholder="feature/BEMS-101-auth"
                  className="col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                />
                <input
                  value={newBranchForm.baseBranch}
                  onChange={(e) => setNewBranchForm({ ...newBranchForm, baseBranch: e.target.value })}
                  placeholder="from: main"
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-slate-900 py-2 font-bold text-white hover:bg-slate-800"
              >
                Create Branch on GitHub →
              </button>
            </form>

            {/* Execute 2: Open Pull Request on GitHub */}
            <form
              onSubmit={handleCreateGitHubPr}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <GitPullRequest className="h-4 w-4 text-indigo-600" />
                <h5 className="font-black text-slate-900">2. Open Pull Request on GitHub</h5>
              </div>
              <input
                required
                value={newPrForm.title}
                onChange={(e) => setNewPrForm({ ...newPrForm, title: e.target.value })}
                placeholder="PR Title (e.g. feat(BEMS-101): implement biometric sync)"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={newPrForm.head}
                  onChange={(e) => setNewPrForm({ ...newPrForm, head: e.target.value })}
                  placeholder="Head branch (feature/...)"
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                />
                <input
                  required
                  value={newPrForm.base}
                  onChange={(e) => setNewPrForm({ ...newPrForm, base: e.target.value })}
                  placeholder="Base branch (main)"
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                />
              </div>
              <input
                value={newPrForm.body}
                onChange={(e) => setNewPrForm({ ...newPrForm, body: e.target.value })}
                placeholder="PR description / testing notes..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-indigo-600 py-2 font-bold text-white hover:bg-indigo-700"
              >
                Open Pull Request on GitHub →
              </button>
            </form>

            {/* Execute 3: Trigger GitHub Actions CI/CD Workflow */}
            <form
              onSubmit={handleTriggerGitHubWorkflow}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <Play className="h-4 w-4 text-emerald-600" />
                <h5 className="font-black text-slate-900">3. Trigger GitHub Actions Deployment</h5>
              </div>
              <p className="text-[11px] text-slate-500">
                Remotely dispatch a `workflow_dispatch` CI/CD pipeline on your GitHub repository.
              </p>
              <input
                required
                value={workflowDispatchForm.workflowFile}
                onChange={(e) => setWorkflowDispatchForm({ ...workflowDispatchForm, workflowFile: e.target.value })}
                placeholder="Workflow filename (e.g. deploy.yml or ci.yml)"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              />
              <input
                required
                value={workflowDispatchForm.ref}
                onChange={(e) => setWorkflowDispatchForm({ ...workflowDispatchForm, ref: e.target.value })}
                placeholder="Target branch or tag (e.g. main)"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-700"
              >
                ▶ Run GitHub Actions Workflow
              </button>
            </form>
          </div>

          {/* Live Telemetry Panels: Commits, Pull Requests & Branches */}
          {ghData && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Commits with BEMS-XXX issue badges */}
              <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <GitCommit className="h-4 w-4 text-orange-600" /> Recent Commits ({ghData.commits?.length || 0})
                  </h5>
                  <span className="text-[11px] text-slate-500">
                    Branches: <strong>{ghData.branches?.length || 0}</strong>
                  </span>
                </div>
                <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto text-xs">
                  {(ghData.commits || []).map((c: any) => (
                    <div key={c.fullSha} className="py-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800 hover:text-orange-600"
                          >
                            {c.sha}
                          </a>
                          {(c.linkedKeys || []).map((k: string) => (
                            <span
                              key={k}
                              className="rounded bg-orange-50 border border-orange-200 px-1.5 py-0.5 font-mono text-[10px] font-black text-orange-700"
                            >
                              {k}
                            </span>
                          ))}
                          <span className="font-bold text-slate-900 truncate">{c.message.split('\n')[0]}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {c.author} · {fmtDate(c.date)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pull Requests & Actions Runs */}
              <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                <h5 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <GitPullRequest className="h-4 w-4 text-indigo-600" /> Pull Requests ({ghData.pulls?.length || 0}) &amp; CI Runs ({ghData.workflowRuns?.length || 0})
                </h5>
                <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto text-xs">
                  {(ghData.pulls || []).length === 0 ? (
                    <p className="py-6 text-center text-slate-400">No Pull Requests found in repository.</p>
                  ) : (
                    (ghData.pulls || []).map((pr: any) => (
                      <div key={pr.number} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                pr.state === 'MERGED'
                                  ? 'bg-purple-50 text-purple-700'
                                  : pr.state === 'OPEN'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              #{pr.number} {pr.state}
                            </span>
                            <a
                              href={pr.url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-bold text-slate-900 hover:text-orange-600 truncate"
                            >
                              {pr.title}
                            </a>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                            {pr.head} → {pr.base} · by {pr.user}
                          </div>
                        </div>
                        {pr.state === 'OPEN' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleMergeGitHubPr(pr.number)}
                            className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                          >
                            Merge PR
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Inbound Webhook Bridge Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2 text-xs">
            <div className="font-black text-slate-900">
              Inbound GitHub Webhook Endpoint (Auto-Advance `BEMS-XXX` Tickets on Push / PR Merge)
            </div>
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
          </div>
          )}

          {/* =================================================================
              PROVIDER 2: GITLAB & BITBUCKET ENTERPRISE SOURCE CONTROL
             ================================================================= */}
          {integrationProvider === 'GITLAB_BITBUCKET' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                    Alternative Git Providers · GitLab Self-Hosted / Cloud &amp; Atlassian Bitbucket
                  </span>
                  <h4 className="text-sm font-black text-slate-900">
                    Connect GitLab or Bitbucket Repository &amp; Auto-Advance Tickets on Merge Request
                  </h4>
                </div>
                {savedGitLab?.loginUrl && (
                  <a
                    href={savedGitLab.loginUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {savedGitLab.toolName} Linked <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Git Provider</label>
                  <select
                    value={gitAltForm.provider}
                    onChange={(e) => setGitAltForm({ ...gitAltForm, provider: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold"
                  >
                    <option value="GitLab Enterprise">GitLab (Cloud / Self-Hosted)</option>
                    <option value="Bitbucket Cloud">Atlassian Bitbucket</option>
                    <option value="Gitea / Self-Hosted Git">Gitea / Custom Git Server</option>
                  </select>
                </div>
                <div className="md:col-span-5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Repository URL</label>
                  <input
                    value={gitAltForm.repoUrl}
                    onChange={(e) => setGitAltForm({ ...gitAltForm, repoUrl: e.target.value })}
                    placeholder="https://gitlab.com/bems-group/smartairs-core"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Default Branch</label>
                  <input
                    value={gitAltForm.branch}
                    onChange={(e) => setGitAltForm({ ...gitAltForm, branch: e.target.value })}
                    placeholder="main"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono"
                  />
                </div>
                <div className="md:col-span-2 flex items-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await postProjectAction({
                          action: 'SAVE_PROJECT_INTEGRATION_CONNECTOR',
                          projectId: project.id,
                          category: 'GITLAB_BITBUCKET',
                          toolName: gitAltForm.provider,
                          loginUrl: gitAltForm.repoUrl,
                          username: gitAltForm.branch,
                          notes: gitAltForm.notes,
                        });
                        await onRefresh();
                        notify(`${gitAltForm.provider} repository bound to ${project.projectCode}!`);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="w-full rounded-xl bg-orange-600 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    Bind Repository
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              PROVIDER 3: CLOUD, VERCEL, AWS & LIVE SERVER UPTIME MONITOR + 1-CLICK DEPLOY HOOK
             ================================================================= */}
          {integrationProvider === 'CLOUD_UPTIME' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                    Vercel · AWS · Hostinger · DigitalOcean · Production Server Uptime &amp; Deploy Hook
                  </span>
                  <h4 className="text-sm font-black text-slate-900">
                    Live Production Health Ping (HTTP Status &amp; Latency) + 1-Click Cloud Deploy Trigger
                  </h4>
                </div>
                {pingResult && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-extrabold ${
                      pingResult.online
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {pingResult.online ? `ONLINE (${pingResult.statusCode})` : `DOWN (${pingResult.statusText})`} ·{' '}
                    {pingResult.latencyMs}ms · {pingResult.server}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Hosting Platform</label>
                  <select
                    value={cloudForm.provider}
                    onChange={(e) => setCloudForm({ ...cloudForm, provider: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold"
                  >
                    <option value="Vercel Cloud">Vercel Cloud</option>
                    <option value="AWS / EC2 / ECS">AWS (EC2 / ECS / Amplify)</option>
                    <option value="Hostinger VPS / Cloud">Hostinger VPS / Cloud</option>
                    <option value="DigitalOcean / Render">DigitalOcean / Render / Railway</option>
                    <option value="On-Premise / Custom Server">On-Premise / Custom Server</option>
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Live Production / Health URL
                  </label>
                  <input
                    value={cloudForm.productionUrl}
                    onChange={(e) => setCloudForm({ ...cloudForm, productionUrl: e.target.value })}
                    placeholder="https://app.bemsgroup.com or https://.../api/health"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                  />
                </div>
                <div className="md:col-span-5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Deploy Webhook URL (Vercel / Render / Cloud Hook)
                  </label>
                  <input
                    value={cloudForm.deployWebhookUrl}
                    onChange={(e) => setCloudForm({ ...cloudForm, deployWebhookUrl: e.target.value })}
                    placeholder="https://api.vercel.com/v1/integrations/deploy/prj_..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await postProjectAction({
                        action: 'SAVE_PROJECT_INTEGRATION_CONNECTOR',
                        projectId: project.id,
                        category: 'CLOUD_UPTIME',
                        toolName: cloudForm.provider,
                        loginUrl: cloudForm.productionUrl,
                        notes: cloudForm.deployWebhookUrl,
                      });
                      await onRefresh();
                      notify(`Saved ${cloudForm.provider} production URL & deploy webhook!`);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800"
                >
                  Save Cloud Endpoints
                </button>
                <button
                  type="button"
                  disabled={pinging || !cloudForm.productionUrl.trim()}
                  onClick={async () => {
                    setPinging(true);
                    try {
                      const res = await postProjectAction({
                        action: 'PING_LIVE_ENVIRONMENT',
                        targetUrl: cloudForm.productionUrl.trim(),
                      });
                      if (res.error) setErrMsg(res.error);
                      else {
                        setPingResult(res);
                        notify(
                          `Health check: ${res.online ? 'ONLINE' : 'UNREACHABLE'} (HTTP ${res.statusCode} in ${res.latencyMs}ms)`
                        );
                      }
                    } finally {
                      setPinging(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-800 hover:border-orange-300"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${pinging ? 'animate-spin' : ''}`} />
                  {pinging ? 'Pinging Server...' : '⚡ Ping Live Server Now'}
                </button>
                {cloudForm.deployWebhookUrl.trim() && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await postProjectAction({
                          action: 'TRIGGER_DEPLOY_WEBHOOK',
                          deployHookUrl: cloudForm.deployWebhookUrl.trim(),
                          environment: 'PRODUCTION',
                        });
                        if (res.error) setErrMsg(res.error);
                        else notify(res.note || 'Cloud deployment triggered!');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    <Rocket className="h-3.5 w-3.5" /> Trigger Cloud Deploy Hook →
                  </button>
                )}
              </div>
            </div>
          )}

          {/* =================================================================
              PROVIDER 4: FIGMA & UI/UX CREATIVE DESIGN STUDIO EMBED
             ================================================================= */}
          {integrationProvider === 'FIGMA_DESIGN' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                    Figma · FigJam · Studio Arella UI/UX &amp; Creative Prototype Bridge
                  </span>
                  <h4 className="text-sm font-black text-slate-900">
                    Bind Live Figma File or Interactive UI Prototype Directly Inside the Project
                  </h4>
                </div>
                {figmaForm.figmaUrl && (
                  <a
                    href={figmaForm.figmaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-bold text-slate-800 hover:border-orange-300"
                  >
                    Open in Figma <ExternalLink className="h-3.5 w-3.5 text-orange-600" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Design Board Title</label>
                  <input
                    value={figmaForm.title}
                    onChange={(e) => setFigmaForm({ ...figmaForm, title: e.target.value })}
                    placeholder="SmartAIRS Mobile & Admin UI System"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Figma File / Prototype Share URL
                  </label>
                  <input
                    value={figmaForm.figmaUrl}
                    onChange={(e) => setFigmaForm({ ...figmaForm, figmaUrl: e.target.value })}
                    placeholder="https://www.figma.com/file/... or https://www.figma.com/design/..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono"
                  />
                </div>
                <div className="md:col-span-2 flex items-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await postProjectAction({
                          action: 'SAVE_PROJECT_INTEGRATION_CONNECTOR',
                          projectId: project.id,
                          category: 'FIGMA_DESIGN',
                          toolName: figmaForm.title,
                          loginUrl: figmaForm.figmaUrl,
                          notes: figmaForm.notes,
                        });
                        await onRefresh();
                        notify('Figma design canvas bound to project!');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="w-full rounded-xl bg-orange-600 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    Save Figma Link
                  </button>
                </div>
              </div>

              {figmaForm.figmaUrl && figmaForm.figmaUrl.includes('figma.com') && (
                <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 h-[420px]">
                  <iframe
                    title="Figma Live Embed"
                    className="w-full h-full border-0"
                    allowFullScreen
                    src={`https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(figmaForm.figmaUrl)}`}
                  />
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              PROVIDER 5: SLACK / WHATSAPP ALERT BRIDGE, WAR-ROOM MEET LINK & SENTRY ERROR-TO-BUG
             ================================================================= */}
          {integrationProvider === 'SLACK_SENTRY' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                    Slack · WhatsApp Business · Microsoft Teams · Google Meet / Zoom War-Room
                  </span>
                  <h4 className="text-sm font-black text-slate-900">
                    Project Channel Alert Webhook &amp; 1-Click Standup / War-Room Bridge
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Channel Name / Group Label
                    </label>
                    <input
                      value={channelForm.channelName}
                      onChange={(e) => setChannelForm({ ...channelForm, channelName: e.target.value })}
                      placeholder="#smartairs-engineering"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Standup / War-Room Video Link (Google Meet / Zoom)
                    </label>
                    <input
                      value={channelForm.meetingUrl}
                      onChange={(e) => setChannelForm({ ...channelForm, meetingUrl: e.target.value })}
                      placeholder="https://meet.google.com/..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Inbound Slack / WhatsApp / Teams Webhook URL
                  </label>
                  <input
                    value={channelForm.webhookUrl}
                    onChange={(e) => setChannelForm({ ...channelForm, webhookUrl: e.target.value })}
                    placeholder="https://hooks.slack.com/services/... or WhatsApp Gateway URL"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await postProjectAction({
                          action: 'SAVE_PROJECT_INTEGRATION_CONNECTOR',
                          projectId: project.id,
                          category: 'SLACK_WHATSAPP',
                          toolName: channelForm.channelName,
                          loginUrl: channelForm.webhookUrl,
                          username: channelForm.meetingUrl,
                        });
                        await onRefresh();
                        notify(`Saved ${channelForm.channelName} webhook & war-room link!`);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl bg-slate-900 px-3.5 py-2 font-bold text-white hover:bg-slate-800"
                  >
                    Save Channel &amp; Meeting Room
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await postProjectAction({
                          action: 'SEND_CHANNEL_ALERT',
                          projectId: project.id,
                          webhookUrl: channelForm.webhookUrl,
                          channelType: channelForm.channelName,
                          message: channelForm.testMessage,
                        });
                        notify(res.note || 'Broadcast sent!');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl bg-orange-600 px-3.5 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    📢 Send Test Alert to Channel
                  </button>
                  {channelForm.meetingUrl && (
                    <a
                      href={channelForm.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-bold text-slate-800 hover:border-orange-300"
                    >
                      Join Standup / War-Room <ExternalLink className="h-3 w-3 text-orange-600" />
                    </a>
                  )}
                </div>
              </div>

              {/* Right Card: Sentry / Production Crash-to-Bug Intake */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
                    Sentry · Datadog · Production Exception Intake
                  </span>
                  <h4 className="text-sm font-black text-slate-900">
                    Auto-Create `CRITICAL` Board Bugs from Production Crashes
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Any unhandled exception posted to this project&apos;s incident webhook automatically creates an `URGENT / CRITICAL` Bug ticket on the board.
                  </p>
                </div>
                <input
                  value={incidentSimTitle}
                  onChange={(e) => setIncidentSimTitle(e.target.value)}
                  placeholder="Exception title..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await postProjectAction({
                        action: 'SENTRY_INCIDENT_WEBHOOK',
                        projectId: project.id,
                        projectCode: project.projectCode,
                        title: incidentSimTitle,
                        culprit: 'production-api-worker',
                      });
                      await onRefresh();
                      notify(res.note || 'Created CRITICAL production bug on project board!');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 font-bold text-white hover:bg-rose-700"
                >
                  <Bug className="h-3.5 w-3.5" /> Simulate Production Crash → Auto-Create Critical Bug
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          2. ADMIN-ONLY PROJECT CREDENTIALS, TOOLS & SUBSCRIPTIONS VIEW (STAFF SUBMIT ON STAFF PORTAL)
         ===================================================================== */}
      {subTab === 'vault' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                  <Lock className="h-3 w-3 text-orange-400" /> Admin Project Credential Inspection Ledger (AES-256-GCM)
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  Staff submit tools &amp; credentials from the Staff Portal · Admin views, decrypts &amp; pushes subscriptions to Finance here
                </span>
              </div>
              <h4 className="text-sm font-black text-slate-900 mt-1">
                {project.projectCode} · Project Tools, Login Credentials, Auth &amp; Subscriptions Ledger ({connectors.length})
              </h4>
            </div>
          </div>

          {connectors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No tools, login credentials, or subscriptions have been submitted by staff for <strong>{project.title}</strong> yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {connectors.map((c: any) => {
                const meta = parseVaultNotes(c.notes);
                const revealed = revealedSecrets[c.id];
                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 hover:border-slate-300 transition"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-extrabold uppercase text-slate-700">
                          {c.category} · {c.environment}
                        </span>
                        <span className="text-xs font-black text-slate-900">{c.toolName}</span>
                        {meta.costNgn && Number(meta.costNgn) > 0 && (
                          <span className="rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-black text-orange-700">
                            ₦{Number(meta.costNgn).toLocaleString()} / {meta.billingCycle || 'MONTHLY'}
                          </span>
                        )}
                        {meta.financeReqNumber && (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                            Finance Linked: {meta.financeReqNumber}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isAdminViewer && (
                          <button
                            type="button"
                            onClick={() => void handleToggleRevealSecret(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-800 hover:border-orange-300"
                          >
                            {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                            {revealed ? 'Hide Secret' : 'Decrypt Secret'}
                          </button>
                        )}
                        {!meta.financeReqNumber && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePushSubscriptionToFinance(c.id, Number(meta.costNgn || 25000))}
                            className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-orange-700"
                            title="Create a linked ExpenditureRequest in Finance & Project Burn"
                          >
                            <DollarSign className="h-3 w-3" /> Push to Finance
                          </button>
                        )}
                        {isAdminViewer && (
                          <button
                            type="button"
                            onClick={async () => {
                              await postProjectAction({ action: 'DELETE_EXTERNAL_CONNECTOR', id: c.id });
                              await onRefresh();
                            }}
                            className="text-slate-400 hover:text-rose-600 p-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
                      <div>
                        Username / ID: <strong className="font-mono text-slate-900">{c.username}</strong>
                      </div>
                      <div>
                        Submitted by: <strong>{c.employee?.legalName || 'Staff Member'}</strong>
                        {meta.renewalDate ? ` · Renews ${meta.renewalDate}` : ''}
                      </div>
                    </div>

                    {c.loginUrl && (
                      <a
                        href={c.loginUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline"
                      >
                        {c.loginUrl} <ExternalLink className="h-3 w-3" />
                      </a>
                    )}

                    {meta.text && <p className="text-[11px] text-slate-500">{meta.text}</p>}

                    {revealed && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 font-mono text-xs font-bold text-emerald-950 select-all">
                        Decrypted Secret: {revealed}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          3. ENVIRONMENT PROMOTION & PRODUCTION RELEASE PIPELINE
         ===================================================================== */}
      {subTab === 'pipeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ENV_STAGES.map((env) => {
              const envReleases = projReleases.filter(
                (r) => String(r.environment || 'PRODUCTION').toUpperCase() === env
              );
              const envEndpoints = connectors.filter((c) => String(c.environment || '').toUpperCase() === env);
              return (
                <div key={env} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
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
                      <span className="truncate">
                        {ep.toolName}: {ep.loginUrl}
                      </span>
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
                            {[
                              'PLANNED',
                              'DEV_COMPLETE',
                              'QA_VERIFIED',
                              'RELEASE_CANDIDATE',
                              'APPROVED',
                              'DEPLOYED',
                              'VERIFIED',
                            ].map((st) => (
                              <option key={st} value={st}>
                                {st.replace(/_/g, ' ')}
                              </option>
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

          <form
            onSubmit={createRelease}
            className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 text-xs h-fit"
          >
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
                {ENV_STAGES.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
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
            {project.githubRepoUrl && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={relForm.publishToGitHub}
                  onChange={(e) => setRelForm((p) => ({ ...p, publishToGitHub: e.target.checked }))}
                  className="rounded border-slate-300 text-orange-600"
                />
                Also publish Git Tag &amp; Release on GitHub
              </label>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-orange-600 py-2 font-bold text-white hover:bg-orange-700"
            >
              + Schedule Release Build
            </button>
          </form>
        </div>
      )}

      {/* =====================================================================
          4. QA TEST MATRIX & 1-CLICK DEFECT-TO-BUG
         ===================================================================== */}
      {subTab === 'qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="font-black text-slate-900">QA Test Suite &amp; UAT Matrix ({projTests.length})</span>
              <span className="font-bold text-emerald-700">{readiness.qaPassPct}% Passing</span>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {projTests.length === 0 ? (
                <p className="py-10 text-center text-slate-400">
                  No QA test cases defined yet. Add test scenarios on the right.
                </p>
              ) : (
                projTests.map((tc) => (
                  <div
                    key={tc.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50"
                  >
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
                            notify('Created linked Bug ticket in project backlog!');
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

          <form
            onSubmit={createTestCase}
            className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 text-xs h-fit"
          >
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
              {workItems.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.itemKey} · {w.title}
                </option>
              ))}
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

      {/* =====================================================================
          5. ADMIN INSPECTION LEDGER OF STAFF TECHNICAL HANDOVER DOSSIERS & TECH STACK
         ===================================================================== */}
      {subTab === 'handover' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-black text-slate-900">
                {project.projectCode} · Staff Technical &amp; Operational Handover Dossiers ({handovers.length})
              </h4>
              <p className="text-xs text-slate-500">
                Staff submit handover documentation and technologies used from the Staff Portal. Admin inspects and verifies sign-off here.
              </p>
            </div>
          </div>

          {handovers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No staff handover dossiers submitted for <strong>{project.title}</strong> yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {handovers.map((h: any) => (
                <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-black text-slate-900">
                        {h.docTitle || 'Technical Handover Dossier'}
                      </span>
                      <div className="text-[11px] text-slate-500">
                        Submitted by <strong>{h.employee?.legalName || 'Engineer'}</strong> (
                        {h.employee?.jobTitle || 'Staff'})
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
                      {isAdminViewer && h.submissionStatus !== 'VERIFIED' && (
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
      )}
    </div>
  );
}
