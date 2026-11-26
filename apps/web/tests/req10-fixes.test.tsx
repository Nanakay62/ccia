import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, act, fireEvent, screen, waitFor } from '@testing-library/react';
import ExcelJS from 'exceljs';
import {
  AuthProvider,
  SUPER_ADMIN_TESTING_CREDENTIALS,
  useAuth,
} from '../src/context/AuthContext.js';
import { TenantProvider, useTenant } from '../src/context/TenantContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { SyncProvider } from '../src/context/SyncContext.js';
import { LedgerProvider, useLedger } from '../src/context/LedgerContext.js';
import { GivingProvider } from '../src/context/GivingContext.js';
import { SecurityEventsProvider, useSecurityEvents } from '../src/context/SecurityEventsContext.js';
import { ToastProvider } from '../src/context/ToastContext.js';
import { RouterProvider } from '../src/context/RouterContext.js';
import { ApprovalProvider } from '../src/context/ApprovalContext.js';
import { SettingsView } from '../src/components/settings/SettingsView.js';
import { SuperAdminView } from '../src/components/superadmin/SuperAdminView.js';
import { GivingDirectoryView } from '../src/components/giving/GivingDirectoryView.js';
import {
  buildExcelTemplateBuffer,
  parseExcelWorkbookToCsv,
  parseMembersExcelBuffer,
} from '../src/utils/imports/excelMembers.js';

const Wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <TenantProvider>
      <ApprovalProvider>
        <DemoProvider>
          <SyncProvider>
            <LedgerProvider>
              <SecurityEventsProvider>
                <GivingProvider>
                  <ToastProvider>
                    <RouterProvider>{children}</RouterProvider>
                  </ToastProvider>
                </GivingProvider>
              </SecurityEventsProvider>
            </LedgerProvider>
          </SyncProvider>
        </DemoProvider>
      </ApprovalProvider>
    </TenantProvider>
  </AuthProvider>
);

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const ab = new ArrayBuffer(u8.byteLength);
  new Uint8Array(ab).set(u8);
  return ab;
}

describe('User Request Verification Suite (Excel Import, Logout Redirect, Personnel Isolation, Remove Church, Super Admin Access)', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '#/dashboard';
  });

  it('1. Parses Excel (.xlsx) membership workbooks & displays Import Excel UI without CSV modal', async () => {
    const buffer = await buildExcelTemplateBuffer({
      filename: 'members.xlsx',
      sheetName: 'Members',
      headers: ['Title', 'First Name', 'Last Name', 'Phone', 'Email', 'Family Group', 'Department'],
      sampleRows: [
        ['Sister', 'Abena', 'Osei', '+233240001122', 'abena@example.org', 'Osei Family', 'Choir'],
      ],
    });
    const ab = toArrayBuffer(buffer);
    const parsedMembers = await parseMembersExcelBuffer(ab);
    expect(parsedMembers).toHaveLength(1);
    expect(parsedMembers[0]?.fullName).toBe('Abena Osei');
    expect(parsedMembers[0]?.department).toBe('Choir');

    const csvFromExcel = await parseExcelWorkbookToCsv(ab);
    expect(csvFromExcel).toContain('Title,First Name,Last Name');
    expect(csvFromExcel).toContain('Abena');

    // Verify hyperlink object cells (common in Excel emails) normalize properly
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['Full Name', 'Phone', 'Email']);
    ws.addRow(['Kwame Boateng', '0244112233', { text: 'kwame@church.org', hyperlink: 'mailto:kwame@church.org' }]);
    const rawWb = await wb.xlsx.writeBuffer();
    const wbU8 = rawWb instanceof Uint8Array ? rawWb : new Uint8Array(rawWb);
    const parsedHyperlink = await parseMembersExcelBuffer(toArrayBuffer(wbU8));
    expect(parsedHyperlink[0]?.email).toBe('kwame@church.org');

    render(
      <Wrapper>
        <GivingDirectoryView />
      </Wrapper>
    );

    const importBtn = screen.getByRole('button', { name: /Import Excel/i });
    expect(importBtn).toBeDefined();
    fireEvent.click(importBtn);
    expect(screen.getByText('Import members from Excel')).toBeDefined();
    expect(screen.getByRole('button', { name: /Download Excel template/i })).toBeDefined();
  });

  it('2. Logging out redirects to #/login (Online Sign-In screen), while lockApp keeps current route', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    const Probe: React.FC = () => {
      authOps = useAuth();
      return null;
    };

    render(
      <Wrapper>
        <Probe />
      </Wrapper>
    );

    act(() => {
      authOps!.lockApp();
    });
    expect(authOps!.isLocked).toBe(true);
    expect(window.location.hash).toBe('#/dashboard');

    await act(async () => {
      await authOps!.logout();
    });
    expect(authOps!.isLocked).toBe(true);
    expect(window.location.hash).toBe('#/login');
  });

  it('3. Isolates Calvary Crystal Church pastors, elders, devices, MFA resets, role trainings & users from other churches', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    let tenantOps: ReturnType<typeof useTenant> | null = null;
    let ledgerOps: ReturnType<typeof useLedger> | null = null;
    let secOps: ReturnType<typeof useSecurityEvents> | null = null;

    const Probe: React.FC = () => {
      authOps = useAuth();
      tenantOps = useTenant();
      ledgerOps = useLedger();
      secOps = useSecurityEvents();
      return <SettingsView />;
    };

    render(
      <Wrapper>
        <Probe />
      </Wrapper>
    );

    await act(async () => {
      authOps!.switchUser('super_admin');
    });

    let newChurchId = '';
    act(() => {
      const created = tenantOps!.provisionChurch({
        name: 'Bethel Temple Kumasi',
        shortName: 'Bethel Kumasi',
        slug: 'bethel-kumasi',
        subscriptionTier: 'single_assembly',
        preset: 'STANDARD',
        adminEmail: 'admin@bethelkumasi.org',
        adminPassword: 'Password2026!',
      });
      newChurchId = created.id;
    });

    // Sign in as Bethel Temple Kumasi's own admin (not Calvary Crystal's sample user)
    await act(async () => {
      const signInRes = await authOps!.signInOnlineWithMfa({
        email: 'admin@bethelkumasi.org',
        password: 'Password2026!',
        mfaTokenOrRecovery: '',
      });
      expect(signInRes.success).toBe(true);
    });

    const calvaryNames = [
      "Agnes De'Graft Dickson",
      'Bishop Emmanuel Dankyi Anane',
      'Rev. Diana',
      'Andrew Boafo Afari',
      'Mrs. Verity Boafo Afari',
      'Mrs. Dora Annan',
    ];

    const availableText = JSON.stringify(authOps!.availableUsers);
    for (const name of calvaryNames) {
      expect(availableText).not.toContain(name);
    }

    expect(authOps!.deviceRecords).toHaveLength(0);
    expect(authOps!.mfaResetRequests).toHaveLength(0);
    expect(secOps!.events).toHaveLength(0);
    expect(ledgerOps!.roleTrainings).toHaveLength(0);

    await waitFor(() => {
      for (const name of calvaryNames) {
        expect(screen.queryByText(new RegExp(name, 'i'))).toBeNull();
      }
    });
    expect(screen.getByText('admin@bethelkumasi.org')).toBeDefined();
  });

  it('4 & 5. Super Admin can sign in with testing credentials and permanently remove a non-default church', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    let tenantOps: ReturnType<typeof useTenant> | null = null;

    const Probe: React.FC = () => {
      authOps = useAuth();
      tenantOps = useTenant();
      return (
        <SuperAdminView onBackToApp={() => {}} onOpenBrandedLogin={() => {}} />
      );
    };

    render(
      <Wrapper>
        <Probe />
      </Wrapper>
    );

    // Gate shows sign-in form + testing credentials in dev/test
    expect(screen.getByText(/Super Admin Access Required/i)).toBeDefined();
    expect(screen.getByText(SUPER_ADMIN_TESTING_CREDENTIALS.email)).toBeDefined();

    // Authenticate via Super Admin testing credentials
    await act(async () => {
      const res = await authOps!.signInOnlineWithMfa({
        email: SUPER_ADMIN_TESTING_CREDENTIALS.email,
        password: SUPER_ADMIN_TESTING_CREDENTIALS.password,
        mfaTokenOrRecovery: '',
      });
      expect(res.success).toBe(true);
    });

    expect(authOps!.currentUser.isSuperAdmin).toBe(true);
    expect(screen.getByText(/Super Admin SaaS Control Plane/i)).toBeDefined();

    const targetChurch = tenantOps!.churches.find((c) => c.slug === 'maranatha-tema')!;
    expect(targetChurch).toBeDefined();

    // Requires exact slug confirmation
    expect(() =>
      tenantOps!.removeChurch(targetChurch.id, 'Duplicate test tenant', 'wrong-slug')
    ).toThrow(/Please type "maranatha-tema" to confirm/i);

    // Permanently removes church & logs REMOVE_CHURCH
    act(() => {
      tenantOps!.removeChurch(targetChurch.id, 'Closed demo tenant', 'maranatha-tema');
    });

    expect(tenantOps!.churches.some((c) => c.id === targetChurch.id)).toBe(false);
    expect(
      tenantOps!.auditLogs.some(
        (l) => l.action === 'REMOVE_CHURCH' && l.entityId === targetChurch.id
      )
    ).toBe(true);
  });
});
