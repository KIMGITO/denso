-- Who may download the Denso Test app.
--
-- Test builds live in a private Cloudflare R2 bucket behind the denso-test-downloads Worker
-- (workers/test-downloads). The Worker asks the test database this question with the caller's
-- own sign-in token, so only people who belong on the test system get the installers: platform
-- admins and active staff of a business. A stranger who signs up as a website customer gets no.
--
-- Harmless on the live database too (the live app never asks); it exists there so both
-- databases keep the same migrations.

CREATE OR REPLACE FUNCTION public.can_download_test_app()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_platform_admin(auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.business_memberships bm
      JOIN public.users u ON u.id = bm.user_id
      WHERE u.auth_user_id = auth.uid()
        AND bm.status = 'Active'
    )
  );
$$;

REVOKE ALL ON FUNCTION public.can_download_test_app() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_download_test_app() TO authenticated, service_role;
