-- 002_v2_hardening.sql
-- Hardening migration for ValueAnchor v2:
--   - profiles.default_booking_url
--   - proposals.valid_until
--   - auth.users AFTER INSERT trigger to provision default profile rows
--   - atomic increment_proposal_view RPC function

-- 1. Schema additions

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS default_booking_url TEXT
    CHECK (default_booking_url IS NULL OR default_booking_url ~ '^https://');

ALTER TABLE public.proposals
    ADD COLUMN IF NOT EXISTS valid_until DATE;

-- 2. Auto-provision profile row on auth.users signup

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        email,
        agency_name,
        default_hourly_rate,
        default_currency,
        is_pro
    )
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        NULL,
        150.00,
        'USD',
        false
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- 3. Atomic view counter & sent -> viewed state transition

CREATE OR REPLACE FUNCTION public.increment_proposal_view(p_proposal_id UUID)
RETURNS SETOF public.proposals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    UPDATE public.proposals
    SET
        view_count = view_count + 1,
        last_viewed_at = now(),
        status = CASE WHEN status = 'sent' THEN 'viewed' ELSE status END
    WHERE id = p_proposal_id
    RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_proposal_view(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_proposal_view(UUID) TO service_role;
