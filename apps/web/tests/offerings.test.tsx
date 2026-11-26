import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AuthProvider, useAuth } from '../src/context/AuthContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { SyncProvider } from '../src/context/SyncContext.js';
import { LedgerProvider, useLedger } from '../src/context/LedgerContext.js';
import { GivingProvider } from '../src/context/GivingContext.js';
import { CashbookProvider } from '../src/context/CashbookContext.js';
import { OfferingsProvider } from '../src/context/OfferingsContext.js';
import { ToastProvider } from '../src/context/ToastContext.js';
import { RouterProvider } from '../src/context/RouterContext.js';
import { Navigation } from '../src/components/Navigation.js';
import { OfferingsView } from '../src/components/offerings/OfferingsView.js';
import { CountingSheetView } from '../src/components/giving/CountingSheetView.js';
import type { Role } from '@church/domain';

function RoleSetter({ role }: { role: Role }) {
  const { switchRole } = useAuth();
  React.useEffect(() => {
    switchRole(role);
  }, [role, switchRole]);
  return null;
}

function LedgerCounter() {
  const { entries } = useLedger();
  const seedFaithLines = entries.flatMap((e) => e.lines).filter((l) => l.accountId === 'acct-4025');
  return <div data-testid="seed-faith-gl-count">{seedFaithLines.length}</div>;
}

function renderWithProviders(ui: React.ReactNode, role: Role = 'Treasurer') {
  return render(
    <AuthProvider>
      <DemoProvider>
        <SyncProvider>
          <LedgerProvider>
            <GivingProvider>
              <CashbookProvider>
                <OfferingsProvider>
                  <ToastProvider>
                    <RouterProvider>
                      <RoleSetter role={role} />
                      {ui}
                    </RouterProvider>
                  </ToastProvider>
                </OfferingsProvider>
              </CashbookProvider>
            </GivingProvider>
          </LedgerProvider>
        </SyncProvider>
      </DemoProvider>
    </AuthProvider>
  );
}

describe('Offerings Integration (General Offering & Seed Faith)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('places Offerings immediately before Tithes in the navigation menu', () => {
    renderWithProviders(<Navigation activeTab="offerings" onSelectTab={() => {}} />, 'Treasurer');
    const navButtons = screen.getAllByRole('button');
    const labels = navButtons.map((b) => b.textContent?.trim() || '');
    const offeringsIdx = labels.findIndex((l) => l.startsWith('Offerings'));
    const tithesIdx = labels.findIndex((l) => l.startsWith('Tithes'));

    expect(offeringsIdx).toBeGreaterThan(-1);
    expect(tithesIdx).toBeGreaterThan(-1);
    expect(offeringsIdx).toBeLessThan(tithesIdx);
  });

  it('allows Counters to see Offerings in navigation and renders aggregate summary view', () => {
    renderWithProviders(
      <>
        <Navigation activeTab="offerings" onSelectTab={() => {}} />
        <OfferingsView />
      </>,
      'Counter'
    );

    expect(screen.getAllByText('Offerings').length).toBeGreaterThan(0);
    expect(screen.getByText('General Offering (4020)')).toBeTruthy();
    expect(screen.getAllByText('Seed Faith (4025)').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Record Direct Offering/i })).toBeNull();
  });

  it('records a direct Seed Faith offering and posts it to General Ledger account 4025', () => {
    renderWithProviders(
      <>
        <OfferingsView />
        <LedgerCounter />
      </>,
      'Treasurer'
    );

    expect(screen.getByTestId('seed-faith-gl-count').textContent).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: /Record Direct Offering/i }));
    fireEvent.click(screen.getByRole('button', { name: /Seed Faith/i }));

    const amountInput = screen.getByPlaceholderText('0.00');
    fireEvent.change(amountInput, { target: { value: '350.00' } });

    fireEvent.click(screen.getByRole('button', { name: /Save & Post to Ledger/i }));

    expect(screen.getByTestId('seed-faith-gl-count').textContent).toBe('1');
  });

  it('renders dedicated Seed faith allocation input on CountingSheetView', () => {
    renderWithProviders(<CountingSheetView />, 'Counter');
    expect(screen.getByText('General Offering')).toBeTruthy();
    expect(screen.getByText('Seed Faith')).toBeTruthy();
  });

  it('displays collection dates in Breakdown by Service summary on OfferingsView', () => {
    renderWithProviders(<OfferingsView />, 'Treasurer');
    expect(screen.getByText('Breakdown by Service')).toBeTruthy();
    // Single-date row displays its formatted date inline
    expect(screen.getAllByText(/2026/).length).toBeGreaterThanOrEqual(1);
  });
});
