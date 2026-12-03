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
import { hasProjectAction, type ProjectActorLike } from '@/lib/projects/project-permissions';

interface ProductionAndIntegrationsHubProps {
  project: any;
  workItems: any[];
  releases: any[];
  testCases: any[];
  staffOptions?: any[];
  actorRole?: string;
  actorPermissions?: ProjectActorLike | null;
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
  actorPermissions,
  onRefresh,
}: ProductionAndIntegrationsHubProps) {
  const isAdminViewer = ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(String(actorRole || 'GMD').toUpperCase());
  const can = (category: string, action: string) =>
    !actorPermissions || hasProjectAction(actorPermissions, category, action);
  const canConnectGit = can('integrations_qa', 'connect_git_repos');
  const canManageGitPrs = can('integrations_qa', 'manage_git_prs_branches');
  const canTriggerCi = can('integrations_qa', 'trigger_ci_deploys');
  const canManageConnectors = can('integrations_qa', 'manage_external_connectors');
  const canManageReleasesQa = can('integrations_qa', 'manage_releases_qa');
  const canRevealSecrets = actorPermissions
    ? ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(String(actorPermissions.role || '').toUpperCase()) ||
      hasProjectAction(actorPermissions, 'handover_vault', 'view_reveal_credentials')
    : isAdminViewer;
  const canPushSubToFinance = can('handover_vault', 'push_subscription_finance');
  const canDeleteConnector = actorPermissions
    ? hasProjectAction(actorPermissions, 'handover_vault', 'delete_vault_attachments') || canManageConnectors
    : isAdminViewer;
  const canVerifyHandover = actorPermissions
    ? hasProjectAction(actorPermissions, 'handover_vault', 'manage_handover')
    : isAdminViewer;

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

  // Multi-System Ecosystem Connectors (GitLab, Vercel, Figma, Slack & Sentry — Real 1-Click API Integrations)
  const findSavedConnector = (cat: string) =>
    connectors.find((c: any) => String(c.category || '').toUpperCase() === cat);

  const savedGitLab = findSavedConnector('GITLAB_BITBUCKET');
  const savedCloud = findSavedConnector('CLOUD_UPTIME');
  const savedFigma = findSavedConnector('FIGMA_DESIGN');
  const savedChannel = findSavedConnector('SLACK_WHATSAPP');
  const savedSentry = findSavedConnector('SENTRY_MONITOR');

  // Universal 1-Click Auth Popup Modal State for Providers 2-5
  const [providerAuthModal, setProviderAuthModal] = useState<
    null | 'GITLAB' | 'VERCEL' | 'FIGMA' | 'SLACK' | 'SENTRY'
  >(null);
  const [providerTokenInput, setProviderTokenInput] = useState('');
  const [providerHostInput, setProviderHostInput] = useState('https://gitlab.com');
  const [providerConnecting, setProviderConnecting] = useState(false);

  // Provider 2: GitLab Live State
  const [glUsername, setGlUsername] = useState<string | null>(savedGitLab?.username || null);
  const [glProjects, setGlProjects] = useState<any[]>([]);
  const [selectedGlProjectId, setSelectedGlProjectId] = useState('');
  const [glTelemetry, setGlTelemetry] = useState<any>(null);
  const [glBranchForm, setGlBranchForm] = useState({ workItemId: '', branchName: '', baseBranch: 'main' });
  const [glMrForm, setGlMrForm] = useState({ title: '', sourceBranch: '', targetBranch: 'main' });

  // Provider 3: Vercel Cloud Live State
  const [vercelUsername, setVercelUsername] = useState<string | null>(savedCloud?.username || null);
  const [vercelProjects, setVercelProjects] = useState<any[]>([]);
  const [selectedVercelProjectId, setSelectedVercelProjectId] = useState('');
  const [vercelTelemetry, setVercelTelemetry] = useState<any>(null);
  const [pingResult, setPingResult] = useState<any>(null);
  const [pinging, setPinging] = useState(false);

  // Provider 4: Figma Cloud Live State
  const [figmaHandle, setFigmaHandle] = useState<string | null>(savedFigma?.username || null);
  const [figmaUrlInput, setFigmaUrlInput] = useState(savedFigma?.loginUrl || '');
  const [figmaFileData, setFigmaFileData] = useState<any>(null);

  // Provider 5: Slack Workspace & Sentry API Live State
  const [slackTeam, setSlackTeam] = useState<string | null>(savedChannel?.toolName || null);
  const [slackChannels, setSlackChannels] = useState<any[]>([]);
  const [selectedSlackChannelId, setSelectedSlackChannelId] = useState('');
  const [slackMessageInput, setSlackMessageInput] = useState(
    `Milestone & deployment status update for ${project.projectCode} (${project.title})`
  );
  const [sentryProjects, setSentryProjects] = useState<any[]>([]);
  const [selectedSentrySlug, setSelectedSentrySlug] = useState('');
  const [sentryIssues, setSentryIssues] = useState<any[]>([]);

  React.useEffect(() => {
    void postProjectAction({ action: 'GITLAB_LIST_PROJECTS', projectId: project.id }).then((res) => {
      if (res?.connected) {
        setGlUsername(res.username);
        setGlProjects(res.projects || []);
      }
    });
    void postProjectAction({ action: 'VERCEL_LIST_PROJECTS', projectId: project.id }).then((res) => {
      if (res?.connected) {
        setVercelUsername(res.username);
        setVercelProjects(res.projects || []);
      }
    });
    void postProjectAction({ action: 'FIGMA_STATUS', projectId: project.id }).then((res) => {
      if (res?.connected) setFigmaHandle(res.handle);
    });
    void postProjectAction({ action: 'SLACK_LIST_CHANNELS', projectId: project.id }).then((res) => {
      if (res?.connected) {
        setSlackTeam(`${res.team} (@${res.user})`);
        setSlackChannels(res.channels || []);
        if (res.channels?.[0]?.id) setSelectedSlackChannelId(res.channels[0].id);
      }
    });
    void postProjectAction({ action: 'SENTRY_LIST_PROJECTS', projectId: project.id }).then((res) => {
      if (res?.connected) {
        setSentryProjects(res.projects || []);
      }
    });
  }, [project.id]);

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
              <Rocket className="h-3 w-3" /> Stage 6 · 2-Way GitHub Execution, Admin Credential Ledger, Release Pipeline &amp; QA
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">
              GitHub Repo Execution Cockpit, Project Credentials View, Release Pipeline &amp; QA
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
            <FolderGit2 className="h-3.5 w-3.5 text-orange-500" /> 2-Way GitHub Repo Execution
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
          1. 2-WAY GITHUB REPO EXECUTION ENGINE
         ===================================================================== */}
      {subTab === 'github' && (
        <div className="space-y-4">
          {true && (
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
                {canConnectGit && (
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
                )}
              </div>
            </div>

            {/* Automated Repository Picker Dropdown + 1-Click Bind & Auto-Webhook */}
            {canConnectGit && (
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
            )}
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
          {(canManageGitPrs || canTriggerCi) && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Execute 1: Create Feature Branch on GitHub */}
            {canManageGitPrs && (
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
            )}

            {/* Execute 2: Open Pull Request on GitHub */}
            {canManageGitPrs && (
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
            )}

            {/* Execute 3: Trigger GitHub Actions CI/CD Workflow */}
            {canTriggerCi && (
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
            )}
          </div>
          )}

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
                        {pr.state === 'OPEN' && canManageGitPrs && (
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
              UNIVERSAL 1-CLICK AUTHORIZATION POPUP MODAL FOR GITLAB, VERCEL, FIGMA, SLACK & SENTRY
             ================================================================= */}
          {providerAuthModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!providerTokenInput.trim()) return;
                  setProviderConnecting(true);
                  setErrMsg(null);
                  try {
                    const actionMap = {
                      GITLAB: 'GITLAB_ONE_CLICK_CONNECT',
                      VERCEL: 'VERCEL_ONE_CLICK_CONNECT',
                      FIGMA: 'FIGMA_ONE_CLICK_CONNECT',
                      SLACK: 'SLACK_ONE_CLICK_CONNECT',
                      SENTRY: 'SENTRY_ONE_CLICK_CONNECT',
                    } as const;
                    const res = await postProjectAction({
                      action: actionMap[providerAuthModal],
                      projectId: project.id,
                      token: providerTokenInput.trim(),
                      gitlabHost: providerHostInput.trim() || 'https://gitlab.com',
                    });
                    if (res.error) {
                      setErrMsg(res.error);
                    } else {
                      if (providerAuthModal === 'GITLAB') {
                        setGlUsername(res.username);
                        setGlProjects(res.projects || []);
                        notify(`Connected to GitLab as @${res.username}! Loaded ${res.projects?.length || 0} repositories.`);
                      } else if (providerAuthModal === 'VERCEL') {
                        setVercelUsername(res.username);
                        setVercelProjects(res.projects || []);
                        notify(`Connected to Vercel Cloud as @${res.username}! Loaded ${res.projects?.length || 0} projects.`);
                      } else if (providerAuthModal === 'FIGMA') {
                        setFigmaHandle(res.handle);
                        notify(`Connected to Figma as @${res.handle} (${res.email})!`);
                      } else if (providerAuthModal === 'SLACK') {
                        setSlackTeam(`${res.team} (@${res.user})`);
                        setSlackChannels(res.channels || []);
                        if (res.channels?.[0]?.id) setSelectedSlackChannelId(res.channels[0].id);
                        notify(`Connected to Slack Workspace "${res.team}"! Loaded ${res.channels?.length || 0} channels.`);
                      } else if (providerAuthModal === 'SENTRY') {
                        setSentryProjects(res.projects || []);
                        notify(`Connected to Sentry! Loaded ${res.projects?.length || 0} monitored projects.`);
                      }
                      setProviderTokenInput('');
                      setProviderAuthModal(null);
                      await onRefresh();
                    }
                  } finally {
                    setProviderConnecting(false);
                  }
                }}
                className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 text-xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-black text-slate-900">
                    1-Click {providerAuthModal} Account Authorization
                  </h3>
                  <button
                    type="button"
                    onClick={() => setProviderAuthModal(null)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-slate-600">
                  <div className="font-bold text-slate-900">
                    We just opened {providerAuthModal}&apos;s official authorization window in a popup:
                  </div>
                  <p>
                    Generate or copy your {providerAuthModal} token from the popup window and paste it below. BEMS ERP will verify your account against the live {providerAuthModal} REST API, encrypt the token in the Admin Vault (`AES-256-GCM`), and automatically load your live {providerAuthModal} resources into the dropdown picker.
                  </p>
                </div>

                {providerAuthModal === 'GITLAB' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      GitLab Instance URL (Cloud or Self-Hosted)
                    </label>
                    <input
                      value={providerHostInput}
                      onChange={(e) => setProviderHostInput(e.target.value)}
                      placeholder="https://gitlab.com"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Paste Authorized {providerAuthModal} API Token
                  </label>
                  <input
                    autoFocus
                    required
                    type="password"
                    value={providerTokenInput}
                    onChange={(e) => setProviderTokenInput(e.target.value)}
                    placeholder={
                      providerAuthModal === 'GITLAB'
                        ? 'glpat-xxxxxxxxxxxxxxxxxxxx'
                        : providerAuthModal === 'VERCEL'
                        ? 'Vercel API Token...'
                        : providerAuthModal === 'FIGMA'
                        ? 'figd_xxxxxxxxxxxxxxxxxxxx'
                        : providerAuthModal === 'SLACK'
                        ? 'xoxb-xxxxxxxxxxxx-xxxxxxxxxxxx'
                        : 'sntrys_xxxxxxxxxxxxxxxxxxxx'
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-mono text-xs text-slate-900"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setProviderAuthModal(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={providerConnecting}
                    className="rounded-xl bg-orange-600 px-4 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    {providerConnecting ? `Verifying with ${providerAuthModal}...` : `Connect ${providerAuthModal} & Load Live Data →`}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* =================================================================
              PROVIDER 2: GITLAB 1-CLICK AUTH, REPO DROPDOWN & 2-WAY EXECUTION
             ================================================================= */}
          {integrationProvider === 'GITLAB_BITBUCKET' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                      1-Click Automated GitLab Integration &amp; 2-Way Execution Engine
                    </span>
                    <h4 className="text-sm font-black text-slate-900">
                      Authenticate GitLab in 1 Click, Pick a Repository from Dropdown &amp; Auto-Install Webhook
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {glUsername && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-extrabold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        GitLab Connected (@{glUsername})
                      </span>
                    )}
                    {canConnectGit && (
                    <button
                      type="button"
                      onClick={() => {
                        window.open(
                          `${providerHostInput.replace(/\/+$/, '')}/-/user_settings/personal_access_tokens?name=BEMS+ERP+1-Click+Integration&scopes=api,read_user,read_repository,write_repository`,
                          'bems_gitlab_auth',
                          'width=780,height=780'
                        );
                        setProviderAuthModal('GITLAB');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-extrabold text-white hover:bg-slate-800"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 text-orange-400" />
                      {glUsername ? 'Reconnect GitLab Account' : '🔗 1-Click Authenticate GitLab'}
                    </button>
                    )}
                  </div>
                </div>

                {canConnectGit && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-8">
                    <select
                      value={selectedGlProjectId}
                      onChange={async (e) => {
                        const pid = e.target.value;
                        if (!pid) return;
                        setSelectedGlProjectId(pid);
                        setBusy(true);
                        try {
                          const res = await postProjectAction({
                            action: 'GITLAB_BIND_AND_SYNC',
                            projectId: project.id,
                            gitlabProjectId: pid,
                            gitlabHost: providerHostInput,
                          });
                          if (res.error) setErrMsg(res.error);
                          else {
                            setGlTelemetry(res);
                            await onRefresh();
                            notify(`Bound GitLab repository ${res.repo?.fullName} & pulled live commits/MRs!`);
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900"
                    >
                      <option value="">
                        {glProjects.length > 0
                          ? `Select from ${glProjects.length} Detected GitLab Repositories...`
                          : 'Authenticate GitLab above to load your repositories...'}
                      </option>
                      {glProjects.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.pathWithNamespace} ({p.defaultBranch})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !selectedGlProjectId}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await postProjectAction({
                          action: 'GITLAB_BIND_AND_SYNC',
                          projectId: project.id,
                          gitlabProjectId: selectedGlProjectId,
                          gitlabHost: providerHostInput,
                        });
                        if (!res.error) setGlTelemetry(res);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="md:col-span-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Pull Live GitLab Commits &amp; Merge Requests
                  </button>
                </div>
                )}
              </div>

              {/* 2-Way GitLab Execution Cards */}
              {canManageGitPrs && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!selectedGlProjectId || !glBranchForm.branchName.trim()) return;
                    setBusy(true);
                    try {
                      const res = await postProjectAction({
                        action: 'GITLAB_CREATE_BRANCH',
                        projectId: project.id,
                        gitlabProjectId: selectedGlProjectId,
                        gitlabHost: providerHostInput,
                        ...glBranchForm,
                      });
                      if (res.error) setErrMsg(res.error);
                      else {
                        notify(`Created branch "${res.branchName}" directly on GitLab!`);
                        await onRefresh();
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-orange-600" />
                    <h5 className="font-black text-slate-900">1. Create Feature Branch on GitLab</h5>
                  </div>
                  <select
                    value={glBranchForm.workItemId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const item = workItems.find((w) => w.id === id);
                      const slug = item
                        ? `feature/${item.itemKey}-${String(item.title || '')
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, '-')
                            .slice(0, 24)}`
                        : '';
                      setGlBranchForm({ ...glBranchForm, workItemId: id, branchName: slug || glBranchForm.branchName });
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
                      value={glBranchForm.branchName}
                      onChange={(e) => setGlBranchForm({ ...glBranchForm, branchName: e.target.value })}
                      placeholder="feature/BEMS-101"
                      className="col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                    />
                    <input
                      value={glBranchForm.baseBranch}
                      onChange={(e) => setGlBranchForm({ ...glBranchForm, baseBranch: e.target.value })}
                      placeholder="main"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full rounded-lg bg-slate-900 py-2 font-bold text-white">
                    Create Branch on GitLab →
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!selectedGlProjectId || !glMrForm.title.trim()) return;
                    setBusy(true);
                    try {
                      const res = await postProjectAction({
                        action: 'GITLAB_CREATE_MR',
                        projectId: project.id,
                        gitlabProjectId: selectedGlProjectId,
                        gitlabHost: providerHostInput,
                        ...glMrForm,
                      });
                      if (res.error) setErrMsg(res.error);
                      else notify(`Opened Merge Request !${res.mr?.iid} on GitLab!`);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5"
                >
                  <div className="flex items-center gap-2">
                    <GitPullRequest className="h-4 w-4 text-indigo-600" />
                    <h5 className="font-black text-slate-900">2. Open Merge Request on GitLab</h5>
                  </div>
                  <input
                    required
                    value={glMrForm.title}
                    onChange={(e) => setGlMrForm({ ...glMrForm, title: e.target.value })}
                    placeholder="MR Title (e.g. feat(BEMS-101): implement revenue gateway)"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      required
                      value={glMrForm.sourceBranch}
                      onChange={(e) => setGlMrForm({ ...glMrForm, sourceBranch: e.target.value })}
                      placeholder="Source branch (feature/...)"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                    />
                    <input
                      required
                      value={glMrForm.targetBranch}
                      onChange={(e) => setGlMrForm({ ...glMrForm, targetBranch: e.target.value })}
                      placeholder="Target branch (main)"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full rounded-lg bg-indigo-600 py-2 font-bold text-white">
                    Open Merge Request on GitLab →
                  </button>
                </form>
              </div>
              )}

              {glTelemetry && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2">
                    <h5 className="font-black text-slate-900">Recent GitLab Commits ({glTelemetry.commits?.length || 0})</h5>
                    <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                      {(glTelemetry.commits || []).map((c: any) => (
                        <div key={c.sha} className="py-2 flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-slate-800">
                            <span className="font-mono text-orange-600 mr-1.5">{c.sha}</span>
                            {c.message}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">{c.author}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2">
                    <h5 className="font-black text-slate-900">GitLab Merge Requests ({glTelemetry.mergeRequests?.length || 0})</h5>
                    <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                      {(glTelemetry.mergeRequests || []).map((mr: any) => (
                        <div key={mr.iid} className="py-2 flex items-center justify-between gap-2">
                          <a href={mr.url} target="_blank" rel="noreferrer" className="font-bold text-slate-900 hover:text-orange-600 truncate">
                            !{mr.iid} · {mr.title}
                          </a>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{mr.state}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              PROVIDER 3: VERCEL CLOUD 1-CLICK AUTH, PROJECT PICKER, DEPLOYMENTS & REDEPLOY
             ================================================================= */}
          {integrationProvider === 'CLOUD_UPTIME' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                      1-Click Automated Vercel Cloud Integration &amp; Production Deployment Engine
                    </span>
                    <h4 className="text-sm font-black text-slate-900">
                      Authenticate Vercel in 1 Click, Pick a Cloud Project from Dropdown &amp; Trigger Live Redeploys
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {vercelUsername && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-extrabold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Vercel Connected (@{vercelUsername})
                      </span>
                    )}
                    {pingResult && (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-extrabold ${
                          pingResult.online
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-rose-200 bg-rose-50 text-rose-800'
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5" />
                        {pingResult.online ? `ONLINE (${pingResult.statusCode})` : 'OFFLINE'} · {pingResult.latencyMs}ms
                      </span>
                    )}
                    {canTriggerCi && (
                    <button
                      type="button"
                      onClick={() => {
                        window.open('https://vercel.com/account/tokens', 'bems_vercel_auth', 'width=780,height=780');
                        setProviderAuthModal('VERCEL');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-extrabold text-white hover:bg-slate-800"
                    >
                      <Globe className="h-3.5 w-3.5 text-orange-400" />
                      {vercelUsername ? 'Reconnect Vercel Account' : '🔗 1-Click Authenticate Vercel'}
                    </button>
                    )}
                  </div>
                </div>

                {canTriggerCi && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-6">
                    <select
                      value={selectedVercelProjectId}
                      onChange={async (e) => {
                        const pid = e.target.value;
                        if (!pid) return;
                        setSelectedVercelProjectId(pid);
                        setBusy(true);
                        try {
                          const res = await postProjectAction({
                            action: 'VERCEL_BIND_AND_SYNC',
                            projectId: project.id,
                            vercelProjectId: pid,
                          });
                          if (res.error) setErrMsg(res.error);
                          else {
                            setVercelTelemetry(res);
                            await onRefresh();
                            notify(`Synced Vercel project "${res.project?.name}" & loaded live deployments!`);
                            if (res.project?.productionUrl) {
                              const ping = await postProjectAction({
                                action: 'PING_LIVE_ENVIRONMENT',
                                targetUrl: res.project.productionUrl,
                              });
                              if (!ping.error) setPingResult(ping);
                            }
                          }
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900"
                    >
                      <option value="">
                        {vercelProjects.length > 0
                          ? `Select from ${vercelProjects.length} Detected Vercel Cloud Projects...`
                          : 'Authenticate Vercel above to load your cloud projects...'}
                      </option>
                      {vercelProjects.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.productionUrl})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={pinging || !vercelTelemetry?.project?.productionUrl}
                    onClick={async () => {
                      if (!vercelTelemetry?.project?.productionUrl) return;
                      setPinging(true);
                      try {
                        const res = await postProjectAction({
                          action: 'PING_LIVE_ENVIRONMENT',
                          targetUrl: vercelTelemetry.project.productionUrl,
                        });
                        setPingResult(res);
                        notify(`Live Edge Ping: HTTP ${res.statusCode} in ${res.latencyMs}ms`);
                      } finally {
                        setPinging(false);
                      }
                    }}
                    className="md:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold text-slate-800 hover:border-orange-300"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${pinging ? 'animate-spin' : ''}`} /> Ping Live Production Edge
                  </button>
                  <button
                    type="button"
                    disabled={busy || !vercelTelemetry?.project?.name}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await postProjectAction({
                          action: 'VERCEL_TRIGGER_REDEPLOY',
                          projectId: project.id,
                          vercelProjectName: vercelTelemetry?.project?.name,
                          deploymentId: vercelTelemetry?.deployments?.[0]?.uid,
                        });
                        if (res.error) setErrMsg(res.error);
                        else notify(res.note || 'Triggered Vercel production deployment!');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="md:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    <Rocket className="h-3.5 w-3.5" /> 1-Click Redeploy Production →
                  </button>
                </div>
                )}
              </div>

              {vercelTelemetry?.deployments && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h5 className="font-black text-slate-900">
                      Live Vercel Deployments for {vercelTelemetry.project?.name} ({vercelTelemetry.deployments.length})
                    </h5>
                    <a
                      href={vercelTelemetry.project?.productionUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-orange-600 hover:underline"
                    >
                      {vercelTelemetry.project?.productionUrl} <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {vercelTelemetry.deployments.map((d: any) => (
                      <div key={d.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${
                                d.state === 'READY'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : d.state === 'ERROR'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {d.state} · {String(d.target || 'preview').toUpperCase()}
                            </span>
                            <span className="font-bold text-slate-900">{d.commitMessage}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                            {d.commitSha} · {d.url}
                          </div>
                        </div>
                        <a
                          href={d.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-orange-300"
                        >
                          Inspect Build ↗
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              PROVIDER 4: FIGMA 1-CLICK AUTH, LIVE API FILE/PAGE INSPECTOR & CANVAS EMBED
             ================================================================= */}
          {integrationProvider === 'FIGMA_DESIGN' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                      1-Click Automated Figma REST API Integration &amp; Live Frame Inspector
                    </span>
                    <h4 className="text-sm font-black text-slate-900">
                      Authenticate Figma Account in 1 Click &amp; Sync Live Pages, Frames, Version &amp; Canvas via Figma API
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {figmaHandle && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-extrabold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        Figma Connected (@{figmaHandle})
                      </span>
                    )}
                    {canManageConnectors && (
                    <button
                      type="button"
                      onClick={() => {
                        window.open('https://www.figma.com/settings', 'bems_figma_auth', 'width=780,height=780');
                        setProviderAuthModal('FIGMA');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-extrabold text-white hover:bg-slate-800"
                    >
                      {figmaHandle ? 'Reconnect Figma Account' : '🔗 1-Click Authenticate Figma'}
                    </button>
                    )}
                  </div>
                </div>

                {canManageConnectors && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <input
                    value={figmaUrlInput}
                    onChange={(e) => setFigmaUrlInput(e.target.value)}
                    placeholder="Paste Figma File URL or File Key (https://www.figma.com/design/...)"
                    className="md:col-span-9 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                  <button
                    type="button"
                    disabled={busy || !figmaUrlInput.trim()}
                    onClick={async () => {
                      setBusy(true);
                      setErrMsg(null);
                      try {
                        const res = await postProjectAction({
                          action: 'FIGMA_INSPECT_FILE',
                          projectId: project.id,
                          figmaUrl: figmaUrlInput.trim(),
                        });
                        if (res.error) setErrMsg(res.error);
                        else {
                          setFigmaFileData(res.file);
                          await onRefresh();
                          notify(
                            `Synced Figma file "${res.file.name}" (${res.file.pages?.length || 0} pages · v${res.file.version})!`
                          );
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="md:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 font-bold text-white hover:bg-orange-700"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Pull Live Figma API Specs
                  </button>
                </div>
                )}
              </div>

              {figmaFileData && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="font-black text-slate-900">{figmaFileData.name}</h5>
                      <div className="text-[11px] text-slate-500">
                        Last modified: {fmtDate(figmaFileData.lastModified)} · Version: {figmaFileData.version}
                      </div>
                    </div>
                    <a
                      href={figmaFileData.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-orange-600 hover:underline"
                    >
                      Open in Figma <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {(figmaFileData.pages || []).map((pg: any) => (
                      <div key={pg.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-slate-900">{pg.name}</span>
                          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                            {pg.framesCount} frames
                          </span>
                        </div>
                        {pg.frameNames?.length > 0 && (
                          <div className="text-[10px] text-slate-500 truncate">
                            {pg.frameNames.join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {figmaUrlInput && figmaUrlInput.includes('figma.com') && (
                <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 h-[420px]">
                  <iframe
                    title="Figma Live Embed"
                    className="w-full h-full border-0"
                    allowFullScreen
                    src={`https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(figmaUrlInput)}`}
                  />
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              PROVIDER 5: SLACK WORKSPACE API & SENTRY CRASH API (1-CLICK AUTH & LIVE EXECUTION)
             ================================================================= */}
          {integrationProvider === 'SLACK_SENTRY' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              {/* Left: Real 1-Click Slack Workspace OAuth & Channel Picker */}
              <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                      1-Click Slack Workspace REST API Integration
                    </span>
                    <h4 className="text-sm font-black text-slate-900">
                      Authenticate Slack Workspace, Pick a Real Channel &amp; Post Live Updates
                    </h4>
                  </div>
                  {canManageConnectors && (
                  <button
                    type="button"
                    onClick={() => {
                      window.open('https://api.slack.com/apps', 'bems_slack_auth', 'width=780,height=780');
                      setProviderAuthModal('SLACK');
                    }}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 font-extrabold text-white hover:bg-slate-800"
                  >
                    {slackTeam ? 'Reconnect Slack' : '🔗 1-Click Authenticate Slack'}
                  </button>
                  )}
                </div>

                {slackTeam && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Connected to Slack Workspace: {slackTeam}
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Select Detected Slack Channel ({slackChannels.length})
                  </label>
                  <select
                    value={selectedSlackChannelId}
                    onChange={(e) => setSelectedSlackChannelId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900"
                  >
                    <option value="">
                      {slackChannels.length > 0
                        ? `Select from ${slackChannels.length} Slack Channels...`
                        : 'Authenticate Slack above to load your workspace channels...'}
                    </option>
                    {slackChannels.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.numMembers} members)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Live Slack Channel Message
                  </label>
                  <textarea
                    rows={2}
                    value={slackMessageInput}
                    onChange={(e) => setSlackMessageInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-medium"
                  />
                </div>

                {canManageConnectors && (
                <button
                  type="button"
                  disabled={busy || !selectedSlackChannelId || !slackMessageInput.trim()}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await postProjectAction({
                        action: 'SLACK_POST_LIVE_MESSAGE',
                        projectId: project.id,
                        channelId: selectedSlackChannelId,
                        message: slackMessageInput.trim(),
                      });
                      if (res.error) setErrMsg(res.error);
                      else notify(res.note || 'Posted live message to Slack channel!');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full rounded-xl bg-orange-600 py-2.5 font-bold text-white hover:bg-orange-700"
                >
                  📢 Post Live Update to Selected Slack Channel →
                </button>
                )}
              </div>

              {/* Right: Real 1-Click Sentry API Integration & Crash-to-Bug Sync */}
              <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">
                      1-Click Sentry Production Error REST API Integration
                    </span>
                    <h4 className="text-sm font-black text-slate-900">
                      Authenticate Sentry, Pick a Monitored Project &amp; Sync Unresolved Crashes into Board Bugs
                    </h4>
                  </div>
                  {canManageConnectors && (
                  <button
                    type="button"
                    onClick={() => {
                      window.open(
                        'https://sentry.io/settings/account/api/auth-tokens/',
                        'bems_sentry_auth',
                        'width=780,height=780'
                      );
                      setProviderAuthModal('SENTRY');
                    }}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 font-extrabold text-white hover:bg-slate-800"
                  >
                    {sentryProjects.length > 0 || savedSentry ? 'Reconnect Sentry' : '🔗 1-Click Authenticate Sentry'}
                  </button>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Select Detected Sentry Project ({sentryProjects.length})
                  </label>
                  <select
                    value={selectedSentrySlug}
                    onChange={(e) => setSelectedSentrySlug(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900"
                  >
                    <option value="">
                      {sentryProjects.length > 0
                        ? `Select from ${sentryProjects.length} Sentry Projects...`
                        : 'Authenticate Sentry above to load your monitored projects...'}
                    </option>
                    {sentryProjects.map((p: any) => (
                      <option key={p.id} value={`${p.orgSlug}::${p.slug}`}>
                        {p.orgSlug} / {p.name} ({p.platform})
                      </option>
                    ))}
                  </select>
                </div>

                {canManageConnectors && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || !selectedSentrySlug}
                    onClick={async () => {
                      const [orgSlug, projectSlug] = selectedSentrySlug.split('::');
                      setBusy(true);
                      try {
                        const res = await postProjectAction({
                          action: 'SENTRY_SYNC_ISSUES_TO_BUGS',
                          projectId: project.id,
                          orgSlug,
                          projectSlug,
                          importAsBugs: false,
                        });
                        if (res.error) setErrMsg(res.error);
                        else {
                          setSentryIssues(res.issues || []);
                          notify(`Pulled ${res.issues?.length || 0} unresolved production issues from Sentry!`);
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl border border-slate-200 bg-white py-2 font-bold text-slate-800 hover:border-orange-300"
                  >
                    Pull Live Sentry Issues
                  </button>
                  <button
                    type="button"
                    disabled={busy || !selectedSentrySlug}
                    onClick={async () => {
                      const [orgSlug, projectSlug] = selectedSentrySlug.split('::');
                      setBusy(true);
                      try {
                        const res = await postProjectAction({
                          action: 'SENTRY_SYNC_ISSUES_TO_BUGS',
                          projectId: project.id,
                          orgSlug,
                          projectSlug,
                          importAsBugs: true,
                        });
                        if (res.error) setErrMsg(res.error);
                        else {
                          setSentryIssues(res.issues || []);
                          await onRefresh();
                          notify(
                            `Imported ${res.createdBugs?.length || 0} Sentry crashes as CRITICAL Bugs on the board!`
                          );
                        }
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl bg-rose-600 py-2 font-bold text-white hover:bg-rose-700"
                  >
                    ⚡ Auto-Import Crashes as Board Bugs
                  </button>
                </div>
                )}

                {sentryIssues.length > 0 && (
                  <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto pt-1">
                    {sentryIssues.map((iss: any) => (
                      <div key={iss.id} className="py-2 flex items-center justify-between gap-2">
                        <a
                          href={iss.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-slate-900 hover:text-rose-600 truncate"
                        >
                          <span className="font-mono text-rose-600 mr-1.5">{iss.shortId}</span>
                          {iss.title}
                        </a>
                        <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 shrink-0">
                          {iss.count} events
                        </span>
                      </div>
                    ))}
                  </div>
                )}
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
                        {canRevealSecrets && (
                          <button
                            type="button"
                            onClick={() => void handleToggleRevealSecret(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-800 hover:border-orange-300"
                          >
                            {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                            {revealed ? 'Hide Secret' : 'Decrypt Secret'}
                          </button>
                        )}
                        {!meta.financeReqNumber && canPushSubToFinance && (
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
                        {canDeleteConnector && (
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
          <div className={`${canManageReleasesQa ? 'lg:col-span-8' : 'lg:col-span-12'} grid grid-cols-1 sm:grid-cols-2 gap-3`}>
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
                          {canManageReleasesQa ? (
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
                          ) : (
                            <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              {String(rel.status || '').replace(/_/g, ' ')}
                            </span>
                          )}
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

          {canManageReleasesQa && (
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
            {project.githubRepoUrl && canManageGitPrs && (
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
          )}
        </div>
      )}

      {/* =====================================================================
          4. QA TEST MATRIX & 1-CLICK DEFECT-TO-BUG
         ===================================================================== */}
      {subTab === 'qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className={`${canManageReleasesQa ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden`}>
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
                      {canManageReleasesQa ? (
                        <>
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
                        </>
                      ) : (
                        <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-extrabold text-slate-700">
                          {tc.lastRunStatus || 'NOT_RUN'}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {canManageReleasesQa && (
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
          )}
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
                      {canVerifyHandover && h.submissionStatus !== 'VERIFIED' && (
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
