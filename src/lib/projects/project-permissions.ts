import { NextResponse } from 'next/server';
import {
  hasActionPermission,
  hasCategoryAccess,
  type CustomAdminPermissionsMap,
} from '@/lib/admin-permissions';

export interface ProjectPermissionRequirement {
  category: string;
  action: string;
  label: string;
}

export interface ProjectActorLike {
  role?: string | null;
  customAdminPermissions?: CustomAdminPermissionsMap | null;
}

/**
 * Authoritative mapping of every POST /api/projects `action` to its exact
 * (category, action) permission in ADMIN_PERMISSION_CATALOG['projects'].
 */
export const PROJECT_POST_ACTION_PERMISSIONS: Record<string, ProjectPermissionRequirement> = {
  // Projects & Sub-Projects
  CREATE_PROJECT: { category: 'projects', action: 'create_edit_project', label: 'Create / Edit Projects' },
  ADVANCE_PROJECT_STATUS: { category: 'projects', action: 'change_project_status', label: 'Change Project Status' },
  UPDATE_PROJECT_CHARTER: { category: 'projects', action: 'manage_charter_raci', label: 'Edit Project Charter & RACI Members' },
  UPSERT_PROJECT_MEMBER_RACI: { category: 'projects', action: 'manage_charter_raci', label: 'Edit Project Charter & RACI Members' },
  REMOVE_PROJECT_MEMBER: { category: 'projects', action: 'manage_charter_raci', label: 'Edit Project Charter & RACI Members' },

  // Portfolios & Goals
  CREATE_PORTFOLIO: { category: 'portfolios', action: 'create_edit_portfolio', label: 'Create / Edit Portfolios' },
  CREATE_GOAL: { category: 'portfolios', action: 'create_edit_okr', label: 'Create / Update Goals & OKRs' },

  // Templates & Blueprints
  SAVE_PROJECT_AS_TEMPLATE: { category: 'templates', action: 'save_project_template', label: 'Save Project as System Template' },
  CLONE_PROJECT_FROM_TEMPLATE: { category: 'templates', action: 'clone_project_template', label: 'Launch / Clone Project from Template' },

  // Issues, Sprints, Milestones & Dependencies
  CREATE_SPRINT: { category: 'issues', action: 'manage_sprints_milestones', label: 'Create / Edit / Complete Sprints & Milestones' },
  UPDATE_SPRINT: { category: 'issues', action: 'manage_sprints_milestones', label: 'Create / Edit / Complete Sprints & Milestones' },
  UPDATE_SPRINT_STATUS: { category: 'issues', action: 'manage_sprints_milestones', label: 'Create / Edit / Complete Sprints & Milestones' },
  COMPLETE_SPRINT_WITH_ROLLOVER: { category: 'issues', action: 'manage_sprints_milestones', label: 'Create / Edit / Complete Sprints & Milestones' },
  CREATE_MILESTONE: { category: 'issues', action: 'manage_sprints_milestones', label: 'Create / Edit / Complete Sprints & Milestones' },
  UPDATE_MILESTONE_STATUS: { category: 'issues', action: 'manage_sprints_milestones', label: 'Create / Edit / Complete Sprints & Milestones' },
  BULK_UPDATE_WORK_ITEMS: { category: 'issues', action: 'bulk_update_issues', label: 'Bulk Update Issues' },
  ADD_DEPENDENCY: { category: 'issues', action: 'manage_dependencies', label: 'Add / Remove Issue Dependencies & Blockers' },
  REMOVE_DEPENDENCY: { category: 'issues', action: 'manage_dependencies', label: 'Add / Remove Issue Dependencies & Blockers' },

  // Settings, Workflows, Views & Automation Rules
  SAVE_PROJECT_WORKFLOW: { category: 'settings', action: 'manage_workflows', label: 'Customize Board Columns & WIP Limits' },
  SAVE_VIEW: { category: 'settings', action: 'manage_saved_views', label: 'Create / Delete Saved Views' },
  DELETE_VIEW: { category: 'settings', action: 'manage_saved_views', label: 'Create / Delete Saved Views' },
  CREATE_AUTOMATION_RULE: { category: 'settings', action: 'manage_automation_loops', label: 'Create / Run / Delete Automation Loops & Rules' },
  TOGGLE_AUTOMATION_RULE: { category: 'settings', action: 'manage_automation_loops', label: 'Create / Run / Delete Automation Loops & Rules' },
  DELETE_AUTOMATION_RULE: { category: 'settings', action: 'manage_automation_loops', label: 'Create / Run / Delete Automation Loops & Rules' },

  // Product Docs, PRDs & Decisions
  CREATE_DOCUMENT: { category: 'product_docs', action: 'manage_product_docs', label: 'Create / Edit / Delete PRDs & Specs' },
  UPDATE_DOCUMENT: { category: 'product_docs', action: 'manage_product_docs', label: 'Create / Edit / Delete PRDs & Specs' },
  DELETE_DOCUMENT: { category: 'product_docs', action: 'manage_product_docs', label: 'Create / Edit / Delete PRDs & Specs' },
  GENERATE_BACKLOG_FROM_PRD: { category: 'product_docs', action: 'generate_backlog_prd', label: 'Auto-Generate Backlog from PRD' },
  CREATE_DECISION: { category: 'product_docs', action: 'log_decisions', label: 'Log Architecture & Product Decisions' },

  // RAID Governance, Change Requests & Status Updates
  CREATE_RISK: { category: 'raid_governance', action: 'manage_risks_loops', label: 'Create / Update Project Risks' },
  UPDATE_RISK_STATUS: { category: 'raid_governance', action: 'manage_risks_loops', label: 'Create / Update Project Risks' },
  CREATE_CHANGE_REQUEST: { category: 'raid_governance', action: 'create_change_request', label: 'Create Change Requests' },
  UPDATE_CHANGE_REQUEST_STATUS: { category: 'raid_governance', action: 'decide_change_request', label: 'Approve / Reject Change Requests' },
  CREATE_STATUS_UPDATE: { category: 'raid_governance', action: 'publish_status_update', label: 'Publish Executive Status Updates' },

  // Workload & Timesheets
  LOG_TIME_ENTRY: { category: 'workload', action: 'log_time_entry', label: 'Log Time Entries' },
  UPDATE_TIME_ENTRY_STATUS: { category: 'workload', action: 'approve_timesheets', label: 'Approve / Reject Staff Timesheets' },

  // Handover Vault
  UPSERT_STAFF_HANDOVER: { category: 'handover_vault', action: 'manage_handover', label: 'Verify / Complete Staff Handover' },

  // Integrations, Live Ops, Releases & QA
  CREATE_RELEASE: { category: 'integrations_qa', action: 'manage_releases_qa', label: 'Manage Releases, QA Test Cases & Raise Bugs' },
  UPDATE_RELEASE_STATUS: { category: 'integrations_qa', action: 'manage_releases_qa', label: 'Manage Releases, QA Test Cases & Raise Bugs' },
  CREATE_TEST_CASE: { category: 'integrations_qa', action: 'manage_releases_qa', label: 'Manage Releases, QA Test Cases & Raise Bugs' },
  UPDATE_TEST_CASE_STATUS: { category: 'integrations_qa', action: 'manage_releases_qa', label: 'Manage Releases, QA Test Cases & Raise Bugs' },
  RAISE_BUG_FROM_TEST_CASE: { category: 'integrations_qa', action: 'manage_releases_qa', label: 'Manage Releases, QA Test Cases & Raise Bugs' },

  SAVE_EXTERNAL_CONNECTOR: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  DELETE_EXTERNAL_CONNECTOR: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  SAVE_PROJECT_INTEGRATION_CONNECTOR: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  SEND_CHANNEL_ALERT: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  SENTRY_INCIDENT_WEBHOOK: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  FIGMA_ONE_CLICK_CONNECT: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  FIGMA_STATUS: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  FIGMA_INSPECT_FILE: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  SLACK_ONE_CLICK_CONNECT: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  SLACK_LIST_CHANNELS: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  SLACK_POST_LIVE_MESSAGE: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  SENTRY_ONE_CLICK_CONNECT: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },
  SENTRY_LIST_PROJECTS: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  SENTRY_SYNC_ISSUES_TO_BUGS: { category: 'integrations_qa', action: 'manage_external_connectors', label: 'Connect Figma, Slack & Sentry' },

  PING_LIVE_ENVIRONMENT: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  TRIGGER_DEPLOY_WEBHOOK: { category: 'integrations_qa', action: 'trigger_ci_deploys', label: 'Trigger CI/CD Workflows, Vercel Redeploys & Webhooks' },
  VERCEL_ONE_CLICK_CONNECT: { category: 'integrations_qa', action: 'trigger_ci_deploys', label: 'Trigger CI/CD Workflows, Vercel Redeploys & Webhooks' },
  VERCEL_LIST_PROJECTS: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  VERCEL_BIND_AND_SYNC: { category: 'integrations_qa', action: 'trigger_ci_deploys', label: 'Trigger CI/CD Workflows, Vercel Redeploys & Webhooks' },
  VERCEL_TRIGGER_REDEPLOY: { category: 'integrations_qa', action: 'trigger_ci_deploys', label: 'Trigger CI/CD Workflows, Vercel Redeploys & Webhooks' },

  GITLAB_ONE_CLICK_CONNECT: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITLAB_LIST_PROJECTS: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  GITLAB_BIND_AND_SYNC: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITLAB_CREATE_BRANCH: { category: 'integrations_qa', action: 'manage_git_prs_branches', label: 'Create Branches, PRs, Merge PRs & Tags' },
  GITLAB_CREATE_MR: { category: 'integrations_qa', action: 'manage_git_prs_branches', label: 'Create Branches, PRs, Merge PRs & Tags' },

  GITHUB_START_DEVICE_FLOW: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITHUB_POLL_DEVICE_FLOW: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITHUB_ONE_CLICK_CONNECT: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITHUB_LIST_ACCOUNT_REPOS: { category: 'integrations_qa', action: 'view_integrations_qa', label: 'View Integrations, Releases & QA Matrix' },
  GITHUB_BIND_REPO_AND_WEBHOOK: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITHUB_SYNC_TELEMETRY: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITHUB_WEBHOOK_EVENT: { category: 'integrations_qa', action: 'connect_git_repos', label: 'Connect & Sync GitHub / GitLab Repositories' },
  GITHUB_CREATE_BRANCH: { category: 'integrations_qa', action: 'manage_git_prs_branches', label: 'Create Branches, PRs, Merge PRs & Tags' },
  GITHUB_CREATE_PR: { category: 'integrations_qa', action: 'manage_git_prs_branches', label: 'Create Branches, PRs, Merge PRs & Tags' },
  GITHUB_MERGE_PR: { category: 'integrations_qa', action: 'manage_git_prs_branches', label: 'Create Branches, PRs, Merge PRs & Tags' },
  GITHUB_CREATE_RELEASE_TAG: { category: 'integrations_qa', action: 'manage_git_prs_branches', label: 'Create Branches, PRs, Merge PRs & Tags' },
  GITHUB_TRIGGER_WORKFLOW: { category: 'integrations_qa', action: 'trigger_ci_deploys', label: 'Trigger CI/CD Workflows, Vercel Redeploys & Webhooks' },
};

export function isFullProjectExecutiveRole(role?: string | null): boolean {
  const normalized = String(role || '').toUpperCase();
  return ['GMD', 'SUPER_ADMIN', 'SYSTEM_ADMIN'].includes(normalized);
}

export function isCustomAdminRole(role?: string | null): boolean {
  return String(role || '').toUpperCase() === 'CUSTOM_ADMIN';
}

export function hasProjectCategory(
  actor: ProjectActorLike | null | undefined,
  category: string
): boolean {
  if (!actor?.role) return false;
  if (isFullProjectExecutiveRole(actor.role)) return true;
  if (!isCustomAdminRole(actor.role)) return false;
  return hasCategoryAccess(actor.role, actor.customAdminPermissions, 'projects', category);
}

export function hasProjectAction(
  actor: ProjectActorLike | null | undefined,
  category: string,
  action: string
): boolean {
  if (!actor?.role) return false;
  if (isFullProjectExecutiveRole(actor.role)) return true;
  if (!isCustomAdminRole(actor.role)) return false;
  return hasActionPermission(actor.role, actor.customAdminPermissions, 'projects', category, action);
}

/**
 * Enforces an action permission ONLY for CUSTOM_ADMIN accounts (leaving GMD / SUPER_ADMIN /
 * SYSTEM_ADMIN with full executive access, and STAFF governed by existing route-level rules).
 * Returns null if allowed, or a 403 NextResponse if denied.
 */
export function enforceCustomAdminProjectAction(
  actor: ProjectActorLike | null | undefined,
  category: string,
  action: string,
  label?: string
): NextResponse | null {
  if (!actor || !isCustomAdminRole(actor.role)) {
    return null;
  }
  if (hasActionPermission(actor.role || '', actor.customAdminPermissions, 'projects', category, action)) {
    return null;
  }
  return NextResponse.json(
    {
      error: `Permission denied: your Custom Admin profile does not include "${label || action}" under Project Management (${category}).`,
      code: 'CUSTOM_ADMIN_PERMISSION_DENIED',
      requiredModule: 'projects',
      requiredCategory: category,
      requiredAction: action,
    },
    { status: 403 }
  );
}

/**
 * Resolves the required permission for any POST /api/projects action, including
 * CREATE_PROJECT vs CREATE_SUBPROJECT distinction when `parentProjectId` is set.
 */
export function resolveProjectPostRequirement(
  actionName: string,
  body?: Record<string, any> | null
): ProjectPermissionRequirement | null {
  if (actionName === 'CREATE_PROJECT' && body?.parentProjectId) {
    return { category: 'projects', action: 'create_subproject', label: 'Create Sub-Projects' };
  }
  return PROJECT_POST_ACTION_PERMISSIONS[actionName] || null;
}

export function enforceCustomAdminProjectPost(
  actor: ProjectActorLike | null | undefined,
  actionName: string,
  body?: Record<string, any> | null
): NextResponse | null {
  if (!actor || !isCustomAdminRole(actor.role)) return null;
  const req = resolveProjectPostRequirement(actionName, body);
  if (!req) {
    // Unknown/unmapped mutating action: deny by default for Custom Admin
    return NextResponse.json(
      {
        error: `Permission denied: action "${actionName || 'UNKNOWN'}" is not permitted for your Custom Admin profile.`,
        code: 'CUSTOM_ADMIN_PERMISSION_DENIED',
      },
      { status: 403 }
    );
  }
  return enforceCustomAdminProjectAction(actor, req.category, req.action, req.label);
}

/**
 * Resolves all required permissions for a PATCH /api/projects payload so every
 * field-level toggle (methodology, status, teamLeadId, githubRepoUrl, general edit)
 * is strictly enforced on the server.
 */
export function resolveProjectPatchRequirements(
  body: Record<string, any>
): ProjectPermissionRequirement[] {
  const reqs: ProjectPermissionRequirement[] = [];
  if (body.methodology !== undefined) {
    reqs.push({ category: 'projects', action: 'switch_methodology', label: 'Switch Project Methodology' });
  }
  if (body.status !== undefined) {
    reqs.push({ category: 'projects', action: 'change_project_status', label: 'Change Project Status' });
  }
  if (body.teamLeadId !== undefined) {
    reqs.push({ category: 'projects', action: 'assign_team_lead', label: 'Assign Project Team Lead' });
  }
  if (body.githubRepoUrl !== undefined || body.githubBranch !== undefined) {
    reqs.push({ category: 'projects', action: 'link_github_repo', label: 'Link GitHub Repository & Branch' });
  }
  const hasGeneralFields = Object.keys(body).some(
    (k) => !['id', 'methodology', 'status', 'teamLeadId', 'githubRepoUrl', 'githubBranch'].includes(k)
  );
  if (hasGeneralFields || reqs.length === 0) {
    reqs.push({ category: 'projects', action: 'create_edit_project', label: 'Create / Edit Projects' });
  }
  return reqs;
}

export function enforceCustomAdminProjectPatch(
  actor: ProjectActorLike | null | undefined,
  body: Record<string, any>
): NextResponse | null {
  if (!actor || !isCustomAdminRole(actor.role)) return null;
  for (const req of resolveProjectPatchRequirements(body)) {
    const blocked = enforceCustomAdminProjectAction(actor, req.category, req.action, req.label);
    if (blocked) return blocked;
  }
  return null;
}

export function canActorDeleteProject(actor: ProjectActorLike | null | undefined): boolean {
  return hasProjectAction(actor, 'projects', 'delete_project');
}

export function canActorDeleteWorkItem(actor: ProjectActorLike | null | undefined): boolean {
  return hasProjectAction(actor, 'issues', 'delete_issue');
}

export function canActorRevealVaultCredentials(actor: ProjectActorLike | null | undefined): boolean {
  return hasProjectAction(actor, 'handover_vault', 'view_reveal_credentials');
}
