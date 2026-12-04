import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockState = vi.hoisted(() => ({
  actor: null as any,
  hrScope: { authorized: false, isGlobal: false, subsidiaryIds: [] as string[] },
  canApproveFunds: true,
  verifyMonnifyDestination: vi.fn(),
  getVerifiedOfflineStaffBank: vi.fn(),
  orgFindFirst: vi.fn(),
  orgFindUnique: vi.fn(),
  orgFindMany: vi.fn(),
  orgCreate: vi.fn(),
  payrollPeriodFindFirst: vi.fn(),
  employeeFindMany: vi.fn(),
  employeeCreate: vi.fn(),
  employeeAssignmentCreate: vi.fn(),
  employmentAgreementCreate: vi.fn(),
  compensationAgreementCreate: vi.fn(),
  costAllocationCreate: vi.fn(),
  payrollBatchCreate: vi.fn(),
  payrollItemCreate: vi.fn(),
  payrollItemAllocationCreate: vi.fn(),
  auditEventCreate: vi.fn(),
  executeRaw: vi.fn(),
}));

vi.mock('@/lib/server-cache', () => ({
  getDistributedCache: vi.fn(async () => null),
  setDistributedCache: vi.fn(async () => undefined),
  invalidateDistributedCache: vi.fn(async () => undefined),
}));

vi.mock('@/lib/auth', () => ({
  getAuthenticatedEmployee: vi.fn(async () => mockState.actor),
  getHrAuthorizationScope: vi.fn(async () => mockState.hrScope),
  hasAnyRole: vi.fn((actor: any, roles: string[]) => Boolean(actor && roles.includes(actor.role))),
  hasEmployeePermission: vi.fn((actor: any, perm: string) =>
    Boolean(actor?.permissions && Array.isArray(actor.permissions) && actor.permissions.includes(perm))
  ),
}));

vi.mock('@/lib/gmd-access', () => ({
  canActorApproveFunds: vi.fn(async () => mockState.canApproveFunds),
}));

vi.mock('@/lib/wallet/provider', () => ({
  verifyMonnifyDestination: mockState.verifyMonnifyDestination,
}));

vi.mock('@/lib/wallet/offline-staff-bank', () => ({
  getVerifiedOfflineStaffBank: mockState.getVerifiedOfflineStaffBank,
}));

vi.mock('@/lib/prisma', () => {
  const tx = {
    organization: {
      findFirst: mockState.orgFindFirst,
      findUnique: mockState.orgFindUnique,
      findMany: mockState.orgFindMany,
      create: mockState.orgCreate,
    },
    payrollPeriod: {
      findFirst: mockState.payrollPeriodFindFirst,
    },
    employee: {
      findMany: mockState.employeeFindMany,
      create: mockState.employeeCreate,
    },
    employeeAssignment: {
      create: mockState.employeeAssignmentCreate,
    },
    employmentAgreement: {
      create: mockState.employmentAgreementCreate,
    },
    compensationAgreement: {
      create: mockState.compensationAgreementCreate,
    },
    costAllocation: {
      create: mockState.costAllocationCreate,
    },
    payrollBatch: {
      create: mockState.payrollBatchCreate,
    },
    payrollItem: {
      create: mockState.payrollItemCreate,
    },
    payrollItemAllocation: {
      create: mockState.payrollItemAllocationCreate,
    },
    auditEvent: {
      create: mockState.auditEventCreate,
    },
    $executeRaw: mockState.executeRaw,
  };
  return {
    prisma: {
      ...tx,
      $transaction: vi.fn(async (fn: any) => fn(tx)),
    },
  };
});

import { GET as getOrganizations } from '../backend/api/organizations/route';
import { POST as postOfflineStaff } from '../backend/api/staff/offline/route';
import { POST as postPayroll } from '../backend/api/payroll/route';
import { applyCanonicalCompensationChange } from '@/lib/services/compensation';

describe('Offline staff dropdowns, Monnify bank verification, and Supplemental Payroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.actor = {
      id: 'super-admin-1',
      legalName: 'Henry N.',
      role: 'SUPER_ADMIN',
      permissions: [],
    };
    mockState.hrScope = { authorized: true, isGlobal: true, subsidiaryIds: [] };
    mockState.canApproveFunds = true;
  });

  describe('GET /api/organizations', () => {
    it('returns both legalName and name and permits HR Custom Admins', async () => {
      mockState.actor = {
        id: 'hr-custom-1',
        legalName: 'HR Officer',
        role: 'CUSTOM_ADMIN',
        permissions: ['hr'],
      };
      mockState.orgFindFirst.mockResolvedValue({ id: 'org-group', code: 'BEMS-GROUP', legalName: 'BEMS Group' });
      mockState.orgFindMany.mockResolvedValue([
        {
          id: 'org-group',
          code: 'BEMS-GROUP',
          legalName: 'BEMS Group',
          type: 'GROUP',
          status: 'ACTIVE',
          brandColor: '#ea580c',
          logoUrl: null,
          departments: [{ id: 'd1', name: 'People Ops', code: 'HR' }],
          employeeAssignments: [{ id: 'a1' }],
          budgets: [],
          settings: [],
        },
        {
          id: 'org-bbh',
          code: 'BBH',
          legalName: 'BemsSoft Hub Ltd',
          type: 'SUBSIDIARY',
          status: 'ACTIVE',
          brandColor: '#0d8a70',
          logoUrl: null,
          departments: [],
          employeeAssignments: [],
          budgets: [],
          settings: [],
        },
      ]);

      const res = await getOrganizations(new Request('http://localhost/api/organizations'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.organizations).toHaveLength(2);
      expect(body.organizations[0]).toMatchObject({
        id: 'org-group',
        name: 'BEMS Group',
        legalName: 'BEMS Group',
      });
      expect(body.organizations[1]).toMatchObject({
        id: 'org-bbh',
        name: 'BemsSoft Hub Ltd',
        legalName: 'BemsSoft Hub Ltd',
      });
    });
  });

  describe('POST /api/staff/offline', () => {
    it('rejects enrollment when bankCode or 10-digit accountNumber is missing', async () => {
      const res = await postOfflineStaff(
        new Request('http://localhost/api/staff/offline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            legalName: 'IJEOMA FAVOUR KELECHI',
            subsidiaryId: 'org-group',
            jobTitle: 'DRIVER',
            bankName: 'FIRST BANK',
            accountNumber: '3153336985',
            proposedSalary: 60000,
          }),
        })
      );
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toMatch(/Select a Nigerian bank/i);
      expect(mockState.employeeCreate).not.toHaveBeenCalled();
    });

    it('rejects enrollment when Monnify bank verification fails', async () => {
      mockState.verifyMonnifyDestination.mockRejectedValue(new Error('Invalid NUBAN account number'));
      const res = await postOfflineStaff(
        new Request('http://localhost/api/staff/offline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            legalName: 'IJEOMA FAVOUR KELECHI',
            subsidiaryId: 'org-group',
            jobTitle: 'DRIVER',
            bankCode: '011',
            bankName: 'First Bank of Nigeria',
            accountNumber: '3153336985',
            proposedSalary: 60000,
          }),
        })
      );
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('Invalid NUBAN account number');
      expect(mockState.employeeCreate).not.toHaveBeenCalled();
    });

    it('verifies account via Monnify, stores verified name, and inserts WalletBankAccount', async () => {
      mockState.verifyMonnifyDestination.mockResolvedValue({
        accountNumber: '3153336985',
        bankCode: '011',
        accountName: 'IJEOMA FAVOUR KELECHI',
      });
      mockState.orgFindUnique.mockResolvedValue({
        id: 'org-group',
        code: 'BEMS-GROUP',
        legalName: 'BEMS Group',
        parentGroupId: null,
      });
      mockState.employeeCreate.mockResolvedValue({
        id: 'emp-ijeoma',
        employeeNumber: 'BEMS-GRO-2026-4411',
        legalName: 'IJEOMA FAVOUR KELECHI',
        kioskPin: '4321',
      });
      mockState.employmentAgreementCreate.mockResolvedValue({ id: 'agr-ijeoma' });
      mockState.compensationAgreementCreate.mockResolvedValue({ id: 'comp-ijeoma' });
      mockState.executeRaw.mockResolvedValue(1);
      mockState.auditEventCreate.mockResolvedValue({ id: 'audit-1' });

      const res = await postOfflineStaff(
        new Request('http://localhost/api/staff/offline', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            legalName: 'IJEOMA FAVOUR KELECHI',
            phone: '07031363014',
            subsidiaryId: 'org-group',
            jobTitle: 'DRIVER',
            bankCode: '011',
            bankName: 'First Bank of Nigeria',
            accountNumber: '3153336985',
            accountName: 'f', // spoofed client text must be ignored
            proposedSalary: 60000,
          }),
        })
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.verifiedBank).toMatchObject({
        bankCode: '011',
        bankName: 'First Bank of Nigeria',
        accountNumber: '3153336985',
        accountName: 'IJEOMA FAVOUR KELECHI',
        lastFour: '6985',
      });

      const createArg = mockState.employeeCreate.mock.calls[0][0].data;
      expect(createArg.accountName).toBe('IJEOMA FAVOUR KELECHI');
      expect(createArg.salaryAccountName).toBe('IJEOMA FAVOUR KELECHI');
      expect(createArg.isOfflineStaff).toBe(true);
      expect(mockState.executeRaw).toHaveBeenCalledTimes(1);
      expect(mockState.auditEventCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'OFFLINE_STAFF_BANK_VERIFIED',
            targetId: 'emp-ijeoma',
          }),
        })
      );
    });
  });

  describe('POST /api/payroll (CREATE_SUPPLEMENTAL_BATCH)', () => {
    it('creates a SUPPLEMENTAL batch for missed offline staff without altering Regular batch', async () => {
      mockState.payrollPeriodFindFirst.mockResolvedValue({
        id: 'period-nov-2026',
        groupId: 'org-group',
        year: 2026,
        month: 12, // Dec 3 payday = November 2026 earned salary
        batches: [
          {
            id: 'batch-v7',
            version: 7,
            payrollType: 'REGULAR',
            paymentEntityId: 'org-group',
            items: [{ employeeId: 'emp-wisdom' }],
          },
        ],
      });
      mockState.employeeFindMany.mockResolvedValue([
        {
          id: 'emp-ijeoma',
          legalName: 'IJEOMA FAVOUR KELECHI',
          role: 'STAFF',
          status: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isOfflineStaff: true,
          assignments: [
            {
              subsidiaryId: 'org-group',
              subsidiary: { id: 'org-group', legalName: 'BEMS Group' },
            },
          ],
          employmentAgreements: [
            {
              id: 'agr-ijeoma',
              compensations: [{ grossMinor: BigInt(6_000_000) }],
            },
          ],
        },
      ]);
      mockState.getVerifiedOfflineStaffBank.mockResolvedValue({
        id: 'bank-ijeoma',
        employeeId: 'emp-ijeoma',
        accountNumber: '3153336985',
        bankCode: '011',
        accountName: 'IJEOMA FAVOUR KELECHI',
      });
      mockState.orgFindFirst.mockResolvedValue({ id: 'org-group' });
      mockState.payrollBatchCreate.mockResolvedValue({
        id: 'batch-v8-sup',
        version: 8,
        payrollType: 'SUPPLEMENTAL',
        status: 'SUBMITTED',
      });
      mockState.payrollItemCreate.mockResolvedValue({ id: 'item-ijeoma' });
      mockState.payrollItemAllocationCreate.mockResolvedValue({ id: 'alloc-ijeoma' });
      mockState.auditEventCreate.mockResolvedValue({ id: 'audit-sup-1' });

      const req = new NextRequest('http://localhost/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_SUPPLEMENTAL_BATCH',
          year: 2026,
          month: 12,
          employeeIds: ['emp-ijeoma'],
          reason: 'Missed driver enrolled for November 2026',
        }),
      });

      const res = await postPayroll(req);
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.batch).toMatchObject({
        id: 'batch-v8-sup',
        version: 8,
        payrollType: 'SUPPLEMENTAL',
        status: 'SUBMITTED',
        employeeCount: 1,
        totalNetMinor: 6_000_000,
        periodName: 'November 2026',
      });
      expect(mockState.payrollItemAllocationCreate).toHaveBeenCalledWith({
        data: {
          itemId: 'item-ijeoma',
          subsidiaryId: 'org-group',
          allocableCostMinor: BigInt(6_000_000),
          percentage: 100,
        },
      });
    });

    it('blocks double-payment when employee is already in an existing batch for that month', async () => {
      mockState.payrollPeriodFindFirst.mockResolvedValue({
        id: 'period-nov-2026',
        groupId: 'org-group',
        year: 2026,
        month: 12,
        batches: [
          {
            id: 'batch-v7',
            version: 7,
            payrollType: 'REGULAR',
            paymentEntityId: 'org-group',
            items: [{ employeeId: 'emp-wisdom' }],
          },
        ],
      });
      mockState.employeeFindMany.mockResolvedValue([
        {
          id: 'emp-wisdom',
          legalName: 'Wisdom Christopher',
          role: 'STAFF',
          status: 'ACTIVE',
          approvalStatus: 'APPROVED',
          isOfflineStaff: true,
          assignments: [{ subsidiaryId: 'org-group', subsidiary: { id: 'org-group', legalName: 'BEMS Group' } }],
          employmentAgreements: [{ id: 'agr-w', compensations: [{ grossMinor: BigInt(6_000_000) }] }],
        },
      ]);

      const req = new NextRequest('http://localhost/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_SUPPLEMENTAL_BATCH',
          year: 2026,
          month: 12,
          employeeIds: ['emp-wisdom'],
        }),
      });

      const res = await postPayroll(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toMatch(/already included in a payroll batch.*cannot be double-paid/i);
      expect(mockState.payrollBatchCreate).not.toHaveBeenCalled();
    });
  });

  describe('applyCanonicalCompensationChange on SUPPLEMENTAL batch', () => {
    it('applies full updated gross (₦80,000) to open SUPPLEMENTAL batch even when resumptionDate is after cycle end', async () => {
      const payrollItemUpdate = vi.fn(async () => ({}));
      const payrollItemAllocationDeleteMany = vi.fn(async () => ({ count: 1 }));
      const payrollItemAllocationCreate = vi.fn(async () => ({ id: 'alloc-new' }));
      const payrollBatchUpdate = vi.fn(async () => ({}));

      let payrollItemFindManyCalls = 0;
      const fakeTx: any = {
        employee: {
          findUnique: vi.fn(async () => ({
            id: 'emp-ijeoma',
            employeeNumber: 'BEMS-GRO-2026-7367',
            legalName: 'IJEOMA FAVOUR KELECHI',
            status: 'ACTIVE',
            role: 'STAFF',
            resumptionDate: new Date('2026-12-04T15:00:00Z'), // after Nov 3 - Dec 3 cycle
            assignments: [{ subsidiaryId: 'org-group', departmentId: null }],
          })),
        },
        employmentAgreement: {
          findFirst: vi.fn(async () => ({
            id: 'agr-ijeoma',
            employerEntityId: 'org-group',
            compensations: [{ id: 'comp-v1', version: 1, grossMinor: BigInt(6_000_000), currency: 'NGN' }],
          })),
        },
        compensationAgreement: {
          updateMany: vi.fn(async () => ({ count: 1 })),
          create: vi.fn(async () => ({
            id: 'comp-v2',
            version: 2,
            grossMinor: BigInt(8_000_000),
            effectiveFrom: new Date('2026-12-04T19:00:00Z'),
            changeType: 'SET_EXACT',
            changeReason: 'Salary review to ₦80,000',
          })),
        },
        costAllocation: {
          create: vi.fn(async () => ({ id: 'ca-2' })),
        },
        payrollItem: {
          findMany: vi.fn(async () => {
            payrollItemFindManyCalls += 1;
            if (payrollItemFindManyCalls === 1) {
              return [
                {
                  id: 'item-ijeoma',
                  batchId: 'batch-v8-sup',
                  employeeId: 'emp-ijeoma',
                  grossMinor: BigInt(6_000_000),
                  employeeDeductionsMinor: BigInt(0),
                  netMinor: BigInt(6_000_000),
                  batch: {
                    id: 'batch-v8-sup',
                    payrollType: 'SUPPLEMENTAL',
                    status: 'SUBMITTED',
                    period: { year: 2026, month: 12 },
                  },
                  allocations: [{ id: 'alloc-old', subsidiaryId: 'org-group', percentage: 100 }],
                },
              ];
            }
            return [{ grossMinor: BigInt(8_000_000), netMinor: BigInt(8_000_000) }];
          }),
          update: payrollItemUpdate,
        },
        payrollItemAllocation: {
          deleteMany: payrollItemAllocationDeleteMany,
          create: payrollItemAllocationCreate,
        },
        payrollBatch: {
          update: payrollBatchUpdate,
        },
      };

      const res = await applyCanonicalCompensationChange(fakeTx, {
        employeeId: 'emp-ijeoma',
        changeType: 'SET_EXACT',
        amountNaira: 80_000,
        reason: 'Salary review to ₦80,000',
        actorId: 'gmd-1',
      });

      expect(res.newGrossMinor).toBe(BigInt(8_000_000));
      expect(payrollItemUpdate).toHaveBeenCalledWith({
        where: { id: 'item-ijeoma' },
        data: { grossMinor: BigInt(8_000_000), netMinor: BigInt(8_000_000) },
      });
      expect(payrollItemAllocationCreate).toHaveBeenCalledWith({
        data: {
          itemId: 'item-ijeoma',
          subsidiaryId: 'org-group',
          allocableCostMinor: BigInt(8_000_000),
          percentage: 100,
        },
      });
      expect(payrollBatchUpdate).toHaveBeenCalledWith({
        where: { id: 'batch-v8-sup' },
        data: { totalGrossMinor: BigInt(8_000_000), totalNetMinor: BigInt(8_000_000) },
      });
    });
  });
});
