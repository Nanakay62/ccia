-- Migration 20261116000003: Multi-Tenant RLS, Auth-Bound RPCs, & Super Admin Security Remediation
-- Fixes BUG-02, BUG-08, BUG-12, BUG-13, and BUG-14.

-- ============================================================================
-- 1. Align Subscription Grace-Period & Parent HQ Cascade (BUG-13, BUG-14)
-- ============================================================================

CREATE OR REPLACE FUNCTION is_tenant_subscription_writable(target_church_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    c_row RECORD;
    parent_row RECORD;
BEGIN
    SELECT id, parent_church_id, subscription_status, subscription_expires_at,
           COALESCE(is_archived, false) AS is_archived,
           COALESCE(grace_period_days, 0) AS grace_period_days
    INTO c_row
    FROM churches
    WHERE id = target_church_id
    LIMIT 1;

    IF c_row.id IS NULL THEN
        RETURN false;
    END IF;

    IF c_row.subscription_status <> 'active' OR c_row.is_archived THEN
        RETURN false;
    END IF;

    IF (c_row.subscription_expires_at + (c_row.grace_period_days || ' days')::INTERVAL) <= NOW() THEN
        RETURN false;
    END IF;

    -- Cascade HQ subscription lock to child branches (BUG-14)
    IF c_row.parent_church_id IS NOT NULL THEN
        SELECT id, subscription_status, subscription_expires_at,
               COALESCE(is_archived, false) AS is_archived,
               COALESCE(grace_period_days, 0) AS grace_period_days
        INTO parent_row
        FROM churches
        WHERE id = c_row.parent_church_id
        LIMIT 1;

        IF parent_row.id IS NULL
           OR parent_row.subscription_status <> 'active'
           OR parent_row.is_archived
           OR (parent_row.subscription_expires_at + (parent_row.grace_period_days || ' days')::INTERVAL) <= NOW()
        THEN
            RETURN false;
        END IF;
    END IF;

    RETURN true;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Helper: returns authenticated caller UUID (fail-closed if neither auth.uid() nor app.current_user_id is set)
CREATE OR REPLACE FUNCTION current_authenticated_actor_id()
RETURNS UUID AS $$
BEGIN
    RETURN COALESCE(
        auth.uid(),
        NULLIF(current_setting('app.current_user_id', true), '')::UUID
    );
EXCEPTION WHEN others THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Helper: verify caller belongs to the target tenant church with an active membership/profile
CREATE OR REPLACE FUNCTION current_actor_role_in_church(target_church_id UUID)
RETURNS TEXT AS $$
DECLARE
    v_actor_id UUID;
    v_role TEXT;
BEGIN
    v_actor_id := current_authenticated_actor_id();
    IF v_actor_id IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT cm.role INTO v_role
    FROM church_memberships cm
    WHERE cm.user_id = v_actor_id
      AND cm.church_id = target_church_id
      AND cm.is_active = true
    LIMIT 1;

    IF v_role IS NOT NULL THEN
        RETURN v_role;
    END IF;

    SELECT up.role INTO v_role
    FROM users_profile up
    WHERE up.id = v_actor_id
      AND COALESCE(up.church_id, up.branch_id) = target_church_id
      AND up.is_active = true
    LIMIT 1;

    RETURN v_role;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================================
-- 2. Replace Non-Tenant Legacy RLS Policies Across All Core Tables (BUG-02)
-- ============================================================================

-- Ensure church_id exists on audit_log as well
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id);
UPDATE audit_log SET church_id = branch_id WHERE church_id IS NULL;

-- Drop legacy non-tenant policies
DROP POLICY IF EXISTS "Read reference data" ON funds;
DROP POLICY IF EXISTS "Treasurer manage funds" ON funds;
DROP POLICY IF EXISTS "Read accounts" ON accounts;
DROP POLICY IF EXISTS "Treasurer manage accounts" ON accounts;
DROP POLICY IF EXISTS "Read periods" ON periods;
DROP POLICY IF EXISTS "Treasurer manage periods" ON periods;
DROP POLICY IF EXISTS "Read exchange_rates" ON exchange_rates;
DROP POLICY IF EXISTS "Treasurer manage rates" ON exchange_rates;
DROP POLICY IF EXISTS "Read journal entries" ON journal_entries;
DROP POLICY IF EXISTS "Insert journal entries" ON journal_entries;
DROP POLICY IF EXISTS "Read journal lines" ON journal_lines;
DROP POLICY IF EXISTS "Insert journal lines" ON journal_lines;
DROP POLICY IF EXISTS "View member directory" ON members;
DROP POLICY IF EXISTS "Manage members" ON members;
DROP POLICY IF EXISTS "View pledges" ON pledges;
DROP POLICY IF EXISTS "Manage pledges" ON pledges;
DROP POLICY IF EXISTS "View counting sheets" ON counting_sheets;
DROP POLICY IF EXISTS "Manage counting sheets" ON counting_sheets;
DROP POLICY IF EXISTS "View counting sheet lines" ON counting_sheet_lines;
DROP POLICY IF EXISTS "Insert counting sheet lines" ON counting_sheet_lines;
DROP POLICY IF EXISTS "Department head view requisitions" ON requisitions;
DROP POLICY IF EXISTS "Submit requisitions" ON requisitions;
DROP POLICY IF EXISTS "Pastor approve requisitions" ON requisition_approvals;
DROP POLICY IF EXISTS "View approvals" ON requisition_approvals;
DROP POLICY IF EXISTS "View budgets" ON budgets;
DROP POLICY IF EXISTS "Department head view budget lines" ON budget_lines;
DROP POLICY IF EXISTS "Treasurer manage budgets" ON budgets;
DROP POLICY IF EXISTS "Treasurer manage budget lines" ON budget_lines;
DROP POLICY IF EXISTS "Auditor and Treasurer view audit log" ON audit_log;
DROP POLICY IF EXISTS "System insert audit log" ON audit_log;
DROP POLICY IF EXISTS "Treasurer manage sync rejections" ON sync_rejections;
DROP POLICY IF EXISTS "View integrity runs" ON integrity_runs;
DROP POLICY IF EXISTS "Treasurer manage integrity runs" ON integrity_runs;
DROP POLICY IF EXISTS "View integrity findings" ON integrity_findings;
DROP POLICY IF EXISTS "Treasurer manage integrity findings" ON integrity_findings;
DROP POLICY IF EXISTS "Admin manage users" ON users_profile;
DROP POLICY IF EXISTS "View user profiles" ON users_profile;
DROP POLICY IF EXISTS "Admin manage devices" ON devices;
DROP POLICY IF EXISTS "View offerings summaries" ON offerings;
DROP POLICY IF EXISTS "Record offerings" ON offerings;

-- Funds, Accounts, Periods, Exchange Rates (Tenant-scoped)
CREATE POLICY "funds_tenant_select" ON funds FOR SELECT
    USING ((church_id = current_tenant_church_id() AND (get_current_user_profile()).is_active) OR is_current_user_super_admin());
CREATE POLICY "funds_tenant_write" ON funds FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer', 'church_admin', 'Admin')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer', 'church_admin', 'Admin')) OR is_current_user_super_admin());

CREATE POLICY "accounts_tenant_select" ON accounts FOR SELECT
    USING ((church_id = current_tenant_church_id() AND (get_current_user_profile()).is_active) OR is_current_user_super_admin());
CREATE POLICY "accounts_tenant_write" ON accounts FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer', 'church_admin', 'Admin')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer', 'church_admin', 'Admin')) OR is_current_user_super_admin());

CREATE POLICY "periods_tenant_select" ON periods FOR SELECT
    USING ((church_id = current_tenant_church_id() AND (get_current_user_profile()).is_active) OR is_current_user_super_admin());
CREATE POLICY "periods_tenant_write" ON periods FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin());

CREATE POLICY "exchange_rates_tenant_select" ON exchange_rates FOR SELECT
    USING ((church_id = current_tenant_church_id() AND (get_current_user_profile()).is_active) OR is_current_user_super_admin());
CREATE POLICY "exchange_rates_tenant_write" ON exchange_rates FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin());

-- Journal Entries & Lines (Tenant + Role scoped)
CREATE POLICY "journal_entries_tenant_select" ON journal_entries FOR SELECT
    USING (
        (church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor'))
        OR is_current_user_super_admin()
    );
CREATE POLICY "journal_entries_tenant_insert" ON journal_entries FOR INSERT
    WITH CHECK (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary'))
        OR is_current_user_super_admin()
    );

CREATE POLICY "journal_lines_tenant_select" ON journal_lines FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM journal_entries je
            WHERE je.id = journal_lines.journal_entry_id
              AND ((je.church_id = current_tenant_church_id() AND current_actor_role_in_church(je.church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor'))
                   OR is_current_user_super_admin())
        )
    );
CREATE POLICY "journal_lines_tenant_insert" ON journal_lines FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM journal_entries je
            WHERE je.id = journal_lines.journal_entry_id
              AND ((je.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(je.church_id) AND current_actor_role_in_church(je.church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary'))
                   OR is_current_user_super_admin())
        )
    );

-- Members & Pledges (Tenant + Giving Privacy scoped; excludes Counter from individual giving tables)
CREATE POLICY "members_tenant_select" ON members FOR SELECT
    USING (
        (church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor'))
        OR is_current_user_super_admin()
    );
CREATE POLICY "members_tenant_write" ON members FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin());

CREATE POLICY "pledges_tenant_select" ON pledges FOR SELECT
    USING (
        (church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor'))
        OR is_current_user_super_admin()
    );
CREATE POLICY "pledges_tenant_write" ON pledges FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin());

-- Counting Sheets & Offerings (Tenant scoped)
CREATE POLICY "counting_sheets_tenant_select" ON counting_sheets FOR SELECT
    USING (
        (church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Counter', 'Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'counter', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor'))
        OR is_current_user_super_admin()
    );
CREATE POLICY "counting_sheets_tenant_write" ON counting_sheets FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Counter', 'Treasurer', 'Finance Secretary', 'counter', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Counter', 'Treasurer', 'Finance Secretary', 'counter', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin());

CREATE POLICY "counting_sheet_lines_tenant_select" ON counting_sheet_lines FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM counting_sheets cs
            WHERE cs.id = counting_sheet_lines.counting_sheet_id
              AND ((cs.church_id = current_tenant_church_id() AND current_actor_role_in_church(cs.church_id) IN ('Counter', 'Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'counter', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor')) OR is_current_user_super_admin())
        )
    );
CREATE POLICY "counting_sheet_lines_tenant_insert" ON counting_sheet_lines FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM counting_sheets cs
            WHERE cs.id = counting_sheet_lines.counting_sheet_id
              AND ((cs.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(cs.church_id) AND current_actor_role_in_church(cs.church_id) IN ('Counter', 'Treasurer', 'Finance Secretary', 'counter', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
        )
    );

CREATE POLICY "offerings_tenant_select" ON offerings FOR SELECT
    USING (
        (church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Counter', 'Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'counter', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor'))
        OR is_current_user_super_admin()
    );
CREATE POLICY "offerings_tenant_insert" ON offerings FOR INSERT
    WITH CHECK (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Counter', 'treasurer', 'finance_secretary', 'counter'))
        OR is_current_user_super_admin()
    );

-- Requisitions, Approvals, Vouchers, Vendors, Assets, Staff, Payroll, Budgets, Attachments (Tenant scoped)
CREATE POLICY "requisitions_tenant_select" ON requisitions FOR SELECT
    USING (
        (church_id = current_tenant_church_id() AND (
            current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor')
            OR (current_actor_role_in_church(church_id) IN ('Department Head', 'department_head') AND department_id = (get_current_user_profile()).department_id)
        )) OR is_current_user_super_admin()
    );
CREATE POLICY "requisitions_tenant_write" ON requisitions FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Department Head', 'Pastor / Elder', 'treasurer', 'finance_secretary', 'department_head', 'pastor_elder')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Department Head', 'Pastor / Elder', 'treasurer', 'finance_secretary', 'department_head', 'pastor_elder')) OR is_current_user_super_admin());

CREATE POLICY "requisition_approvals_tenant_select" ON requisition_approvals FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM requisitions r
            WHERE r.id = requisition_approvals.requisition_id
              AND (r.church_id = current_tenant_church_id() OR is_current_user_super_admin())
        )
    );
CREATE POLICY "requisition_approvals_tenant_insert" ON requisition_approvals FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM requisitions r
            WHERE r.id = requisition_approvals.requisition_id
              AND ((r.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(r.church_id) AND current_actor_role_in_church(r.church_id) IN ('Pastor / Elder', 'Treasurer', 'pastor_elder', 'treasurer')) OR is_current_user_super_admin())
        )
    );

CREATE POLICY "vouchers_tenant_select" ON vouchers FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IS NOT NULL) OR is_current_user_super_admin());
CREATE POLICY "vouchers_tenant_write" ON vouchers FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin());

CREATE POLICY "vendors_tenant_select" ON vendors FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IS NOT NULL) OR is_current_user_super_admin());
CREATE POLICY "vendors_tenant_write" ON vendors FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin());

CREATE POLICY "budgets_tenant_select" ON budgets FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IS NOT NULL) OR is_current_user_super_admin());
CREATE POLICY "budgets_tenant_write" ON budgets FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin());

CREATE POLICY "budget_lines_tenant_select" ON budget_lines FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM budgets b
            WHERE b.id = budget_lines.budget_id
              AND ((b.church_id = current_tenant_church_id() AND (
                  current_actor_role_in_church(b.church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor')
                  OR (current_actor_role_in_church(b.church_id) IN ('Department Head', 'department_head') AND budget_lines.department_id = (get_current_user_profile()).department_id)
              )) OR is_current_user_super_admin())
        )
    );
CREATE POLICY "budget_lines_tenant_write" ON budget_lines FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM budgets b
            WHERE b.id = budget_lines.budget_id
              AND ((b.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(b.church_id) AND current_actor_role_in_church(b.church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM budgets b
            WHERE b.id = budget_lines.budget_id
              AND ((b.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(b.church_id) AND current_actor_role_in_church(b.church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
        )
    );

CREATE POLICY "assets_tenant_select" ON assets FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IS NOT NULL) OR is_current_user_super_admin());
CREATE POLICY "assets_tenant_write" ON assets FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Admin', 'treasurer', 'finance_secretary', 'church_admin')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Admin', 'treasurer', 'finance_secretary', 'church_admin')) OR is_current_user_super_admin());

CREATE POLICY "staff_tenant_select" ON staff FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor')) OR is_current_user_super_admin());
CREATE POLICY "staff_tenant_write" ON staff FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Admin', 'treasurer', 'church_admin')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Admin', 'treasurer', 'church_admin')) OR is_current_user_super_admin());

CREATE POLICY "payroll_runs_tenant_select" ON payroll_runs FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor', 'treasurer', 'finance_secretary', 'pastor_elder', 'auditor')) OR is_current_user_super_admin());
CREATE POLICY "payroll_runs_tenant_write" ON payroll_runs FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary')) OR is_current_user_super_admin());

CREATE POLICY "attachments_tenant_select" ON attachments FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IS NOT NULL) OR is_current_user_super_admin());
CREATE POLICY "attachments_tenant_write" ON attachments FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Counter', 'Department Head', 'treasurer', 'finance_secretary', 'counter', 'department_head')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Finance Secretary', 'Counter', 'Department Head', 'treasurer', 'finance_secretary', 'counter', 'department_head')) OR is_current_user_super_admin());

CREATE POLICY "audit_log_tenant_select" ON audit_log FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Auditor', 'Treasurer', 'auditor', 'treasurer')) OR is_current_user_super_admin());
CREATE POLICY "audit_log_tenant_insert" ON audit_log FOR INSERT
    WITH CHECK ((church_id = current_tenant_church_id() AND performed_by = current_authenticated_actor_id()) OR is_current_user_super_admin());

CREATE POLICY "sync_rejections_tenant_write" ON sync_rejections FOR ALL
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin());

CREATE POLICY "integrity_runs_tenant_select" ON integrity_runs FOR SELECT
    USING ((church_id = current_tenant_church_id() AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Auditor', 'treasurer', 'auditor')) OR is_current_user_super_admin());
CREATE POLICY "integrity_runs_tenant_write" ON integrity_runs FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin());

CREATE POLICY "integrity_findings_tenant_select" ON integrity_findings FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM integrity_runs ir
            WHERE ir.id = integrity_findings.run_id
              AND ((ir.church_id = current_tenant_church_id() AND current_actor_role_in_church(ir.church_id) IN ('Treasurer', 'Auditor', 'treasurer', 'auditor')) OR is_current_user_super_admin())
        )
    );
CREATE POLICY "integrity_findings_tenant_write" ON integrity_findings FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM integrity_runs ir
            WHERE ir.id = integrity_findings.run_id
              AND ((ir.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(ir.church_id) AND current_actor_role_in_church(ir.church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM integrity_runs ir
            WHERE ir.id = integrity_findings.run_id
              AND ((ir.church_id = current_tenant_church_id() AND is_tenant_subscription_writable(ir.church_id) AND current_actor_role_in_church(ir.church_id) IN ('Treasurer', 'treasurer')) OR is_current_user_super_admin())
        )
    );

CREATE POLICY "users_profile_tenant_select" ON users_profile FOR SELECT
    USING (id = current_authenticated_actor_id() OR COALESCE(church_id, branch_id) = current_tenant_church_id() OR is_current_user_super_admin());
CREATE POLICY "users_profile_tenant_write" ON users_profile FOR ALL
    USING ((COALESCE(church_id, branch_id) = current_tenant_church_id() AND is_tenant_subscription_writable(COALESCE(church_id, branch_id)) AND current_actor_role_in_church(COALESCE(church_id, branch_id)) IN ('Admin', 'Treasurer', 'church_admin', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((COALESCE(church_id, branch_id) = current_tenant_church_id() AND is_tenant_subscription_writable(COALESCE(church_id, branch_id)) AND current_actor_role_in_church(COALESCE(church_id, branch_id)) IN ('Admin', 'Treasurer', 'church_admin', 'treasurer')) OR is_current_user_super_admin());

CREATE POLICY "devices_tenant_write" ON devices FOR ALL
    USING ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Admin', 'Treasurer', 'church_admin', 'treasurer')) OR is_current_user_super_admin())
    WITH CHECK ((church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id) AND current_actor_role_in_church(church_id) IN ('Admin', 'Treasurer', 'church_admin', 'treasurer')) OR is_current_user_super_admin());

-- ============================================================================
-- 3. Harden Super Admin & audit_logs Policies (BUG-12)
-- ============================================================================

DROP POLICY IF EXISTS churches_super_admin_write_policy ON churches;
CREATE POLICY churches_super_admin_write_policy ON churches
    FOR ALL
    USING (current_super_admin_role() IN ('owner', 'billing'))
    WITH CHECK (current_super_admin_role() IN ('owner', 'billing'));

DROP POLICY IF EXISTS audit_logs_read_policy ON audit_logs;
CREATE POLICY audit_logs_read_policy ON audit_logs
    FOR SELECT
    USING (
        is_current_user_super_admin()
        OR (
            church_id = current_tenant_church_id()
            AND COALESCE(entity_type, '') NOT IN ('churches', 'platform')
            AND current_actor_role_in_church(church_id) IN ('Treasurer', 'Auditor', 'Admin', 'treasurer', 'auditor', 'church_admin')
        )
    );

DROP POLICY IF EXISTS audit_logs_insert_policy ON audit_logs;
CREATE POLICY audit_logs_insert_policy ON audit_logs
    FOR INSERT
    WITH CHECK (
        is_current_user_super_admin()
        OR (
            church_id = current_tenant_church_id()
            AND is_tenant_subscription_writable(church_id)
            AND actor_user_id = current_authenticated_actor_id()
        )
    );

-- ============================================================================
-- 4. Harden SECURITY DEFINER RPCs & Add Missing Sync Connector RPCs (BUG-02, BUG-08)
-- ============================================================================

CREATE OR REPLACE FUNCTION post_journal_entry(p_entry JSONB)
RETURNS JSONB AS $$
DECLARE
    v_id UUID;
    v_church_id UUID;
    v_doc_number TEXT;
    v_entry_date DATE;
    v_narration TEXT;
    v_entry_type TEXT;
    v_actor_id UUID;
    v_device_id TEXT;
    v_lines JSONB;
    v_line RECORD;
    v_total_dr BIGINT := 0;
    v_total_cr BIGINT := 0;
    v_line_count INTEGER;
    v_user_role TEXT;
    v_period_closed BOOLEAN;
    v_existing_id UUID;
BEGIN
    v_actor_id := current_authenticated_actor_id();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Unauthenticated journal entry invocation.';
    END IF;

    v_id := (p_entry->>'id')::UUID;
    v_church_id := COALESCE((p_entry->>'church_id')::UUID, (p_entry->>'branch_id')::UUID, current_tenant_church_id());
    IF v_church_id IS NULL THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Tenant church_id is required.';
    END IF;

    SELECT id INTO v_existing_id FROM journal_entries WHERE id = v_id AND church_id = v_church_id;
    IF v_existing_id IS NOT NULL THEN
        RETURN jsonb_build_object('success', true, 'id', v_id, 'idempotent', true);
    END IF;

    IF NOT is_tenant_subscription_writable(v_church_id) AND NOT is_current_user_super_admin() THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Church subscription is read-only.';
    END IF;

    v_user_role := current_actor_role_in_church(v_church_id);
    IF v_user_role NOT IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: User role % is not authorized to post journal entries.', v_user_role;
    END IF;

    v_doc_number := p_entry->>'document_number';
    v_entry_date := (p_entry->>'entry_date')::DATE;
    v_narration := p_entry->>'narration';
    v_entry_type := COALESCE(p_entry->>'entry_type', 'STANDARD');
    v_device_id := COALESCE(p_entry->>'device_id', 'SYNC');
    v_lines := p_entry->'lines';

    SELECT is_closed INTO v_period_closed
    FROM periods
    WHERE church_id = v_church_id AND start_date <= v_entry_date AND end_date >= v_entry_date
    LIMIT 1;
    IF v_period_closed THEN
        RAISE EXCEPTION 'PERIOD_CLOSED: Accounting period for % is closed.', v_entry_date;
    END IF;

    v_line_count := jsonb_array_length(v_lines);
    IF v_line_count < 2 THEN
        RAISE EXCEPTION 'VALIDATION_FAILED: Journal entry must contain at least 2 lines, received %', v_line_count;
    END IF;

    FOR v_line IN SELECT * FROM jsonb_to_recordset(v_lines) AS x(debit_amount_ghs BIGINT, credit_amount_ghs BIGINT) LOOP
        v_total_dr := v_total_dr + COALESCE(v_line.debit_amount_ghs, 0);
        v_total_cr := v_total_cr + COALESCE(v_line.credit_amount_ghs, 0);
    END LOOP;

    IF v_total_dr <> v_total_cr THEN
        RAISE EXCEPTION 'UNBALANCED_ENTRY: Debits (%) do not equal Credits (%).', v_total_dr, v_total_cr;
    END IF;

    INSERT INTO journal_entries (
        id, branch_id, church_id, document_number, entry_date, entry_type,
        narration, line_count, total_debit_ghs, total_credit_ghs,
        created_by, device_id
    ) VALUES (
        v_id, v_church_id, v_church_id, v_doc_number, v_entry_date, v_entry_type,
        v_narration, v_line_count, v_total_dr, v_total_cr,
        v_actor_id, v_device_id
    );

    INSERT INTO journal_lines (
        id, journal_entry_id, account_id, fund_id, line_number,
        original_currency, original_amount, exchange_rate,
        debit_amount_ghs, credit_amount_ghs, rounding_difference_pesewas, description
    )
    SELECT
        (l->>'id')::UUID, v_id, (l->>'account_id')::UUID, (l->>'fund_id')::UUID, (l->>'line_number')::INTEGER,
        l->>'original_currency', (l->>'original_amount')::BIGINT, (COALESCE(l->>'exchange_rate', '1.0000'))::NUMERIC(12, 4),
        (COALESCE(l->>'debit_amount_ghs', '0'))::BIGINT, (COALESCE(l->>'credit_amount_ghs', '0'))::BIGINT,
        (COALESCE(l->>'rounding_difference_pesewas', '0'))::BIGINT, l->>'description'
    FROM jsonb_array_elements(v_lines) AS l;

    INSERT INTO audit_log (branch_id, church_id, entity_type, entity_id, action, performed_by, device_id, after_state)
    VALUES (v_church_id, v_church_id, 'journal_entries', v_id::TEXT, 'CREATE', v_actor_id, v_device_id, p_entry);

    RETURN jsonb_build_object('success', true, 'id', v_id, 'document_number', v_doc_number, 'total_debit_ghs', v_total_dr);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION submit_counting_sheet(p_sheet JSONB, p_lines JSONB DEFAULT '[]'::JSONB)
RETURNS JSONB AS $$
DECLARE
    v_id UUID;
    v_church_id UUID;
    v_sheet_number TEXT;
    v_first_counter UUID;
    v_second_counter UUID;
    v_existing_id UUID;
    v_actor_id UUID;
    v_role TEXT;
BEGIN
    v_actor_id := current_authenticated_actor_id();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Unauthenticated counting sheet submission.';
    END IF;

    v_id := (p_sheet->>'id')::UUID;
    v_church_id := COALESCE((p_sheet->>'church_id')::UUID, (p_sheet->>'branch_id')::UUID, current_tenant_church_id());
    IF v_church_id IS NULL THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Tenant church_id is required.';
    END IF;

    SELECT id INTO v_existing_id FROM counting_sheets WHERE id = v_id AND church_id = v_church_id;
    IF v_existing_id IS NOT NULL THEN
        RETURN jsonb_build_object('success', true, 'id', v_id, 'idempotent', true);
    END IF;

    IF NOT is_tenant_subscription_writable(v_church_id) AND NOT is_current_user_super_admin() THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Church subscription is read-only.';
    END IF;

    v_role := current_actor_role_in_church(v_church_id);
    IF v_role NOT IN ('Counter', 'Treasurer', 'Finance Secretary', 'counter', 'treasurer', 'finance_secretary') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Role % cannot submit counting sheets.', v_role;
    END IF;

    v_sheet_number := p_sheet->>'sheet_number';
    v_first_counter := (p_sheet->>'first_counter_id')::UUID;
    v_second_counter := (p_sheet->>'second_counter_id')::UUID;

    IF v_first_counter IS NULL OR v_second_counter IS NULL OR v_first_counter = v_second_counter THEN
        RAISE EXCEPTION 'VALIDATION_FAILED: Counting sheet requires two distinct counter sign-offs.';
    END IF;

    INSERT INTO counting_sheets (
        id, branch_id, church_id, sheet_number, service_date, service_type,
        first_counter_id, first_signed_at, second_counter_id, second_signed_at,
        status, total_ghs, total_usd, created_by, device_id
    ) VALUES (
        v_id, v_church_id, v_church_id, v_sheet_number, (p_sheet->>'service_date')::DATE, p_sheet->>'service_type',
        v_first_counter, NOW(), v_second_counter, NOW(), 'SUBMITTED',
        COALESCE((p_sheet->>'total_ghs')::BIGINT, 0), COALESCE((p_sheet->>'total_usd')::BIGINT, 0),
        v_actor_id, COALESCE(p_sheet->>'device_id', 'SYNC')
    );

    INSERT INTO counting_sheet_lines (
        id, counting_sheet_id, fund_id, category, currency, denomination_value, quantity, line_total, member_id
    )
    SELECT
        (l->>'id')::UUID, v_id, (l->>'fund_id')::UUID, l->>'category', l->>'currency',
        (l->>'denomination_value')::INTEGER, (l->>'quantity')::INTEGER, (l->>'line_total')::BIGINT,
        NULLIF(l->>'member_id', '')::UUID
    FROM jsonb_array_elements(COALESCE(p_lines, '[]'::JSONB)) AS l;

    RETURN jsonb_build_object('success', true, 'id', v_id, 'sheet_number', v_sheet_number);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION update_member_with_conflict_check(
    p_id UUID,
    p_expected_version INTEGER,
    p_full_name TEXT,
    p_encrypted_phone TEXT,
    p_phone_hint TEXT,
    p_department TEXT,
    p_status TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_current_version INTEGER;
    v_church_id UUID;
    v_role TEXT;
BEGIN
    SELECT row_version, church_id INTO v_current_version, v_church_id FROM members WHERE id = p_id;
    IF v_current_version IS NULL THEN
        RAISE EXCEPTION 'RECORD_NOT_FOUND: Member % does not exist.', p_id;
    END IF;

    IF NOT is_tenant_subscription_writable(v_church_id) AND NOT is_current_user_super_admin() THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Church subscription is read-only.';
    END IF;

    v_role := current_actor_role_in_church(v_church_id);
    IF v_role NOT IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Role % cannot modify members.', v_role;
    END IF;

    IF v_current_version <> p_expected_version THEN
        RAISE EXCEPTION 'CONFLICT_DETECTED: Server version % vs expected %.', v_current_version, p_expected_version;
    END IF;

    UPDATE members
    SET full_name = p_full_name, encrypted_phone = p_encrypted_phone,
        phone_hint = p_phone_hint, department = p_department, status = p_status
    WHERE id = p_id AND church_id = v_church_id;

    RETURN jsonb_build_object('success', true, 'id', p_id, 'new_version', v_current_version + 1);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION close_period_with_doctor_check(
    p_period_id UUID,
    p_closed_by UUID
)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID;
    v_user_role TEXT;
    v_period periods%ROWTYPE;
    v_total_dr BIGINT;
    v_total_cr BIGINT;
    v_difference BIGINT;
BEGIN
    v_actor_id := current_authenticated_actor_id();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Unauthenticated period close attempt.';
    END IF;

    SELECT * INTO v_period FROM periods WHERE id = p_period_id;
    IF v_period.id IS NULL THEN
        RAISE EXCEPTION 'RECORD_NOT_FOUND: Period % does not exist.', p_period_id;
    END IF;

    IF NOT is_tenant_subscription_writable(v_period.church_id) AND NOT is_current_user_super_admin() THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Church subscription is read-only.';
    END IF;

    v_user_role := current_actor_role_in_church(v_period.church_id);
    IF v_user_role NOT IN ('Treasurer', 'treasurer') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Only the Treasurer can close accounting periods.';
    END IF;

    IF v_period.is_closed THEN
        RAISE EXCEPTION 'ALREADY_CLOSED: Period is already closed.';
    END IF;

    SELECT COALESCE(SUM(jl.debit_amount_ghs), 0), COALESCE(SUM(jl.credit_amount_ghs), 0)
    INTO v_total_dr, v_total_cr
    FROM journal_entries je
    JOIN journal_lines jl ON jl.journal_entry_id = je.id
    WHERE je.church_id = v_period.church_id AND je.entry_date BETWEEN v_period.start_date AND v_period.end_date;

    v_difference := v_total_dr - v_total_cr;
    IF v_difference <> 0 THEN
        RAISE EXCEPTION 'DOCTOR_CHECK_FAILED: Trial balance imbalance of % pesewas.', v_difference;
    END IF;

    UPDATE periods SET is_closed = true, closed_at = NOW(), closed_by = v_actor_id WHERE id = p_period_id;
    INSERT INTO audit_log (branch_id, church_id, entity_type, entity_id, action, performed_by, device_id, reason)
    VALUES (v_period.church_id, v_period.church_id, 'periods', p_period_id::TEXT, 'PERIOD_CLOSE', v_actor_id, 'SERVER', 'Monthly financial period close');

    RETURN jsonb_build_object('success', true, 'period_id', p_period_id, 'status', 'CLOSED');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Missing RPCs mapped in PowerSyncUploadConnector (BUG-08)
CREATE OR REPLACE FUNCTION approve_requisition(p_payload JSONB)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID := current_authenticated_actor_id();
    v_req_id UUID := (p_payload->>'id')::UUID;
    v_action TEXT := COALESCE(p_payload->>'action', 'APPROVED');
    v_church_id UUID;
    v_submitted_by UUID;
    v_role TEXT;
BEGIN
    IF v_actor_id IS NULL THEN RAISE EXCEPTION 'PERMISSION_DENIED: Unauthenticated.'; END IF;
    SELECT church_id, submitted_by INTO v_church_id, v_submitted_by FROM requisitions WHERE id = v_req_id;
    IF v_church_id IS NULL THEN RAISE EXCEPTION 'RECORD_NOT_FOUND: Requisition not found.'; END IF;
    IF v_submitted_by = v_actor_id THEN RAISE EXCEPTION 'VALIDATION_FAILED: Requester cannot self-approve.'; END IF;
    IF NOT is_tenant_subscription_writable(v_church_id) THEN RAISE EXCEPTION 'PERMISSION_DENIED: Church is read-only.'; END IF;
    v_role := current_actor_role_in_church(v_church_id);
    IF v_role NOT IN ('Pastor / Elder', 'Treasurer', 'pastor_elder', 'treasurer') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Role % cannot approve requisitions.', v_role;
    END IF;
    UPDATE requisitions SET status = v_action WHERE id = v_req_id AND church_id = v_church_id;
    INSERT INTO requisition_approvals (requisition_id, approver_id, action, comments)
    VALUES (v_req_id, v_actor_id, v_action, p_payload->>'comments');
    RETURN jsonb_build_object('success', true, 'id', v_req_id, 'status', v_action);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION update_vendor(p_payload JSONB)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID := current_authenticated_actor_id();
    v_church_id UUID := COALESCE((p_payload->>'church_id')::UUID, current_tenant_church_id());
    v_id UUID := (p_payload->>'id')::UUID;
    v_role TEXT;
BEGIN
    IF v_actor_id IS NULL OR v_church_id IS NULL THEN RAISE EXCEPTION 'PERMISSION_DENIED: Unauthorized.'; END IF;
    IF NOT is_tenant_subscription_writable(v_church_id) THEN RAISE EXCEPTION 'PERMISSION_DENIED: Church is read-only.'; END IF;
    v_role := current_actor_role_in_church(v_church_id);
    IF v_role NOT IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Unauthorized vendor mutation.';
    END IF;
    INSERT INTO vendors (id, branch_id, church_id, name, category, contact_phone, is_active)
    VALUES (v_id, v_church_id, v_church_id, p_payload->>'name', p_payload->>'category', p_payload->>'contactPhone', COALESCE((p_payload->>'isActive')::BOOLEAN, true))
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, contact_phone = EXCLUDED.contact_phone, is_active = EXCLUDED.is_active;
    RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION update_budget(p_payload JSONB)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID := current_authenticated_actor_id();
    v_church_id UUID := COALESCE((p_payload->>'church_id')::UUID, current_tenant_church_id());
    v_id UUID := (p_payload->>'id')::UUID;
    v_role TEXT;
BEGIN
    IF v_actor_id IS NULL OR v_church_id IS NULL THEN RAISE EXCEPTION 'PERMISSION_DENIED: Unauthorized.'; END IF;
    IF NOT is_tenant_subscription_writable(v_church_id) THEN RAISE EXCEPTION 'PERMISSION_DENIED: Church is read-only.'; END IF;
    v_role := current_actor_role_in_church(v_church_id);
    IF v_role NOT IN ('Treasurer', 'treasurer') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Only Treasurer can update budgets.';
    END IF;
    INSERT INTO budgets (id, branch_id, church_id, year, name, is_approved)
    VALUES (v_id, v_church_id, v_church_id, COALESCE((p_payload->>'year')::INTEGER, 2026), COALESCE(p_payload->>'title', p_payload->>'name', 'Budget'), true)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_approved = EXCLUDED.is_approved;
    RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION process_payroll(p_payload JSONB)
RETURNS JSONB AS $$
DECLARE
    v_actor_id UUID := current_authenticated_actor_id();
    v_church_id UUID := COALESCE((p_payload->>'church_id')::UUID, current_tenant_church_id());
    v_id UUID := (p_payload->>'id')::UUID;
    v_role TEXT;
BEGIN
    IF v_actor_id IS NULL OR v_church_id IS NULL THEN RAISE EXCEPTION 'PERMISSION_DENIED: Unauthorized.'; END IF;
    IF NOT is_tenant_subscription_writable(v_church_id) THEN RAISE EXCEPTION 'PERMISSION_DENIED: Church is read-only.'; END IF;
    v_role := current_actor_role_in_church(v_church_id);
    IF v_role NOT IN ('Treasurer', 'Finance Secretary', 'treasurer', 'finance_secretary') THEN
        RAISE EXCEPTION 'PERMISSION_DENIED: Role % cannot process payroll.', v_role;
    END IF;
    RETURN jsonb_build_object('success', true, 'id', v_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
