-- Migration 20261126000000: Server-Side Super Admin Access Guard & Church Registration Password Validation
-- Enforces:
-- 1. Server-side authentication + is_super_admin check for all platform admin RPCs (never relies on hidden UI links).
-- 2. Server-side validation of public church registration admin passwords (>= 12 chars + matching confirmation).

CREATE OR REPLACE FUNCTION assert_super_admin_access()
RETURNS BOOLEAN AS $$
DECLARE
    v_actor_id UUID;
BEGIN
    v_actor_id := current_authenticated_actor_id();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required for Super Admin access.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT is_current_user_super_admin() THEN
        RAISE EXCEPTION 'Forbidden: Super Admin role required.'
            USING ERRCODE = '42501';
    END IF;

    RETURN true;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

REVOKE ALL ON FUNCTION assert_super_admin_access() FROM PUBLIC;
REVOKE ALL ON FUNCTION assert_super_admin_access() FROM anon;
GRANT EXECUTE ON FUNCTION assert_super_admin_access() TO authenticated;

CREATE OR REPLACE FUNCTION list_platform_churches_admin()
RETURNS TABLE (
    id UUID,
    name TEXT,
    slug TEXT,
    subscription_tier TEXT,
    subscription_status TEXT,
    subscription_expires_at TIMESTAMPTZ,
    is_archived BOOLEAN
) AS $$
BEGIN
    PERFORM assert_super_admin_access();

    RETURN QUERY
    SELECT
        c.id,
        c.name,
        c.slug,
        c.subscription_tier,
        c.subscription_status,
        c.subscription_expires_at,
        COALESCE(c.is_archived, false) AS is_archived
    FROM churches c
    ORDER BY c.name ASC;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

REVOKE ALL ON FUNCTION list_platform_churches_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION list_platform_churches_admin() FROM anon;
GRANT EXECUTE ON FUNCTION list_platform_churches_admin() TO authenticated;

CREATE OR REPLACE FUNCTION validate_church_registration_payload(
    p_church_name TEXT,
    p_slug TEXT,
    p_admin_email TEXT,
    p_admin_password TEXT,
    p_confirm_password TEXT
)
RETURNS JSONB AS $$
BEGIN
    IF p_church_name IS NULL OR length(trim(p_church_name)) < 2 THEN
        RAISE EXCEPTION 'Church name is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_slug IS NULL OR length(trim(p_slug)) < 2 THEN
        RAISE EXCEPTION 'Church web address is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_admin_email IS NULL OR trim(p_admin_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'A valid administrator email address is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_admin_password IS NULL OR length(p_admin_password) < 12 THEN
        RAISE EXCEPTION 'Administrator password must be at least 12 characters long.'
            USING ERRCODE = '22023';
    END IF;

    IF p_confirm_password IS NULL OR p_admin_password <> p_confirm_password THEN
        RAISE EXCEPTION 'Administrator password confirmation does not match.'
            USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object(
        'valid', true,
        'slug', lower(trim(p_slug))
    );
END;
$$ LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER;

REVOKE ALL ON FUNCTION validate_church_registration_payload(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION validate_church_registration_payload(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
