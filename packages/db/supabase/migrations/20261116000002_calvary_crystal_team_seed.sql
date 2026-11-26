-- ============================================================================
-- Migration: 20261116000002_calvary_crystal_team_seed.sql
-- Purpose: Add team assignment support to church_memberships and users_profile
--          for Calvary Crystal Church role governance.
-- Backward-compatible, idempotent.
-- ============================================================================

ALTER TABLE public.church_memberships
  ADD COLUMN IF NOT EXISTS team TEXT NOT NULL DEFAULT 'General Team';

ALTER TABLE public.users_profile
  ADD COLUMN IF NOT EXISTS team TEXT;

COMMENT ON COLUMN public.church_memberships.team IS
  'Logical church team assigned by Chief Accountant / Admin (e.g., Counting Team, Finance & Accounting, Administration & Voucher Prep, Executive Leadership).';
