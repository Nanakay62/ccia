-- Migration 20261116000000: Multi-Tenant White-Label SaaS Refactor
-- Adds churches, church_memberships, audit_logs, offering_categories,
-- counting_sheet_items, denomination_breakdowns, white-label branding fields,
-- payment channel splits, voucher approval columns, tenant composite indexes,
-- and three-layer RLS isolation + subscription write-lock enforcement.

-- ============================================================================
-- 1. Core Multi-Tenant & White-Label Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS churches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    parent_church_id UUID REFERENCES churches(id) ON DELETE SET NULL,
    subscription_status TEXT NOT NULL DEFAULT 'active'
        CHECK (subscription_status IN ('active', 'past_due', 'suspended')),
    subscription_tier TEXT NOT NULL DEFAULT 'single_assembly'
        CHECK (subscription_tier IN ('single_assembly', 'multi_branch')),
    subscription_expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '1 year'),
    logo_url TEXT,
    primary_color TEXT NOT NULL DEFAULT '#1E3A8A',
    report_header_text TEXT,
    currency TEXT NOT NULL DEFAULT 'GHS',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default primary tenant matching legacy Accra Central branch ID
INSERT INTO churches (
    id, name, short_name, slug, parent_church_id,
    subscription_status, subscription_tier, subscription_expires_at,
    primary_color, report_header_text, currency
) VALUES (
    '00000000-0000-0000-0000-000000000001',
    'Calvary Crystal Church',
    'Calvary Crystal',
    'calvary-crystal',
    NULL,
    'active',
    'single_assembly',
    NOW() + INTERVAL '1 year',
    '#1e4620',
    'Ring Road Central, P.O. Box GP 4421, Accra, Ghana | Tel: +233 30 222 3344',
    'GHS'
) ON CONFLICT (id) DO NOTHING;

-- Super Admin flag on users_profile
ALTER TABLE users_profile
    ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id);

UPDATE users_profile
SET church_id = branch_id
WHERE church_id IS NULL;

-- Multi-church membership bridge table (allows overseers/auditors across assemblies)
CREATE TABLE IF NOT EXISTS church_memberships (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN (
        'church_admin', 'treasurer', 'finance_secretary',
        'counter', 'pastor_elder', 'auditor', 'department_head'
    )),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, church_id)
);

-- Cross-tenant / Super Admin & sensitive financial audit log
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_user_id UUID NOT NULL,
    church_id UUID REFERENCES churches(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. Dynamic Offering Categories & Counting Sheet Refactoring
-- ============================================================================

CREATE TABLE IF NOT EXISTS offering_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    is_restricted BOOLEAN NOT NULL DEFAULT false,
    hq_remittance_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00
        CHECK (hq_remittance_percent >= 0 AND hq_remittance_percent <= 100),
    linked_fund_id UUID REFERENCES funds(id),
    linked_account_id UUID REFERENCES accounts(id),
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (church_id, name)
);

-- Seed default categories for the default church
INSERT INTO offering_categories (church_id, name, is_restricted, hq_remittance_percent, is_active, sort_order)
VALUES
    ('00000000-0000-0000-0000-000000000001', 'Tithes', false, 10.00, true, 1),
    ('00000000-0000-0000-0000-000000000001', 'General Offering', false, 0.00, true, 2),
    ('00000000-0000-0000-0000-000000000001', 'Seed Faith', false, 0.00, true, 3),
    ('00000000-0000-0000-0000-000000000001', 'Building Fund', true, 0.00, true, 4),
    ('00000000-0000-0000-0000-000000000001', 'Missions & Outreach', true, 0.00, true, 5)
ON CONFLICT (church_id, name) DO NOTHING;

-- Upgrade counting_sheets
ALTER TABLE counting_sheets
    ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id),
    ADD COLUMN IF NOT EXISTS service_name TEXT,
    ADD COLUMN IF NOT EXISTS total_amount BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS counted_by_user_id UUID REFERENCES users_profile(id),
    ADD COLUMN IF NOT EXISTS verified_by_user_id UUID REFERENCES users_profile(id);

UPDATE counting_sheets
SET church_id = COALESCE(church_id, branch_id),
    service_name = COALESCE(service_name, service_type),
    total_amount = COALESCE(total_amount, total_ghs),
    counted_by_user_id = COALESCE(counted_by_user_id, first_counter_id),
    verified_by_user_id = COALESCE(verified_by_user_id, second_counter_id)
WHERE church_id IS NULL;

ALTER TABLE counting_sheets
    ALTER COLUMN church_id SET NOT NULL;

CREATE TABLE IF NOT EXISTS counting_sheet_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
    counting_sheet_id UUID NOT NULL REFERENCES counting_sheets(id) ON DELETE CASCADE,
    offering_category_id UUID NOT NULL REFERENCES offering_categories(id),
    payment_method TEXT NOT NULL DEFAULT 'cash'
        CHECK (payment_method IN ('cash', 'momo', 'bank_transfer', 'cheque')),
    currency TEXT NOT NULL DEFAULT 'GHS' CHECK (currency IN ('GHS', 'USD')),
    amount BIGINT NOT NULL DEFAULT 0 CHECK (amount >= 0),
    reference TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS denomination_breakdowns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
    counting_sheet_item_id UUID NOT NULL REFERENCES counting_sheet_items(id) ON DELETE CASCADE,
    denomination_value NUMERIC(10, 2) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. Cashbook, Vouchers & Operational Tenant Scoping (church_id)
-- ============================================================================

-- Ensure cashbook_entries exists in migrations if only defined in PowerSync previously
CREATE TABLE IF NOT EXISTS cashbook_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES branches(id),
    church_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES churches(id),
    journal_entry_id UUID REFERENCES journal_entries(id),
    cash_account_id TEXT,
    offering_category_id UUID REFERENCES offering_categories(id),
    expense_category_id UUID REFERENCES accounts(id),
    direction TEXT NOT NULL DEFAULT 'RECEIPT' CHECK (direction IN ('RECEIPT', 'PAYMENT', 'TRANSFER')),
    counterparty TEXT,
    linked_voucher_id UUID REFERENCES vouchers(id),
    linked_counting_sheet_id UUID REFERENCES counting_sheets(id),
    payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'momo', 'bank_transfer', 'cheque')),
    amount BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'GHS',
    entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
    ref_number TEXT,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE cashbook_entries
    ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id),
    ADD COLUMN IF NOT EXISTS offering_category_id UUID REFERENCES offering_categories(id),
    ADD COLUMN IF NOT EXISTS expense_category_id UUID REFERENCES accounts(id),
    ADD COLUMN IF NOT EXISTS entry_date DATE DEFAULT CURRENT_DATE;

UPDATE cashbook_entries SET church_id = branch_id WHERE church_id IS NULL;
ALTER TABLE cashbook_entries ALTER COLUMN church_id SET NOT NULL;

-- Voucher Approval Workflow & Receipt Attachments
ALTER TABLE vouchers
    ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id),
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved'
        CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
    ADD COLUMN IF NOT EXISTS receipt_image_url TEXT,
    ADD COLUMN IF NOT EXISTS prepared_by_user_id UUID REFERENCES users_profile(id),
    ADD COLUMN IF NOT EXISTS approved_by_user_id UUID REFERENCES users_profile(id);

UPDATE vouchers
SET church_id = COALESCE(church_id, branch_id),
    prepared_by_user_id = COALESCE(prepared_by_user_id, prepared_by),
    approved_by_user_id = COALESCE(approved_by_user_id, authorized_by)
WHERE church_id IS NULL;
ALTER TABLE vouchers ALTER COLUMN church_id SET NOT NULL;

-- Add church_id across remaining tenant-scoped tables
DO $$
DECLARE
    tbl TEXT;
    tables_list TEXT[] := ARRAY[
        'funds', 'accounts', 'periods', 'exchange_rates', 'journal_entries',
        'members', 'pledges', 'requisitions', 'vendors', 'budgets',
        'assets', 'staff', 'payroll_runs', 'attachments', 'offerings',
        'devices', 'sync_rejections', 'integrity_runs'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables_list LOOP
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES churches(id);', tbl);
        EXECUTE format('UPDATE %I SET church_id = branch_id WHERE church_id IS NULL;', tbl);
        EXECUTE format('ALTER TABLE %I ALTER COLUMN church_id SET NOT NULL;', tbl);
    END LOOP;
END $$;

-- ============================================================================
-- 4. Composite Tenant Indexes (Leading with church_id)
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_churches_slug ON churches(slug);
CREATE INDEX IF NOT EXISTS idx_churches_parent ON churches(parent_church_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON church_memberships(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_memberships_church ON church_memberships(church_id, role);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_date ON audit_logs(church_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_offering_categories_tenant ON offering_categories(church_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_counting_sheets_tenant_date ON counting_sheets(church_id, service_date);
CREATE INDEX IF NOT EXISTS idx_counting_sheet_items_tenant ON counting_sheet_items(church_id, counting_sheet_id);
CREATE INDEX IF NOT EXISTS idx_denomination_breakdowns_tenant ON denomination_breakdowns(church_id, counting_sheet_item_id);
CREATE INDEX IF NOT EXISTS idx_cashbook_entries_tenant_date ON cashbook_entries(church_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_vouchers_tenant_date ON vouchers(church_id, voucher_date, status);
CREATE INDEX IF NOT EXISTS idx_journal_entries_tenant_date ON journal_entries(church_id, entry_date);
CREATE INDEX IF NOT EXISTS idx_members_tenant ON members(church_id, status);
CREATE INDEX IF NOT EXISTS idx_offerings_tenant_date ON offerings(church_id, record_date);

-- ============================================================================
-- 5. Three-Layer Security: Tenant RLS Isolation & Subscription Guard
-- ============================================================================

CREATE OR REPLACE FUNCTION current_tenant_church_id()
RETURNS UUID AS $$
DECLARE
    claim_val TEXT;
BEGIN
    claim_val := NULLIF(current_setting('app.current_church_id', true), '');
    IF claim_val IS NULL THEN
        claim_val := NULLIF(current_setting('request.jwt.claim.church_id', true), '');
    END IF;
    IF claim_val IS NULL THEN
        RETURN NULL;
    END IF;
    RETURN claim_val::UUID;
EXCEPTION WHEN others THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION is_current_user_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM users_profile
        WHERE (id = auth.uid() OR id = NULLIF(current_setting('app.current_user_id', true), '')::UUID)
          AND is_super_admin = true
          AND is_active = true
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION is_tenant_subscription_writable(target_church_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM churches
        WHERE id = target_church_id
          AND subscription_status = 'active'
          AND subscription_expires_at > NOW()
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Public white-label branding lookup by slug (for /c/[slug] & /api/manifest before login)
CREATE OR REPLACE FUNCTION get_public_church_branding(p_slug TEXT)
RETURNS TABLE (
    id UUID,
    name TEXT,
    short_name TEXT,
    slug TEXT,
    logo_url TEXT,
    primary_color TEXT,
    report_header_text TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT c.id, c.name, c.short_name, c.slug, c.logo_url, c.primary_color, c.report_header_text
    FROM churches c
    WHERE c.slug = p_slug
    LIMIT 1;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Enable RLS on new multi-tenant tables
ALTER TABLE churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE church_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE offering_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE counting_sheet_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE denomination_breakdowns ENABLE ROW LEVEL SECURITY;
ALTER TABLE cashbook_entries ENABLE ROW LEVEL SECURITY;

-- Tenant Isolation Policies (Read anytime, Write only if subscription active & not expired)
DROP POLICY IF EXISTS church_isolation_policy ON cashbook_entries;
CREATE POLICY church_isolation_policy ON cashbook_entries
    FOR SELECT
    USING (church_id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY cashbook_entries_write_policy ON cashbook_entries
    FOR ALL
    USING (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    )
    WITH CHECK (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    );

CREATE POLICY offering_categories_read_policy ON offering_categories
    FOR SELECT
    USING (church_id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY offering_categories_write_policy ON offering_categories
    FOR ALL
    USING (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    )
    WITH CHECK (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    );

CREATE POLICY counting_sheet_items_read_policy ON counting_sheet_items
    FOR SELECT
    USING (church_id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY counting_sheet_items_write_policy ON counting_sheet_items
    FOR ALL
    USING (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    )
    WITH CHECK (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    );

CREATE POLICY denomination_breakdowns_read_policy ON denomination_breakdowns
    FOR SELECT
    USING (church_id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY denomination_breakdowns_write_policy ON denomination_breakdowns
    FOR ALL
    USING (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    )
    WITH CHECK (
        (church_id = current_tenant_church_id() AND is_tenant_subscription_writable(church_id))
        OR is_current_user_super_admin()
    );

CREATE POLICY churches_member_read_policy ON churches
    FOR SELECT
    USING (id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY churches_super_admin_write_policy ON churches
    FOR ALL
    USING (is_current_user_super_admin())
    WITH CHECK (is_current_user_super_admin());

CREATE POLICY memberships_read_policy ON church_memberships
    FOR SELECT
    USING (user_id = auth.uid() OR church_id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY audit_logs_read_policy ON audit_logs
    FOR SELECT
    USING (church_id = current_tenant_church_id() OR is_current_user_super_admin());

CREATE POLICY audit_logs_insert_policy ON audit_logs
    FOR INSERT
    WITH CHECK (church_id = current_tenant_church_id() OR is_current_user_super_admin());
