-- 20261231072_notification_levels
-- Quieter notifications (docs/superpowers/specs/2026-12-19-quieter-notifications-design.md).
--
-- Every notification type has a level:
--   ring   loud until accepted. Decided only by fn_ringing_alert_target; nothing here changes it.
--   sound  a normal push with the person's tone.
--   quiet  saved and shown in the bell list, no push.
--   off    the person switched it off (same as notification_preferences.enabled = false).
-- The owner sets sound/quiet per type for the business; each person can lower their own per
-- category, never above the business level. send-fcm reads fn_notification_push_plan.

-- 1. Defaults ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notification_default_level(p_type text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_type IN (
        'Payment Received', 'Delivery Completed', 'Stock Transfer', 'Reorder Suggestion',
        'Sales Summary', 'Daily Report', 'Weekly Report', 'Monthly Report',
        'AI Business Insight', 'AI Recommendation', 'AI Risk Alert',
        'Account Activity', 'System Update')
    THEN 'quiet' ELSE 'sound' END;
$$;

-- Types that can ring (fn_ringing_alert_target, by title). Their level is not the owner's to set.
CREATE OR REPLACE FUNCTION public.fn_notification_type_rings(p_type text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT p_type IN ('Schedule Reminder', 'Delivery Assigned', 'Online Store');
$$;

-- 2. Business levels --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_type_levels (
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    type text NOT NULL,
    level text NOT NULL CHECK (level IN ('sound', 'quiet')),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id, type)
);
ALTER TABLE public.notification_type_levels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_type_levels_read ON public.notification_type_levels;
CREATE POLICY notification_type_levels_read ON public.notification_type_levels FOR SELECT
    TO authenticated USING (EXISTS (
        SELECT 1 FROM public.business_memberships m JOIN public.users u ON u.id = m.user_id
        WHERE m.business_id = notification_type_levels.business_id AND m.status = 'Active'
          AND u.auth_user_id = auth.uid()));
REVOKE ALL ON public.notification_type_levels FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notification_type_levels TO authenticated;
GRANT ALL ON public.notification_type_levels TO service_role;
-- Obeys read-only plans and maintenance windows like every business table (20261231064).
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.notification_type_levels;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.notification_type_levels
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.notification_type_levels;
CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.notification_type_levels
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance();

-- 3. Person levels and device sound time ------------------------------------------------------
ALTER TABLE public.notification_preferences
    ADD COLUMN IF NOT EXISTS level text CHECK (level IN ('sound', 'quiet', 'off'));
ALTER TABLE public.device_fcm_tokens ADD COLUMN IF NOT EXISTS last_sound_at timestamptz;

-- 4. The level for one person ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_level_rank(p_level text) RETURNS int
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE p_level WHEN 'sound' THEN 2 WHEN 'quiet' THEN 1 ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION public.fn_notification_level(
    p_business_id uuid, p_user_id uuid, p_type text, p_title text, p_direct boolean
) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_business text;
    v_person text := 'sound';
    v_cat record;
BEGIN
    IF public.fn_ringing_alert_target(p_type, COALESCE(p_title, ''), COALESCE(p_direct, false)) IS NOT NULL THEN
        RETURN 'ring';
    END IF;

    v_business := COALESCE(
        (SELECT l.level FROM public.notification_type_levels l
         WHERE l.business_id = p_business_id AND l.type = p_type),
        public.fn_notification_default_level(p_type));

    -- A rider's assignment is stored as 'Online Store', but to them it's a delivery.
    SELECT * INTO v_cat FROM public.fn_notification_catalog() c
    WHERE CASE WHEN p_type = 'Online Store' AND p_direct THEN c.category = 'deliveries'
               ELSE p_type = ANY(c.types) END
    LIMIT 1;

    IF v_cat.category IS NOT NULL THEN
        SELECT COALESCE(p.level, CASE WHEN p.enabled THEN 'sound' ELSE 'off' END) INTO v_person
        FROM public.notification_preferences p
        WHERE p.business_id = p_business_id AND p.user_id = p_user_id AND p.category = v_cat.category;
        v_person := COALESCE(v_person, 'sound');
        -- Pausing everything leaves account and security alerts as they were.
        IF NOT v_cat.locked AND EXISTS (SELECT 1 FROM public.notification_preferences p
                   WHERE p.business_id = p_business_id AND p.user_id = p_user_id
                     AND p.category = 'all' AND NOT p.enabled) THEN
            v_person := 'off';
        END IF;
        IF v_cat.locked AND v_person = 'off' THEN
            v_person := 'quiet';
        END IF;
    END IF;

    RETURN CASE WHEN public.fn_level_rank(v_person) < public.fn_level_rank(v_business)
                THEN v_person ELSE v_business END;
END;
$$;

-- 5. What send-fcm does for one notification -------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notification_push_plan(p_notification_id uuid)
RETURNS TABLE (user_id uuid, level text, recent_same_type int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT r.uid,
           public.fn_notification_level(n.business_id, r.uid, n.type, n.title, n.user_id IS NOT NULL),
           (SELECT count(*)::int FROM public.notifications o
            WHERE o.business_id = n.business_id AND o.type = n.type AND o.id <> n.id
              AND o.deleted_at IS NULL
              AND o.created_at > n.created_at - interval '2 minutes'
              -- Only rows before this one. Rows saved together share a time: the lower id goes
              -- first, so exactly one of them sounds.
              AND (o.created_at < n.created_at OR (o.created_at = n.created_at AND o.id < n.id))
              AND (o.user_id = r.uid OR o.user_id IS NULL))
    FROM public.notifications n,
         unnest(public.fn_notification_recipients(n.business_id, n.user_id, n.role, n.type)) AS r(uid)
    WHERE n.id = p_notification_id;
$$;

-- 6. Setting levels ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_business_notification_level(
    p_business_id uuid, p_type text, p_level text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.has_permission(p_business_id, 'settings.update') THEN
        RAISE EXCEPTION 'Your role does not allow this.' USING ERRCODE = '42501';
    END IF;
    IF public.fn_notification_type_rings(p_type) THEN
        RAISE EXCEPTION 'This one rings until someone accepts it, so it can''t be changed.';
    END IF;
    IF p_level NOT IN ('sound', 'quiet') THEN
        RAISE EXCEPTION 'Choose Sound or Quiet.';
    END IF;
    INSERT INTO public.notification_type_levels (business_id, type, level)
    VALUES (p_business_id, p_type, p_level)
    ON CONFLICT (business_id, type) DO UPDATE SET level = EXCLUDED.level, updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.set_my_notification_level(
    p_business_id uuid, p_category text, p_level text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user uuid;
    v_locked boolean;
BEGIN
    SELECT u.id INTO v_user
    FROM public.users u
    JOIN public.business_memberships m ON m.user_id = u.id
    WHERE u.auth_user_id = auth.uid() AND m.business_id = p_business_id AND m.status = 'Active';
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Your role does not allow this.' USING ERRCODE = '42501';
    END IF;
    SELECT c.locked INTO v_locked FROM public.fn_notification_catalog() c WHERE c.category = p_category;
    IF v_locked IS NULL THEN
        RAISE EXCEPTION 'That notification setting can''t be changed.';
    END IF;
    IF p_level NOT IN ('sound', 'quiet', 'off') OR (v_locked AND p_level = 'off') THEN
        RAISE EXCEPTION 'That notification setting can''t be changed to %.', p_level;
    END IF;
    INSERT INTO public.notification_preferences (business_id, user_id, category, enabled, level)
    VALUES (p_business_id, v_user, p_category, p_level <> 'off', p_level)
    ON CONFLICT (business_id, user_id, category)
    DO UPDATE SET enabled = EXCLUDED.enabled, level = EXCLUDED.level, updated_at = now();
END;
$$;

-- The old on/off call stays for apps not yet updated: it clears the level so `enabled` rules.
CREATE OR REPLACE FUNCTION public.set_my_notification_setting(p_business_id uuid, p_category text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user UUID;
BEGIN
    SELECT u.id INTO v_user
    FROM public.users u
    JOIN public.business_memberships m ON m.user_id = u.id
    WHERE u.auth_user_id = auth.uid() AND m.business_id = p_business_id AND m.status = 'Active';
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Your role does not allow this.' USING ERRCODE = '42501';
    END IF;

    IF p_category <> 'all' AND NOT EXISTS (
        SELECT 1 FROM public.fn_notification_catalog() c WHERE c.category = p_category AND NOT c.locked
    ) THEN
        RAISE EXCEPTION 'That notification setting can''t be changed.';
    END IF;

    INSERT INTO public.notification_preferences (business_id, user_id, category, enabled, level)
    VALUES (p_business_id, v_user, p_category, COALESCE(p_enabled, TRUE), NULL)
    ON CONFLICT (business_id, user_id, category) DO UPDATE SET enabled = EXCLUDED.enabled, level = NULL;
END;
$$;

-- 7. Settings read: adds level per category, businessLevels and canSetBusiness ------------------
CREATE OR REPLACE FUNCTION public.get_my_notification_settings(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user UUID;
BEGIN
    SELECT u.id INTO v_user
    FROM public.users u
    JOIN public.business_memberships m ON m.user_id = u.id
    WHERE u.auth_user_id = auth.uid() AND m.business_id = p_business_id AND m.status = 'Active';
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Your role does not allow this.' USING ERRCODE = '42501';
    END IF;

    RETURN jsonb_build_object(
        'userId', v_user,
        'role', (SELECT m.role::TEXT FROM public.business_memberships m
                 WHERE m.user_id = v_user AND m.business_id = p_business_id),
        'paused', EXISTS (SELECT 1 FROM public.notification_preferences p
                          WHERE p.business_id = p_business_id AND p.user_id = v_user
                            AND p.category = 'all' AND NOT p.enabled),
        'categories', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'category', c.category,
                'types', to_jsonb(c.types),
                'locked', c.locked,
                'followsRole', c.permissions IS NULL,
                'enabled', c.locked OR NOT EXISTS (
                    SELECT 1 FROM public.notification_preferences p
                    WHERE p.business_id = p_business_id AND p.user_id = v_user
                      AND p.category = c.category AND NOT p.enabled),
                'level', COALESCE((
                    SELECT COALESCE(p.level, CASE WHEN p.enabled THEN 'sound' ELSE 'off' END)
                    FROM public.notification_preferences p
                    WHERE p.business_id = p_business_id AND p.user_id = v_user
                      AND p.category = c.category), 'sound')
            ))
            FROM public.fn_notification_catalog() c
            WHERE public.fn_user_has_permission(p_business_id, v_user, c.permissions)
        ), '[]'::jsonb),
        'hiddenTypes', COALESCE((
            SELECT jsonb_agg(t)
            FROM public.fn_notification_catalog() c, unnest(c.types) t
            WHERE NOT public.fn_user_has_permission(p_business_id, v_user, c.permissions)
        ), '[]'::jsonb),
        'businessLevels', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'type', t,
                'level', COALESCE(l.level, public.fn_notification_default_level(t)),
                'rings', public.fn_notification_type_rings(t)) ORDER BY c.category, t)
            FROM public.fn_notification_catalog() c
            CROSS JOIN LATERAL unnest(c.types) t
            LEFT JOIN public.notification_type_levels l ON l.business_id = p_business_id AND l.type = t
        ), '[]'::jsonb),
        'canSetBusiness', public.fn_user_has_permission(p_business_id, v_user, ARRAY['settings.update'])
    );
END;
$$;

-- 8. Grants -----------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.fn_notification_level(uuid, uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_notification_level(uuid, uuid, text, text, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.fn_notification_push_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_notification_push_plan(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.set_business_notification_level(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_business_notification_level(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_my_notification_level(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_notification_level(uuid, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_notification_settings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_notification_settings(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_my_notification_setting(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_notification_setting(uuid, text, boolean) TO authenticated, service_role;
