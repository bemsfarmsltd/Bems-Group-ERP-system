import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ADMIN_PERMISSION_CATALOG,
  getAllowedSubsidiariesForModule,
  hasActionPermission,
  hasCategoryAccess,
  isReadOnlyActionKey,
  isReadOnlyCustomAdmin,
  type CustomAdminPermissionsMap,
} from '@/lib/admin-permissions';
import {
  PROJECT_POST_ACTION_PERMISSIONS,
  canActorDeleteProject,
  canActorDeleteWorkItem,
  canActorRevealVaultCredentials,
  enforceCustomAdminProjectAction,
  enforceCustomAdminProjectPatch,
  enforceCustomAdminProjectPost,
  hasProjectAction,
  hasProjectCategory,
  resolveProjectPatchRequirements,
  resolveProjectPostRequirement,
} from '@/lib/projects/project-permissions';

const SIDEBAR_NAV_IDS = [
  'overview',
  'templates',
  'portfolios',
  'projects',
  'teams',
  'staff_timelines',
  'handover_vault',
  'inbox',
  'project_chat',
  'workload',
  'approvals',
  'reports',
  'settings',
] as const;

const HUB_CATEGORY_IDS = ['issues', 'product_docs', 'integrations_qa', 'raid_governance'] as const;

describe('Project Management Full RBAC Catalog & Enforcement', () => {
  const projectsModule = ADMIN_PERMISSION_CATALOG.find((m) => m.key === 'projects');

  it('exposes all 17 categories covering every sidebar section and Project Hub module', () => {
    expect(projectsModule).toBeDefined();
    const catKeys = new Set(projectsModule!.categories.map((c) => c.key));
    expect(projectsModule!.categories.length).toBe(17);
    for (const id of SIDEBAR_NAV_IDS) {
      expect(catKeys.has(id), `Missing sidebar category: ${id}`).toBe(true);
    }
    for (const id of HUB_CATEGORY_IDS) {
      expect(catKeys.has(id), `Missing Project Hub category: ${id}`).toBe(true);
    }
  });

  it('maps 100% of POST /api/projects actions to valid (category, action) pairs in ADMIN_PERMISSION_CATALOG', () => {
    const byCat = new Map<string, Set<string>>();
    for (const c of projectsModule!.categories) {
      byCat.set(c.key, new Set(c.actions.map((a) => a.key)));
    }
    for (const [postAction, req] of Object.entries(PROJECT_POST_ACTION_PERMISSIONS)) {
      const catActions = byCat.get(req.category);
      expect(catActions, `Unknown category "${req.category}" for ${postAction}`).toBeDefined();
      expect(catActions!.has(req.action), `Unknown action "${req.action}" in "${req.category}" for ${postAction}`).toBe(true);
    }
  });

  it('never classifies vault secret reveal or mutating actions as read-only', () => {
    expect(isReadOnlyActionKey('view_projects')).toBe(true);
    expect(isReadOnlyActionKey('view_templates')).toBe(true);
    expect(isReadOnlyActionKey('view_inbox')).toBe(true);
    expect(isReadOnlyActionKey('view_reveal_credentials')).toBe(false);
    expect(isReadOnlyActionKey('delete_project')).toBe(false);
    expect(isReadOnlyActionKey('trigger_ci_deploys')).toBe(false);
    expect(isReadOnlyActionKey('flag_payroll_penalty')).toBe(false);
  });

  it('distinguishes CREATE_PROJECT vs CREATE_SUBPROJECT and field-level PATCH permissions', () => {
    expect(resolveProjectPostRequirement('CREATE_PROJECT', { title: 'Main' })?.action).toBe('create_edit_project');
    expect(resolveProjectPostRequirement('CREATE_PROJECT', { title: 'Sub', parentProjectId: 'p1' })?.action).toBe('create_subproject');

    const patchReqs = resolveProjectPatchRequirements({
      id: 'p1',
      methodology: 'AGILE',
      status: 'ACTIVE',
      teamLeadId: 'emp-1',
      githubRepoUrl: 'https://github.com/org/repo',
    });
    expect(patchReqs.map((r) => r.action)).toEqual([
      'switch_methodology',
      'change_project_status',
      'assign_team_lead',
      'link_github_repo',
    ]);
  });

  it('strictly enforces granular Custom Admin grants on POST, PATCH, Delete, and Vault Reveal while leaving GMD unrestricted', () => {
    const pmPerms: CustomAdminPermissionsMap = {
      projects: {
        enabled: true,
        subsidiaryScope: 'ALL',
        subsidiaryIds: [],
        categories: {
          projects: { enabled: true, actions: ['view_projects', 'create_subproject', 'switch_methodology'] },
          issues: { enabled: true, actions: ['view_board', 'create_edit_issue', 'move_stage'] },
          handover_vault: { enabled: true, actions: ['view_docs_media', 'manage_handover'] },
        },
      },
    };
    const customAdmin = { role: 'CUSTOM_ADMIN', customAdminPermissions: pmPerms };
    const gmd = { role: 'GMD', customAdminPermissions: null };

    // Allowed for this Custom Admin
    expect(enforceCustomAdminProjectPost(customAdmin, 'CREATE_PROJECT', { parentProjectId: 'p-1' })).toBeNull();
    expect(enforceCustomAdminProjectPatch(customAdmin, { id: 'p-1', methodology: 'KANBAN' })).toBeNull();
    expect(enforceCustomAdminProjectAction(customAdmin, 'handover_vault', 'manage_handover')).toBeNull();

    // Denied (403) for this Custom Admin
    expect(enforceCustomAdminProjectPost(customAdmin, 'CREATE_PROJECT', { title: 'Root' })?.status).toBe(403);
    expect(enforceCustomAdminProjectPost(customAdmin, 'VERCEL_TRIGGER_REDEPLOY', {})?.status).toBe(403);
    expect(enforceCustomAdminProjectPost(customAdmin, 'SAVE_PROJECT_AS_TEMPLATE', {})?.status).toBe(403);
    expect(enforceCustomAdminProjectPatch(customAdmin, { id: 'p-1', status: 'COMPLETED' })?.status).toBe(403);
    expect(enforceCustomAdminProjectAction(customAdmin, 'handover_vault', 'view_reveal_credentials')?.status).toBe(403);
    expect(canActorDeleteProject(customAdmin)).toBe(false);
    expect(canActorDeleteWorkItem(customAdmin)).toBe(false);
    expect(canActorRevealVaultCredentials(customAdmin)).toBe(false);

    // GMD remains completely unrestricted
    expect(enforceCustomAdminProjectPost(gmd, 'VERCEL_TRIGGER_REDEPLOY', {})).toBeNull();
    expect(canActorDeleteProject(gmd)).toBe(true);
    expect(canActorDeleteWorkItem(gmd)).toBe(true);
    expect(canActorRevealVaultCredentials(gmd)).toBe(true);
  });

  it('allows Custom Admins explicitly granted delete_project, delete_issue, and view_reveal_credentials', () => {
    const powerPm = {
      role: 'CUSTOM_ADMIN',
      customAdminPermissions: {
        projects: {
          enabled: true,
          subsidiaryScope: 'ALL',
          subsidiaryIds: [],
          categories: {
            projects: { enabled: true, actions: ['view_projects', 'delete_project'] },
            issues: { enabled: true, actions: ['view_board', 'delete_issue'] },
            handover_vault: { enabled: true, actions: ['view_docs_media', 'view_reveal_credentials'] },
          },
        },
      } satisfies CustomAdminPermissionsMap,
    };

    expect(canActorDeleteProject(powerPm)).toBe(true);
    expect(canActorDeleteWorkItem(powerPm)).toBe(true);
    expect(canActorRevealVaultCredentials(powerPm)).toBe(true);
    expect(isReadOnlyCustomAdmin(powerPm.role, powerPm.customAdminPermissions)).toBe(false);
  });

  it('maintains backwards compatibility for legacy Custom Admin profiles saved with my_work / approvals / reports keys', () => {
    const legacyPerms: CustomAdminPermissionsMap = {
      projects: {
        enabled: true,
        subsidiaryScope: 'ALL',
        subsidiaryIds: [],
        categories: {
          my_work: { enabled: true, actions: ['view_issues', 'manage_views_templates'] },
          approvals: { enabled: true, actions: ['rebalance_workload', 'manage_releases_qa', 'manage_risks_loops'] },
          reports: { enabled: true, actions: ['view_reports_finance', 'manage_project_settings'] },
        },
      },
    };

    expect(hasCategoryAccess('CUSTOM_ADMIN', legacyPerms, 'projects', 'templates')).toBe(true);
    expect(hasActionPermission('CUSTOM_ADMIN', legacyPerms, 'projects', 'templates', 'manage_views_templates')).toBe(true);
    expect(hasActionPermission('CUSTOM_ADMIN', legacyPerms, 'projects', 'workload', 'rebalance_workload')).toBe(true);
    expect(hasActionPermission('CUSTOM_ADMIN', legacyPerms, 'projects', 'integrations_qa', 'manage_releases_qa')).toBe(true);
    expect(hasActionPermission('CUSTOM_ADMIN', legacyPerms, 'projects', 'raid_governance', 'manage_risks_loops')).toBe(true);
    expect(hasActionPermission('CUSTOM_ADMIN', legacyPerms, 'projects', 'settings', 'manage_project_settings')).toBe(true);
  });

  it('strictly restricts subsidiary scope for SELECTED and ONBOARDED Custom Admins while leaving GMD at ALL', () => {
    const selectedPerms: CustomAdminPermissionsMap = {
      projects: {
        enabled: true,
        subsidiaryScope: 'SELECTED',
        subsidiaryIds: ['sub-farms', 'sub-soft'],
        categories: {
          projects: { enabled: true, actions: ['view_projects', 'create_edit_project'] },
        },
      },
    };
    const onboardedPerms: CustomAdminPermissionsMap = {
      projects: {
        enabled: true,
        subsidiaryScope: 'ONBOARDED',
        subsidiaryIds: [],
        categories: {
          projects: { enabled: true, actions: ['view_projects'] },
        },
      },
    };

    expect(getAllowedSubsidiariesForModule('CUSTOM_ADMIN', selectedPerms, 'projects', 'sub-other')).toEqual([
      'sub-farms',
      'sub-soft',
    ]);
    expect(getAllowedSubsidiariesForModule('CUSTOM_ADMIN', onboardedPerms, 'projects', 'sub-ops')).toEqual([
      'sub-ops',
    ]);
    expect(getAllowedSubsidiariesForModule('GMD', null, 'projects', 'sub-ops')).toBe('ALL');

    // View-only Custom Admin cannot run seed/create_edit_project
    const viewOnlyAdmin = { role: 'CUSTOM_ADMIN', customAdminPermissions: onboardedPerms };
    expect(enforceCustomAdminProjectAction(viewOnlyAdmin, 'projects', 'create_edit_project')?.status).toBe(403);
    expect(hasProjectCategory(viewOnlyAdmin, 'projects')).toBe(true);
    expect(hasProjectAction(viewOnlyAdmin, 'projects', 'create_edit_project')).toBe(false);
    expect(hasProjectAction(viewOnlyAdmin, 'projects', 'view_projects')).toBe(true);
  });

  it('ensures every UI permission check across src/components/projects/**/*.tsx uses a real catalog (category, action) pair', () => {
    const byCat = new Map<string, Set<string>>();
    for (const c of projectsModule!.categories) {
      byCat.set(c.key, new Set(c.actions.map((a) => a.key)));
    }

    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) out.push(full);
      }
      return out;
    };

    const files = walk(path.resolve(process.cwd(), 'src/components/projects'));
    const checkedPairs: string[] = [];
    const patterns = [
      /hasProjectAction\([^,]+,\s*'([a-z0-9_]+)'\s*,\s*'([a-z0-9_]+)'\)/g,
      /\bcan\(\s*'([a-z0-9_]+)'\s*,\s*'([a-z0-9_]+)'\)/g,
      /\bcanAct\(\s*'([a-z0-9_]+)'\s*,\s*'([a-z0-9_]+)'\)/g,
    ];

    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      for (const rx of patterns) {
        for (const match of src.matchAll(rx)) {
          const [, cat, act] = match;
          const catActions = byCat.get(cat);
          expect(catActions, `Invalid category "${cat}" in ${path.basename(file)}`).toBeDefined();
          expect(catActions!.has(act), `Invalid action "${act}" in category "${cat}" in ${path.basename(file)}`).toBe(true);
          checkedPairs.push(`${cat}.${act}`);
        }
      }
    }

    expect(checkedPairs.length).toBeGreaterThan(40);
  });
});
