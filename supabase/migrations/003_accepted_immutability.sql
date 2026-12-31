-- 003_accepted_immutability.sql
-- Enforce database-level immutability for accepted proposals and their tiers.
-- Public view tracking (view_count, last_viewed_at) remains allowed on accepted proposals.

-- 1. Lock accepted proposals against commercial/status updates

CREATE OR REPLACE FUNCTION public.prevent_accepted_proposal_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status = 'accepted' THEN
        IF (to_jsonb(NEW) - ARRAY['view_count', 'last_viewed_at', 'updated_at'])
           IS DISTINCT FROM
           (to_jsonb(OLD) - ARRAY['view_count', 'last_viewed_at', 'updated_at']) THEN
            RAISE EXCEPTION 'PROPOSAL_LOCKED_ACCEPTED'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proposals_prevent_accepted_update ON public.proposals;

CREATE TRIGGER trg_proposals_prevent_accepted_update
    BEFORE UPDATE ON public.proposals
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_accepted_proposal_update();

-- 2. Lock tiers belonging to an accepted proposal against update or delete

CREATE OR REPLACE FUNCTION public.prevent_accepted_tier_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_parent_status TEXT;
BEGIN
    SELECT p.status
      INTO v_parent_status
      FROM public.proposals p
     WHERE p.id = OLD.proposal_id
       FOR SHARE;

    IF v_parent_status = 'accepted' THEN
        RAISE EXCEPTION 'PROPOSAL_LOCKED_ACCEPTED'
            USING ERRCODE = 'P0001';
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.proposal_id IS DISTINCT FROM OLD.proposal_id THEN
        SELECT p.status
          INTO v_parent_status
          FROM public.proposals p
         WHERE p.id = NEW.proposal_id
           FOR SHARE;

        IF v_parent_status = 'accepted' THEN
            RAISE EXCEPTION 'PROPOSAL_LOCKED_ACCEPTED'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proposal_tiers_prevent_accepted_mutation ON public.proposal_tiers;

CREATE TRIGGER trg_proposal_tiers_prevent_accepted_mutation
    BEFORE UPDATE OR DELETE ON public.proposal_tiers
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_accepted_tier_mutation();
