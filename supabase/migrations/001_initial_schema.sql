-- 001_initial_schema.sql
-- Initial schema for Proposal ROI Builder
-- Strict RLS enabled on all tables. Public proposal reads/accepts go exclusively
-- through the FastAPI backend using the service role key.

-- 1. Tables

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    agency_name TEXT,
    default_hourly_rate NUMERIC(10,2) DEFAULT 150.00,
    default_currency TEXT NOT NULL DEFAULT 'USD' CHECK (default_currency IN ('USD', 'INR', 'EUR')),
    is_pro BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    client_name TEXT NOT NULL,
    client_email TEXT,
    vertical_preset TEXT,
    currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'INR', 'EUR')),
    booking_url TEXT CHECK (booking_url IS NULL OR booking_url ~ '^https://'),
    hide_branding BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'viewed', 'accepted')),
    scenario_mode TEXT NOT NULL DEFAULT 'realistic' CHECK (scenario_mode IN ('conservative', 'realistic', 'optimistic')),
    roi_inputs JSONB NOT NULL,
    roi_outputs JSONB NOT NULL,
    discovery_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    monthly_retainer NUMERIC(10,2) NOT NULL DEFAULT 0,
    faq_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    view_count INT NOT NULL DEFAULT 0,
    last_viewed_at TIMESTAMPTZ,
    accepted_tier_id UUID,
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.proposal_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id UUID NOT NULL REFERENCES public.proposals(id) ON DELETE CASCADE,
    tier_key TEXT NOT NULL CHECK (tier_key IN ('small', 'core', 'full')),
    name TEXT NOT NULL,
    build_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
    is_recommended BOOLEAN NOT NULL DEFAULT false,
    deliverables JSONB NOT NULL DEFAULT '[]'::jsonb,
    scope_boundaries TEXT NOT NULL DEFAULT '',
    revision_cap INT NOT NULL DEFAULT 2,
    year_1_total NUMERIC(10,2) NOT NULL DEFAULT 0,
    roi_multiple NUMERIC(6,2) NOT NULL DEFAULT 0,
    sort_order INT NOT NULL CHECK (sort_order IN (1, 2, 3)),
    UNIQUE (proposal_id, tier_key)
);

ALTER TABLE public.proposals
    ADD CONSTRAINT fk_proposals_accepted_tier
    FOREIGN KEY (accepted_tier_id)
    REFERENCES public.proposal_tiers(id)
    ON DELETE SET NULL;

-- 2. Indexes on WHERE / ORDER BY / lookup columns

CREATE INDEX idx_profiles_email ON public.profiles (email);

CREATE INDEX idx_proposals_owner_id ON public.proposals (owner_id);
CREATE INDEX idx_proposals_slug ON public.proposals (slug);
CREATE INDEX idx_proposals_status ON public.proposals (status);
CREATE INDEX idx_proposals_updated_at_desc ON public.proposals (updated_at DESC);
CREATE INDEX idx_proposals_owner_updated_at_desc ON public.proposals (owner_id, updated_at DESC);
CREATE INDEX idx_proposals_accepted_tier_id ON public.proposals (accepted_tier_id);

CREATE INDEX idx_proposal_tiers_proposal_id ON public.proposal_tiers (proposal_id);
CREATE INDEX idx_proposal_tiers_proposal_sort ON public.proposal_tiers (proposal_id, sort_order);

-- 3. Triggers

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_proposals_set_updated_at
    BEFORE UPDATE ON public.proposals
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_is_pro_client_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.is_pro IS DISTINCT FROM OLD.is_pro THEN
        IF COALESCE(current_setting('request.jwt.claim.role', true), '') IS DISTINCT FROM 'service_role'
           AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
            RAISE EXCEPTION 'Only service role may modify is_pro';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_prevent_is_pro_update
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_is_pro_client_update();

-- 4. Row-Level Security (RLS)

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proposal_tiers ENABLE ROW LEVEL SECURITY;

-- profiles: owner can SELECT own row; owner can UPDATE own row except is_pro
CREATE POLICY profiles_select_own
    ON public.profiles
    FOR SELECT
    TO authenticated
    USING (id = auth.uid());

CREATE POLICY profiles_update_own
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (
        id = auth.uid()
        AND is_pro = (SELECT p.is_pro FROM public.profiles p WHERE p.id = auth.uid())
    );

-- proposals: owner-only CRUD
CREATE POLICY proposals_select_own
    ON public.proposals
    FOR SELECT
    TO authenticated
    USING (owner_id = auth.uid());

CREATE POLICY proposals_insert_own
    ON public.proposals
    FOR INSERT
    TO authenticated
    WITH CHECK (owner_id = auth.uid());

CREATE POLICY proposals_update_own
    ON public.proposals
    FOR UPDATE
    TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

CREATE POLICY proposals_delete_own
    ON public.proposals
    FOR DELETE
    TO authenticated
    USING (owner_id = auth.uid());

-- proposal_tiers: owner-only CRUD via parent proposal ownership
CREATE POLICY proposal_tiers_select_own
    ON public.proposal_tiers
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.proposals p
            WHERE p.id = proposal_tiers.proposal_id
              AND p.owner_id = auth.uid()
        )
    );

CREATE POLICY proposal_tiers_insert_own
    ON public.proposal_tiers
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.proposals p
            WHERE p.id = proposal_tiers.proposal_id
              AND p.owner_id = auth.uid()
        )
    );

CREATE POLICY proposal_tiers_update_own
    ON public.proposal_tiers
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.proposals p
            WHERE p.id = proposal_tiers.proposal_id
              AND p.owner_id = auth.uid()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.proposals p
            WHERE p.id = proposal_tiers.proposal_id
              AND p.owner_id = auth.uid()
        )
    );

CREATE POLICY proposal_tiers_delete_own
    ON public.proposal_tiers
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.proposals p
            WHERE p.id = proposal_tiers.proposal_id
              AND p.owner_id = auth.uid()
        )
    );
