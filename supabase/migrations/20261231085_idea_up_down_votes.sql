-- 20261231085_idea_up_down_votes
-- Product ideas on the shop website get a vote for (+1) or against (-1). Shoppers see only the
-- total number of votes; staff (the Online store screen, which reads the table under staff row
-- security) also see how many were for and against.
--
--   website_product_idea_votes.value  +1 or -1 (old votes were all for: +1).
--   website_product_ideas.vote_count  every vote, for and against (the number shoppers see).
--   website_product_ideas.up_count / down_count  for staff only; get_product_ideas never returns them.
-- No money moves here, so there is no books entry.

ALTER TABLE public.website_product_idea_votes
    ADD COLUMN IF NOT EXISTS value smallint NOT NULL DEFAULT 1;
ALTER TABLE public.website_product_idea_votes DROP CONSTRAINT IF EXISTS website_product_idea_votes_value_check;
ALTER TABLE public.website_product_idea_votes ADD CONSTRAINT website_product_idea_votes_value_check CHECK (value IN (-1, 1));

ALTER TABLE public.website_product_ideas
    ADD COLUMN IF NOT EXISTS up_count integer NOT NULL DEFAULT 0 CHECK (up_count >= 0),
    ADD COLUMN IF NOT EXISTS down_count integer NOT NULL DEFAULT 0 CHECK (down_count >= 0);

-- The guard keeps every count out of reach of direct writes (only the vote functions change them).
CREATE OR REPLACE FUNCTION public.fn_product_ideas_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
    IF current_setting('app.idea_votes', TRUE) IS DISTINCT FROM 'on' THEN
        IF TG_OP = 'INSERT' THEN
            NEW.vote_count := 0;
            NEW.up_count := 0;
            NEW.down_count := 0;
        ELSE
            NEW.vote_count := OLD.vote_count;
            NEW.up_count := OLD.up_count;
            NEW.down_count := OLD.down_count;
        END IF;
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

-- Counts from the votes, so the three numbers always agree with them.
CREATE OR REPLACE FUNCTION public.fn_idea_recount(p_idea_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    PERFORM set_config('app.idea_votes', 'on', TRUE);
    UPDATE public.website_product_ideas i SET
        up_count = c.up, down_count = c.down, vote_count = c.up + c.down
    FROM (SELECT count(*) FILTER (WHERE v.value > 0)::int AS up, count(*) FILTER (WHERE v.value < 0)::int AS down
          FROM public.website_product_idea_votes v WHERE v.idea_id = p_idea_id) c
    WHERE i.id = p_idea_id;
    PERFORM set_config('app.idea_votes', 'off', TRUE);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_idea_recount(uuid) FROM PUBLIC, anon, authenticated;

-- Every change to a vote recounts its idea (votes, the suggester's own first vote, removals).
CREATE OR REPLACE FUNCTION public.fn_idea_votes_recount() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    PERFORM public.fn_idea_recount(COALESCE(NEW.idea_id, OLD.idea_id));
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_idea_votes_recount() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_idea_votes_recount ON public.website_product_idea_votes;
CREATE TRIGGER trg_idea_votes_recount AFTER INSERT OR UPDATE OR DELETE ON public.website_product_idea_votes
    FOR EACH ROW EXECUTE FUNCTION public.fn_idea_votes_recount();

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT DISTINCT idea_id FROM public.website_product_idea_votes LOOP
        PERFORM public.fn_idea_recount(r.idea_id);
    END LOOP;
END;
$do$;

-- Vote for (1), against (-1) or take the vote back (0).
CREATE OR REPLACE FUNCTION public.vote_product_idea_value(p_idea_id uuid, p_value integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_account public.customer_accounts%ROWTYPE;
    v_idea    public.website_product_ideas%ROWTYPE;
BEGIN
    SELECT * INTO v_account FROM public.customer_accounts WHERE id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Please sign in to vote.';
    END IF;
    IF p_value IS NULL OR p_value NOT IN (-1, 0, 1) THEN
        RAISE EXCEPTION 'A vote is for or against.';
    END IF;
    SELECT * INTO v_idea FROM public.website_product_ideas
    WHERE id = p_idea_id AND business_id = v_account.business_id
    FOR UPDATE;
    IF NOT FOUND OR v_idea.status IN ('hidden', 'pending') THEN
        RAISE EXCEPTION 'That idea is no longer on the list.';
    END IF;
    IF v_idea.status = 'available' THEN
        RAISE EXCEPTION 'Voting has closed: "%" is already in our shop.', v_idea.title;
    END IF;

    IF p_value = 0 THEN
        DELETE FROM public.website_product_idea_votes WHERE idea_id = v_idea.id AND account_id = v_account.id;
    ELSE
        INSERT INTO public.website_product_idea_votes (idea_id, account_id, value)
        VALUES (v_idea.id, v_account.id, p_value)
        ON CONFLICT (idea_id, account_id) DO UPDATE SET value = EXCLUDED.value;
    END IF;

    RETURN jsonb_build_object(
        'votes', (SELECT vote_count FROM public.website_product_ideas WHERE id = v_idea.id),
        'myVote', p_value,
        'voted', p_value <> 0);
END;
$$;
REVOKE ALL ON FUNCTION public.vote_product_idea_value(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_product_idea_value(uuid, integer) TO authenticated, service_role;

-- The old one (for only) stays for website builds not yet updated.
CREATE OR REPLACE FUNCTION public.vote_product_idea(p_idea_id uuid, p_vote boolean) RETURNS jsonb
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
    SELECT public.vote_product_idea_value(p_idea_id, CASE WHEN COALESCE(p_vote, TRUE) THEN 1 ELSE 0 END);
$$;

-- Shoppers: the total and their own vote, never the split.
DO $do$
DECLARE
    v_def  TEXT := pg_get_functiondef('public.get_product_ideas(text)'::regprocedure);
    v_from TEXT := '''voted'', EXISTS (SELECT 1 FROM public.website_product_idea_votes v WHERE v.idea_id = i.id AND v.account_id = auth.uid()),';
BEGIN
    IF position('myVote' IN v_def) > 0 THEN
        RETURN;
    END IF;
    IF position(v_from IN v_def) = 0 THEN
        RAISE EXCEPTION 'get_product_ideas no longer reads votes the way this migration expects';
    END IF;
    EXECUTE replace(v_def, v_from, v_from || '
        ''myVote'', COALESCE((SELECT v.value FROM public.website_product_idea_votes v WHERE v.idea_id = i.id AND v.account_id = auth.uid()), 0),');
END;
$do$;
