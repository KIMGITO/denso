-- Email settings save: the platform update had no WHERE, which hosted Supabase refuses
-- ("UPDATE requires a WHERE clause"), so the Console only ever saw "Could not save.".
-- Every refusal now names the box to fix (hint field:<name>, shown as written by toUserMessage),
-- and the support email is checked like the reply-to address.
CREATE OR REPLACE FUNCTION public.email_admin_save_settings(p_business_id uuid, p_settings jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_reply text := NULLIF(lower(trim(COALESCE(p_settings->>'replyTo', ''))), '');
    v_support text := NULLIF(lower(trim(COALESCE(p_settings->>'supportEmail', ''))), '');
    v_email_re constant text := '^[^@\s]+@[^@\s]+\.[^@\s]+$';
    f text;
    v_label text;
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    IF v_reply IS NOT NULL AND v_reply !~ v_email_re THEN
        RAISE EXCEPTION 'Replies go to: enter a full email address, like help@yourshop.co.ke.' USING HINT = 'field:reply_to';
    END IF;
    IF p_settings->>'senderName' ~ '[<>]' THEN
        RAISE EXCEPTION 'Sender name: use plain text, the signs < and > aren''t allowed.' USING HINT = 'field:sender_name';
    END IF;
    IF p_settings->>'footerNote' ~ '[<>]' THEN
        RAISE EXCEPTION 'Footer line: use plain text, the signs < and > aren''t allowed.' USING HINT = 'field:footer_note';
    END IF;
    IF p_business_id IS NULL THEN
        IF v_support IS NOT NULL AND v_support !~ v_email_re THEN
            RAISE EXCEPTION 'Support email: enter a full email address, like support@denso.co.ke.' USING HINT = 'field:support_email';
        END IF;
        FOREACH f IN ARRAY ARRAY['downloadAndroid', 'downloadWindows', 'downloadLinux'] LOOP
            IF NULLIF(trim(COALESCE(p_settings->>f, '')), '') IS NOT NULL AND trim(p_settings->>f) !~ '^https://' THEN
                v_label := CASE f WHEN 'downloadAndroid' THEN 'Android' WHEN 'downloadWindows' THEN 'Windows' ELSE 'Linux' END;
                RAISE EXCEPTION '% download link: it must start with https (secure link).', v_label USING HINT = 'field:download_link';
            END IF;
        END LOOP;
        UPDATE public.platform_settings SET
            email_sender_name = NULLIF(left(trim(p_settings->>'senderName'), 70), ''),
            email_reply_to = v_reply,
            email_footer_note = NULLIF(left(trim(p_settings->>'footerNote'), 300), ''),
            support_email = v_support,
            download_android_url = NULLIF(trim(p_settings->>'downloadAndroid'), ''),
            download_windows_url = NULLIF(trim(p_settings->>'downloadWindows'), ''),
            download_linux_url = NULLIF(trim(p_settings->>'downloadLinux'), ''),
            updated_at = now()
        WHERE id;
    ELSE
        INSERT INTO public.business_email_settings (business_id, sender_name, reply_to, footer_note, show_logo, updated_by)
        VALUES (p_business_id, NULLIF(left(trim(p_settings->>'senderName'), 70), ''), v_reply,
                NULLIF(left(trim(p_settings->>'footerNote'), 300), ''), COALESCE((p_settings->>'showLogo')::boolean, true),
                public.fn_my_user_id())
        ON CONFLICT (business_id) DO UPDATE SET sender_name = EXCLUDED.sender_name, reply_to = EXCLUDED.reply_to,
            footer_note = EXCLUDED.footer_note, show_logo = EXCLUDED.show_logo, updated_at = now(), updated_by = EXCLUDED.updated_by;
    END IF;
END;
$$;
