import React from 'react';
import { App } from './App.js';
import { ApprovalProvider } from './context/ApprovalContext.js';
import { DemoProvider } from './context/DemoContext.js';
import { SyncProvider } from './context/SyncContext.js';
import { LedgerProvider } from './context/LedgerContext.js';
import { CashbookProvider } from './context/CashbookContext.js';
import { SecurityEventsProvider } from './context/SecurityEventsContext.js';
import { GivingProvider } from './context/GivingContext.js';
import { ExpensesProvider } from './context/ExpensesContext.js';
import { ReportsProvider } from './context/ReportsContext.js';
import { BudgetProvider } from './context/BudgetContext.js';
import { PayrollProvider } from './context/PayrollContext.js';
import { OfferingsProvider } from './context/OfferingsContext.js';
import { TithesProvider } from './context/TithesContext.js';
import { FixedAssetsProvider } from './context/FixedAssetsContext.js';
import { ToastProvider } from './context/ToastContext.js';

export const AuthenticatedApp: React.FC = () => (
  <ApprovalProvider>
    <DemoProvider>
      <SyncProvider>
        <LedgerProvider>
          <CashbookProvider>
            <SecurityEventsProvider>
              <GivingProvider>
                <ExpensesProvider>
                  <ReportsProvider>
                    <BudgetProvider>
                      <PayrollProvider>
                        <OfferingsProvider>
                          <TithesProvider>
                            <FixedAssetsProvider>
                              <ToastProvider>
                                <App />
                              </ToastProvider>
                            </FixedAssetsProvider>
                          </TithesProvider>
                        </OfferingsProvider>
                      </PayrollProvider>
                    </BudgetProvider>
                  </ReportsProvider>
                </ExpensesProvider>
              </GivingProvider>
            </SecurityEventsProvider>
          </CashbookProvider>
        </LedgerProvider>
      </SyncProvider>
    </DemoProvider>
  </ApprovalProvider>
);

export default AuthenticatedApp;
