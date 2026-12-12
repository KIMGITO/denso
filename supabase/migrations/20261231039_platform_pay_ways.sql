-- Console → Money: which ways companies can pay Denso (owner, 2026-12-12).
-- M-Pesa, Card and Google Pay / Apple Pay each have a switch; at least one stays on. The checkout
-- hides what is off (platform_pay_ways) and a new attempt by it is refused here. Google and Apple
-- Pay are stored as 'card', so their own switch is checked in the platform-pay function; here 'card'
-- is refused only when both are off. Automatic renewals of cards already saved still run.
--
-- Rollback: drop trigger trg_platform_checkout_way, the three functions and the three columns.

ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS pay_mpesa boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS pay_card boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS pay_wallet boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.platform_pay_ways() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT jsonb_build_object('mpesa', pay_mpesa, 'card', pay_card, 'wallet', pay_wallet)
    FROM public.platform_settings WHERE id;
$$;
REVOKE ALL ON FUNCTION public.platform_pay_ways() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_pay_ways() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_set_pay_ways(p_mpesa boolean, p_card boolean, p_wallet boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF NOT (COALESCE(p_mpesa, false) OR COALESCE(p_card, false) OR COALESCE(p_wallet, false)) THEN
        RAISE EXCEPTION 'Keep at least one way to pay.';
    END IF;
    UPDATE public.platform_settings
    SET pay_mpesa = COALESCE(p_mpesa, false), pay_card = COALESCE(p_card, false), pay_wallet = COALESCE(p_wallet, false)
    WHERE id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_pay_ways(boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_pay_ways(boolean, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_platform_checkout_way() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT NEW.auto AND NOT EXISTS (
        SELECT 1 FROM public.platform_settings
        WHERE id AND CASE WHEN NEW.channel = 'mpesa' THEN pay_mpesa ELSE pay_card OR pay_wallet END
    ) THEN
        RAISE EXCEPTION 'That way of paying is switched off.';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_checkout_way() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_platform_checkout_way ON public.platform_checkouts;
CREATE TRIGGER trg_platform_checkout_way BEFORE INSERT ON public.platform_checkouts
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_checkout_way();
