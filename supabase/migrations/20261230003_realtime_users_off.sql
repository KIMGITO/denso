-- destructive-ok: only removes the users table from the Realtime publication; the table stays and nothing in any app version listens to it.
-- Stop sending users-table changes to Realtime (2026-12-05).
--
-- Nothing in the app or website follows public.users live (every Realtime listener is in
-- src/services/realtimeHub.ts or its callers, plus authStore/notificationStore). Realtime still
-- decodes and checks every change to a published table, and users rows change on every sign-in.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication_tables
               WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'users') THEN
        ALTER PUBLICATION supabase_realtime DROP TABLE public.users;
    END IF;
END $$;
