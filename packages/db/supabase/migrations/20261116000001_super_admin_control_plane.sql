-- Migration 20261116000001: Super Admin SaaS Control Plane & Revenue Integrity
-- Backward-compatible, additive migration. Never drops or rewrites existing data.

-- ============================================================================
-- 1. Extend churches with lifecycle, contact, grace period & activity metadata
-- ============================================================================

ALTER TABLE churches
    DROP CONSTRAINT IF EXISTS churches_subscription_status_check;

ALTER TABLE churches
    ADD CONSTRAINT churches_subscription_status_check
    CHECK (subscription_status IN ('active', 'past_due', 'suspended', 'archived'));

ALTER TABLE churches
    ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS archived_reason TEXT,
    ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
    ADD COLUMN IF NOT EXISTS grace_period_days INTEGER NOT NULL DEFAULT 7,
    ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS primary_contact_name TEXT,
    ADD COLUMN IF NOT EXISTS primary_contact_email TEXT,
    ADD COLUMN IF NOT EXISTS primary_contact_phone TEXT,
    ADD COLUMN IF NOT EXISTS officers_count INTEGER NOT NULL DEFAULT 4;

-- Super Admin role granularity on users_profile (Owner, Billing, Support)
ALTER TABLE users_profile
    ADD COLUMN IF NOT EXISTS super_admin_role TEXT
        CHECK (super_admin_role IS NULL OR super_admin_role IN ('owner', 'billing', 'support'));

-- ============================================================================
-- 2. Subscription Payments (Idempotent, stored in integer pesewas)
-- ============================================================================

CREATE TABLE IF NOT EXISTS subscription_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL UNIQUE,
    amount_pesewas BIGINT NOT NULL CHECK (amount_pesewas >= 0),
    currency TEXT NOT NULL DEFAULT 'GHS' CHECK (currency = 'GHS'),
    period_months INTEGER NOT NULL CHECK (period_months > 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('momo', 'bank_transfer', 'cheque', 'cash', 'waived')),
    payment_reference TEXT,
    payment_date DATE NOT NULL,
    previous_expires_at TIMESTAMPTZ,
    new_expires_at TIMESTAMPTZ NOT NULL,
    notes TEXT,
    recorded_by UUID NOT NULL,
    recorded_by_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_church ON subscription_payments(church_id, payment_date DESC);

-- ============================================================================
-- 3. Internal Support Notes, Platform Settings, Reminders & Announcements
-- ============================================================================

CREATE TABLE IF NOT EXISTS church_support_notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
    author_user_id UUID NOT NULL,
    author_name TEXT NOT NULL,
    note_body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_church_support_notes_church ON church_support_notes(church_id, created_at DESC);

CREATE TABLE IF NOT EXISTS platform_settings (
    id TEXT PRIMARY KEY DEFAULT 'default',
    single_assembly_monthly_pesewas BIGINT NOT NULL DEFAULT 25000,
    multi_branch_monthly_pesewas BIGINT NOT NULL DEFAULT 18000,
    trial_days INTEGER NOT NULL DEFAULT 14,
    grace_period_days INTEGER NOT NULL DEFAULT 7,
    reminder_offsets_days INTEGER[] NOT NULL DEFAULT ARRAY[30, 14, 7],
    updated_by UUID,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS platform_announcements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    target_church_id UUID REFERENCES churches(id) ON DELETE CASCADE, -- NULL = All churches
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS renewal_reminders_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    church_id UUID NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
    offset_days INTEGER NOT NULL,
    channel TEXT NOT NULL DEFAULT 'manual',
    recipient TEXT,
    message_preview TEXT NOT NULL,
    sent_by UUID NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. Append-Only Audit Logs Enforcement & Metadata
-- ============================================================================

ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS reason TEXT,
    ADD COLUMN IF NOT EXISTS before_state JSONB,
    ADD COLUMN IF NOT EXISTS after_state JSONB,
    ADD COLUMN IF NOT EXISTS ip_address TEXT,
    ADD COLUMN IF NOT EXISTS user_agent TEXT,
    ADD COLUMN IF NOT EXISTS second_approver TEXT;

CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is strictly append-only; updates and deletes are prohibited.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_audit_logs_mutation();

-- ============================================================================
-- 5. Server-Side RLS for Super Admin Control Plane Tables
-- ============================================================================

ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE church_support_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE renewal_reminders_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION current_super_admin_role()
RETURNS TEXT AS $$
DECLARE
    sa_role TEXT;
BEGIN
    SELECT COALESCE(super_admin_role, 'owner') INTO sa_role
    FROM users_profile
    WHERE (id = auth.uid() OR id = NULLIF(current_setting('app.current_user_id', true), '')::UUID)
      AND is_super_admin = true
      AND is_active = true
    LIMIT 1;
    RETURN sa_role;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Billing & Owner can record/view payments
CREATE POLICY sa_payments_read ON subscription_payments
    FOR SELECT USING (is_current_user_super_admin());

CREATE POLICY sa_payments_write ON subscription_payments
    FOR INSERT WITH CHECK (current_super_admin_role() IN ('owner', 'billing'));

-- Support notes readable & writable by any active Super Admin
CREATE POLICY sa_notes_read ON church_support_notes
    FOR SELECT USING (is_current_user_super_admin());

CREATE POLICY sa_notes_write ON church_support_notes
    FOR INSERT WITH CHECK (is_current_user_super_admin());

-- Platform settings: Super Admin read, Owner/Billing update
CREATE POLICY sa_settings_read ON platform_settings
    FOR SELECT USING (is_current_user_super_admin());

CREATE POLICY sa_settings_write ON platform_settings
    FOR ALL USING (current_super_admin_role() IN ('owner', 'billing'))
    WITH CHECK (current_super_admin_role() IN ('owner', 'billing'));

-- Announcements: Churches can read announcements targeting them or all
CREATE POLICY announcements_read ON platform_announcements
    FOR SELECT USING (
        target_church_id IS NULL
        OR target_church_id = current_tenant_church_id()
        OR is_current_user_super_admin()
    );

CREATE POLICY sa_announcements_write ON platform_announcements
    FOR ALL USING (current_super_admin_role() = 'owner')
    WITH CHECK (current_super_admin_role() = 'owner');

CREATE POLICY sa_reminders_all ON renewal_reminders_log
    FOR ALL USING (is_current_user_super_admin())
    WITH CHECK (current_super_admin_role() IN ('owner', 'billing'));
