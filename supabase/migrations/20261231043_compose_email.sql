-- 1. The two kinds ------------------------------------------------------------------------------
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort) VALUES
 ('staff_message', 'inbox', 'business', 'staff', 'Email to workers', 'An email an owner or admin writes to chosen workers.', 'Written in Email > Compose.', 'Chosen workers', true, true, 'none', false, 0, 0, NULL, '{broadcast_subject}', 202),
 ('platform_owner_message', 'inbox', 'platform', 'staff', 'News from the platform', 'An email the platform writes to company owners.', 'Written in Console > Email > Compose.', 'Chosen company owners', false, true, 'none', false, 0, 0, NULL, '{broadcast_subject}', 203)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, variables = EXCLUDED.variables, sort = EXCLUDED.sort;
