-- Migration 20261113000000: Offerings Sub-Ledger (General Offering & Seed Faith)

-- 1. Seed Income GL Account 4025: Seed Faith Offerings
INSERT INTO accounts (id, branch_id, code, name, type, currency, is_bank_or_cash) VALUES
    ('20000000-0000-0000-0000-000000004025', '00000000-0000-0000-0000-000000000001', '4025', 'Seed Faith Offerings', 'Income', 'GHS', false)
ON CONFLICT (branch_id, code) DO NOTHING;

-- 2. Offerings Table (Aggregate Service & Direct Offerings: General Offering & Seed Faith)
CREATE TABLE IF NOT EXISTS offerings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    branch_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001' REFERENCES branches(id),
    counting_sheet_id UUID REFERENCES counting_sheets(id) ON DELETE SET NULL,
    sheet_number TEXT,
    offering_type TEXT NOT NULL CHECK (offering_type IN ('GENERAL_OFFERING', 'SEED_FAITH')),
    service_type TEXT NOT NULL,
    record_date DATE NOT NULL,
    fund_id UUID NOT NULL REFERENCES funds(id),
    account_id UUID NOT NULL REFERENCES accounts(id),
    amount BIGINT NOT NULL,
    currency TEXT NOT NULL CHECK (currency IN ('GHS', 'USD')),
    exchange_rate NUMERIC(12, 4) DEFAULT 1.0000,
    method TEXT NOT NULL CHECK (method IN ('COUNTED_CASH', 'CASH', 'MOMO', 'BANK_TRANSFER', 'CHEQUE')),
    source TEXT NOT NULL CHECK (source IN ('COUNTING_SHEET', 'DIRECT_ENTRY')),
    reference TEXT,
    journal_entry_id UUID REFERENCES journal_entries(id),
    cash_account_id TEXT,
    notes TEXT,
    recorded_by TEXT NOT NULL,
    is_reversal BOOLEAN NOT NULL DEFAULT false,
    reversal_of_id UUID REFERENCES offerings(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_offerings_record_date ON offerings(record_date);
CREATE INDEX IF NOT EXISTS idx_offerings_type ON offerings(offering_type);
CREATE INDEX IF NOT EXISTS idx_offerings_sheet ON offerings(counting_sheet_id);

ALTER TABLE offerings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "View offerings summaries" ON offerings;
CREATE POLICY "View offerings summaries" ON offerings
    FOR SELECT USING (
        (get_current_user_profile()).role IN ('Counter', 'Treasurer', 'Finance Secretary', 'Pastor / Elder', 'Auditor')
    );

DROP POLICY IF EXISTS "Record offerings" ON offerings;
CREATE POLICY "Record offerings" ON offerings
    FOR INSERT WITH CHECK (
        (get_current_user_profile()).role IN ('Treasurer', 'Finance Secretary', 'Counter')
    );
