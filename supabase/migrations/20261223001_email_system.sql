-- Email system (2026-12-01). Builds on the outbox of 20261218003 (website order emails).
--
-- What this adds (decisions: docs/DECISIONS-2026-12-01-email.md, full list: docs/EMAIL_SYSTEM.md):
--   * email_kinds: one row per email the system can send (category, platform or business look,
--     who gets it, mandatory or not, default on/off, PDF or not, the {{variables}} it knows).
--   * email_outbox now carries every email: platform emails (no business), staff emails, documents
--     with a PDF, and a log row for codes sent straight away (send-email). New statuses separate
--     "the provider accepted it" (sent) from what the provider reports later (delivered, delayed,
--     bounced, complained, opened). Every step is a row in email_events.
--   * One way in: fn_email_queue. It applies the business's automation (on/off, delay, cooldown),
--     the customer's or staff member's opt-out, bounced addresses, and the dedupe key, so a replayed
--     event never sends twice. Queueing never raises: an email problem can't undo a sale, payment,
--     invitation or sign-up.
--   * Triggers on committed records queue the emails (invitations, team changes, accounts, security,
--     subscriptions, sales, debt payments, purchases, supplier payments). A daily schedule sends the
--     low-stock and unclaimed-payment digests, subscription reminders and (if turned on) debt
--     reminders.
--   * Documents (invoice, receipt, quote, order, credit note, purchase order, statement,
--     subscription receipt) are read from the database into one "doc" payload. The email body and
--     its PDF are both drawn from that payload, so they can't disagree.
--   * Businesses edit text (not figures) of their own emails and turn automatic emails on or off;
--     platform admins do the same for platform emails.
-- No money moves here, so there is no books entry.

-- ── 1. The kinds ──────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_kinds (
    kind text PRIMARY KEY,
    category text NOT NULL CHECK (category IN ('account', 'team', 'billing', 'orders', 'sales', 'buying', 'stock', 'payments', 'marketing')),
    identity text NOT NULL CHECK (identity IN ('platform', 'business')),
    purpose text NOT NULL CHECK (purpose IN ('account', 'security', 'service', 'promotion', 'staff', 'billing')),
    label text NOT NULL,
    description text NOT NULL,
    trigger_text text NOT NULL,
    recipient_text text NOT NULL,
    mandatory boolean NOT NULL DEFAULT false,
    default_on boolean NOT NULL DEFAULT true,
    attachment text NOT NULL DEFAULT 'none' CHECK (attachment IN ('none', 'pdf')),
    instant boolean NOT NULL DEFAULT false,
    default_delay_minutes integer NOT NULL DEFAULT 0,
    default_cooldown_hours integer NOT NULL DEFAULT 0,
    default_roles text[],
    variables text[] NOT NULL DEFAULT '{}',
    sort integer NOT NULL DEFAULT 0
);
ALTER TABLE public.email_kinds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_kinds_read ON public.email_kinds;
CREATE POLICY email_kinds_read ON public.email_kinds FOR SELECT TO authenticated USING (true);
REVOKE ALL ON TABLE public.email_kinds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.email_kinds TO authenticated;
GRANT ALL ON TABLE public.email_kinds TO service_role;

-- Variables every email knows (supabase/functions/shared/email/variables.ts COMMON_VARIABLES).
CREATE OR REPLACE FUNCTION public.fn_email_common_vars() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT ARRAY['first_name', 'recipient_name', 'business_name', 'business_phone', 'business_email', 'platform_name']::text[];
$$;

INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 -- Account and security (platform look)
 ('verification_code', 'account', 'platform', 'account', 'Email code', 'The 6-digit code that confirms an email address.', 'Someone signs up or asks for a new code.', 'The person signing up', true, true, 'none', true, 0, 0, NULL, '{code,expiry_minutes}', 10),
 ('password_reset', 'account', 'platform', 'security', 'Password reset code', 'The 6-digit code to choose a new password.', 'Someone asks to reset a password for an existing account.', 'The account''s email', true, true, 'none', true, 0, 0, NULL, '{code,expiry_minutes}', 11),
 ('account_created', 'account', 'platform', 'account', 'Account ready', 'Welcome after the email address is confirmed.', 'An app account''s email is confirmed.', 'The new account', false, true, 'none', false, 0, 0, NULL, '{user_email}', 12),
 ('password_changed', 'account', 'platform', 'security', 'Password changed', 'Tells the owner of an account its password changed.', 'A password is changed or reset.', 'The account''s email', true, true, 'none', true, 0, 0, NULL, '{changed_at}', 13),
 ('email_changed', 'account', 'platform', 'security', 'Sign-in email changed', 'Sent to the old address when the sign-in email changes.', 'An account''s email changes.', 'The old email address', true, true, 'none', true, 0, 0, NULL, '{new_email_masked,changed_at}', 14),
 ('new_device_login', 'account', 'platform', 'security', 'New device sign-in', 'Sign-in from a device or browser not seen before.', 'A sign-in from a new device (not the first ever sign-in).', 'The account''s email', false, true, 'none', true, 0, 0, NULL, '{device,ip_address,login_at}', 15),
 -- Team (platform look, names the business)
 ('invitation', 'team', 'platform', 'account', 'Invitation', 'The invitation code, what joining means and the app downloads.', 'A manager invites someone (staff or supplier).', 'The invited email', true, true, 'none', true, 0, 0, NULL, '{inviter_name,role,invitation_code,invitation_expiry}', 20),
 ('invitation_accepted', 'team', 'platform', 'staff', 'Invitation accepted', 'Tells the inviter their invitation was used.', 'The invited person joins.', 'Whoever sent the invitation', false, true, 'none', false, 0, 0, NULL, '{member_name,role}', 21),
 ('invitation_revoked', 'team', 'platform', 'account', 'Invitation cancelled', 'Tells the invited person the invitation no longer works.', 'A manager removes an open invitation.', 'The invited email', false, true, 'none', false, 0, 0, NULL, '{}', 22),
 ('member_joined', 'team', 'platform', 'staff', 'New team member', 'Someone joined the business.', 'A membership becomes active.', 'Owners and admins (roles in Automation)', false, true, 'none', false, 0, 0, '{Owner,Admin,Administrator}', '{member_name,role}', 23),
 ('role_changed', 'team', 'platform', 'security', 'Role changed', 'Their role, and so what they can do, changed.', 'A member''s role changes.', 'The member', true, true, 'none', false, 0, 0, NULL, '{old_role,new_role}', 24),
 ('member_removed', 'team', 'platform', 'security', 'Removed from a business', 'Their access to the business ended.', 'A member is suspended or removed.', 'The member', true, true, 'none', false, 0, 0, NULL, '{}', 25),
 ('business_created', 'team', 'platform', 'account', 'Business created', 'The new business is ready, with first steps.', 'A business is created.', 'Its owner', false, true, 'none', false, 0, 0, NULL, '{}', 26),
 -- Subscription (platform look)
 ('subscription_payment_received', 'billing', 'platform', 'billing', 'Subscription payment received', 'Receipt for a subscription payment, with the PDF.', 'The platform records a payment.', 'The company owner', true, true, 'pdf', false, 0, 0, NULL, '{amount,plan_name,period_end,receipt_number}', 30),
 ('subscription_plan_changed', 'billing', 'platform', 'billing', 'Plan changed', 'Their plan was upgraded or changed.', 'The company''s plan changes.', 'The company owner', false, true, 'none', false, 0, 0, NULL, '{old_plan,plan_name,change}', 31),
 ('subscription_renewal_reminder', 'billing', 'platform', 'billing', 'Renewal reminder', 'Paid time ends soon.', '7 days and 1 day before the paid-up date.', 'The company owner', false, true, 'none', false, 0, 0, NULL, '{plan_name,paid_until,days_left}', 32),
 ('subscription_expired', 'billing', 'platform', 'billing', 'Subscription ended', 'Paid time ended.', 'The day after the paid-up date, if not renewed.', 'The company owner', false, true, 'none', false, 0, 0, NULL, '{plan_name,paid_until}', 33),
 ('trial_ending', 'billing', 'platform', 'billing', 'Trial ending', 'The free trial ends soon.', '3 days before the trial ends.', 'The company owner', false, true, 'none', false, 0, 0, NULL, '{trial_end,days_left}', 34),
 ('subscription_suspended', 'billing', 'platform', 'billing', 'Account suspended', 'The company''s access is suspended.', 'The platform suspends the company.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{}', 35),
 ('subscription_reactivated', 'billing', 'platform', 'billing', 'Account active again', 'Access is restored.', 'The platform lifts a suspension.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{plan_name}', 36),
 -- Website orders (business look; existed in 20261218003)
 ('order_placed', 'orders', 'business', 'service', 'Order received', 'The order with its items and total.', 'A website order is placed.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 40),
 ('payment_received', 'orders', 'business', 'service', 'Order payment received', 'Receipt for a website order, after the payment is confirmed.', 'The order''s payment is confirmed (never on a payment prompt alone).', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total,amount_paid,receipt_number}', 41),
 ('payment_failed', 'orders', 'business', 'service', 'Order payment failed', 'The payment didn''t go through; how to try again.', 'The payment provider reports a failure.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 42),
 ('order_preparing', 'orders', 'business', 'service', 'Order being prepared', 'The shop started on the order.', 'Staff mark the order as preparing.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 43),
 ('out_for_delivery', 'orders', 'business', 'service', 'Out for delivery', 'The rider is on the way.', 'Staff send the order out.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total,rider_name}', 44),
 ('ready_for_pickup', 'orders', 'business', 'service', 'Ready for pickup', 'The order can be collected.', 'Staff mark it ready.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 45),
 ('order_completed', 'orders', 'business', 'service', 'Order completed', 'Thanks after delivery or collection.', 'Staff complete the order.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 46),
 ('order_cancelled', 'orders', 'business', 'service', 'Order cancelled', 'Why the order was cancelled.', 'The order is cancelled (also when the payment hold ends).', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 47),
 ('review_request', 'orders', 'business', 'service', 'Review request', 'Asks the customer to rate the shop.', 'A day after an order is completed.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{order_number,order_total}', 48),
 ('welcome', 'orders', 'business', 'account', 'Website welcome', 'Welcome to the shop''s website account.', 'A website account''s email is confirmed.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{}', 49),
 -- Sales and customer money (business look)
 ('sale_receipt', 'sales', 'business', 'service', 'Sale receipt', 'Receipt for a till sale with the PDF, showing paid, part paid or on account.', 'A sale to a customer with an email is saved (off until turned on), or staff send it.', 'The customer', false, false, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 50),
 ('debt_payment_received', 'sales', 'business', 'service', 'Debt payment received', 'Confirms a payment towards what they owe, and what is left.', 'A debt payment is recorded.', 'The customer', false, true, 'none', false, 0, 0, NULL, '{amount_paid,balance,payment_method}', 51),
 ('debt_reminder', 'sales', 'business', 'service', 'Balance reminder', 'Reminds a customer of what they owe.', 'Mondays, for customers who owe (off until turned on). At most once a week.', 'The customer', false, false, 'none', false, 0, 144, NULL, '{balance}', 52),
 ('quote_sent', 'sales', 'business', 'service', 'Quotation', 'The quotation with the PDF.', 'Staff email a quote.', 'The customer', false, true, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 53),
 ('sales_order_sent', 'sales', 'business', 'service', 'Order confirmation', 'The sales order with the PDF.', 'Staff email a sales order.', 'The customer', false, true, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 54),
 ('sales_invoice_sent', 'sales', 'business', 'service', 'Invoice', 'The invoice with the PDF: total, paid and balance.', 'Staff email an invoice.', 'The customer', false, true, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 55),
 ('debt_invoice_sent', 'sales', 'business', 'service', 'Account invoice', 'An invoice for what the customer owes, with the PDF.', 'Staff email an account invoice.', 'The customer', false, true, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 56),
 ('credit_note_sent', 'sales', 'business', 'service', 'Credit note', 'A credit note or refund, with the PDF.', 'Staff email a credit note.', 'The customer', false, true, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 57),
 ('customer_statement', 'sales', 'business', 'service', 'Account statement', 'Their account movements and balance, with the PDF.', 'Staff email a statement.', 'The customer', false, true, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name}', 58),
 -- Buying (business look)
 ('purchase_order', 'buying', 'business', 'service', 'Purchase order', 'The order to the supplier, with the PDF.', 'A purchase is placed or approved (off until turned on), or staff email it.', 'The supplier''s email', false, false, 'pdf', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name,requested_by,reason}', 60),
 ('purchase_approval_requested', 'buying', 'business', 'staff', 'Purchase needs approval', 'A purchase is above the buyer''s limit.', 'A purchase goes to "Awaiting approval".', 'Approvers (roles in Automation)', false, true, 'none', false, 0, 0, '{Owner,Admin,Administrator}', '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name,requested_by,reason}', 61),
 ('purchase_approved', 'buying', 'business', 'staff', 'Purchase approved', 'Their purchase was approved and ordered.', 'An approver approves it.', 'Who asked for it', false, true, 'none', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name,requested_by,reason}', 62),
 ('purchase_rejected', 'buying', 'business', 'staff', 'Purchase sent back', 'Their purchase was sent back, with the reason.', 'An approver rejects it.', 'Who asked for it', false, true, 'none', false, 0, 0, NULL, '{document_number,amount_total,amount_paid,balance,payment_status,receipt_number,due_date,valid_until,expected_date,period,supplier_name,requested_by,reason}', 63),
 ('supplier_payment_sent', 'buying', 'business', 'service', 'Payment to supplier', 'Tells the supplier a payment was made (remittance).', 'A supplier payment is recorded (off until turned on).', 'The supplier''s email', false, false, 'none', false, 0, 0, NULL, '{amount_paid,supplier_name,payment_method,reference}', 64),
 -- Stock and payments (business look, staff)
 ('low_stock_digest', 'stock', 'business', 'staff', 'Low stock (daily)', 'One list of items at or below their minimum.', 'Once a day after 07:00, only if something is low.', 'Stock managers (roles in Automation)', false, true, 'none', false, 0, 20, '{Owner,Admin,Administrator,Manager,Inventory Manager}', '{item_count,out_count}', 70),
 ('unclaimed_payments_digest', 'payments', 'business', 'staff', 'Unclaimed payments (daily)', 'Till payments nobody has matched yet.', 'Once a day after 07:00, only if some are older than an hour.', 'Managers (roles in Automation)', false, true, 'none', false, 0, 20, '{Owner,Admin,Administrator,Manager}', '{payment_count,amount_total}', 71),
 -- Customers (business look; existed in 20261218003)
 ('promotion', 'marketing', 'business', 'promotion', 'Campaign advert', 'A marketing campaign, only to customers who agreed to offers.', 'Staff email a live campaign.', 'Customers who agreed to offers', false, true, 'none', false, 0, 0, NULL, '{headline}', 80),
 ('customer_message', 'marketing', 'business', 'service', 'Message to customers', 'A message staff write to chosen customers.', 'Staff send a bulk message by email.', 'Chosen customers', false, true, 'none', true, 0, 0, NULL, '{}', 81)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- ── 2. The outbox carries every email ─────────────────────────────────────────────────────
ALTER TABLE public.email_outbox DROP CONSTRAINT IF EXISTS email_outbox_kind_check;
ALTER TABLE public.email_outbox DROP CONSTRAINT IF EXISTS email_outbox_purpose_check;
ALTER TABLE public.email_outbox DROP CONSTRAINT IF EXISTS email_outbox_status_check;
ALTER TABLE public.email_outbox ALTER COLUMN business_id DROP NOT NULL;
ALTER TABLE public.email_outbox
    ADD COLUMN IF NOT EXISTS user_id uuid,
    ADD COLUMN IF NOT EXISTS ref_type text,
    ADD COLUMN IF NOT EXISTS ref_id uuid,
    ADD COLUMN IF NOT EXISTS subject text,
    ADD COLUMN IF NOT EXISTS attachment jsonb,
    ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
    ADD COLUMN IF NOT EXISTS opened_at timestamptz,
    ADD COLUMN IF NOT EXISTS bounced_at timestamptz,
    ADD COLUMN IF NOT EXISTS finished_at timestamptz;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'email_outbox_kind_fkey') THEN
        ALTER TABLE public.email_outbox ADD CONSTRAINT email_outbox_kind_fkey FOREIGN KEY (kind) REFERENCES public.email_kinds(kind);
    END IF;
END $$;
ALTER TABLE public.email_outbox ADD CONSTRAINT email_outbox_purpose_check
    CHECK (purpose IN ('account', 'security', 'service', 'promotion', 'staff', 'billing'));
-- queued -> sending -> sent (the provider ACCEPTED it) -> delivered / delayed / opened / bounced /
-- complained (only when the provider reports it); failed = gave up; skipped = not allowed or wanted.
ALTER TABLE public.email_outbox ADD CONSTRAINT email_outbox_status_check
    CHECK (status IN ('queued', 'sending', 'sent', 'delivered', 'delayed', 'opened', 'bounced', 'complained', 'failed', 'skipped'));
CREATE INDEX IF NOT EXISTS email_outbox_provider_idx ON public.email_outbox (provider_id) WHERE provider_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_outbox_ref_idx ON public.email_outbox (ref_type, ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_outbox_platform_idx ON public.email_outbox (created_at DESC) WHERE business_id IS NULL;
CREATE INDEX IF NOT EXISTS email_outbox_cooldown_idx ON public.email_outbox (kind, to_email, created_at DESC);

-- What happened to each email, in order (attempts, retries, provider reports).
CREATE TABLE IF NOT EXISTS public.email_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    outbox_id uuid NOT NULL REFERENCES public.email_outbox(id) ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    event text NOT NULL CHECK (event IN ('queued', 'skipped', 'attempt', 'accepted', 'retry', 'failed',
                                         'delivered', 'delayed', 'opened', 'clicked', 'bounced', 'complained', 'requeued')),
    detail text,
    provider_event_id text UNIQUE
);
CREATE INDEX IF NOT EXISTS email_events_outbox_idx ON public.email_events (outbox_id, at);
ALTER TABLE public.email_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_events TO service_role;

-- Addresses that bounced or marked mail as spam: nothing more is sent to them.
CREATE TABLE IF NOT EXISTS public.email_suppressions (
    email text PRIMARY KEY,
    reason text NOT NULL CHECK (reason IN ('bounced', 'complained')),
    outbox_id uuid REFERENCES public.email_outbox(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.email_suppressions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_suppressions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_suppressions TO service_role;

-- Text a business (or, with business_id NULL, the platform) wrote over the default.
CREATE TABLE IF NOT EXISTS public.email_template_overrides (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
    kind text NOT NULL REFERENCES public.email_kinds(kind) ON DELETE CASCADE,
    subject text CHECK (length(subject) <= 150),
    preheader text CHECK (length(preheader) <= 150),
    heading text CHECK (length(heading) <= 120),
    intro text CHECK (length(intro) <= 1500),
    button_label text CHECK (length(button_label) <= 40),
    note text CHECK (length(note) <= 600),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid,
    UNIQUE NULLS NOT DISTINCT (business_id, kind)
);
ALTER TABLE public.email_template_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_template_overrides FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_template_overrides TO service_role;

-- When automatic emails go (business_id NULL: the platform's choice for platform emails).
CREATE TABLE IF NOT EXISTS public.email_automations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
    kind text NOT NULL REFERENCES public.email_kinds(kind) ON DELETE CASCADE,
    enabled boolean NOT NULL,
    delay_minutes integer NOT NULL DEFAULT 0 CHECK (delay_minutes BETWEEN 0 AND 10080),
    cooldown_hours integer NOT NULL DEFAULT 0 CHECK (cooldown_hours BETWEEN 0 AND 720),
    recipient_roles text[],
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid,
    UNIQUE NULLS NOT DISTINCT (business_id, kind)
);
ALTER TABLE public.email_automations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_automations FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_automations TO service_role;

-- How a business's emails look and who replies go to.
CREATE TABLE IF NOT EXISTS public.business_email_settings (
    business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
    sender_name text CHECK (length(sender_name) <= 70),
    reply_to text CHECK (reply_to IS NULL OR reply_to ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    footer_note text CHECK (length(footer_note) <= 300),
    show_logo boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid
);
ALTER TABLE public.business_email_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.business_email_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.business_email_settings TO service_role;

-- A staff member turned one kind of email off for themselves.
CREATE TABLE IF NOT EXISTS public.email_user_optouts (
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    kind text NOT NULL REFERENCES public.email_kinds(kind) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, kind)
);
ALTER TABLE public.email_user_optouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_user_optouts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_user_optouts TO service_role;

-- Devices an account signed in from (only a fingerprint of the browser/app name).
CREATE TABLE IF NOT EXISTS public.login_devices (
    auth_user_id uuid NOT NULL,
    device_key text NOT NULL,
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (auth_user_id, device_key)
);
ALTER TABLE public.login_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.login_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.login_devices TO service_role;

ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS email_sender_name text,
    ADD COLUMN IF NOT EXISTS email_reply_to text,
    ADD COLUMN IF NOT EXISTS email_footer_note text,
    ADD COLUMN IF NOT EXISTS support_email text,
    ADD COLUMN IF NOT EXISTS download_android_url text,
    ADD COLUMN IF NOT EXISTS download_windows_url text,
    ADD COLUMN IF NOT EXISTS download_linux_url text;

-- ── 3. Branding ───────────────────────────────────────────────────────────────────────────
-- The business details every business email shows. Replaces 20261218003's version (same keys
-- plus logo, reply-to, footer and whether the plan shows "Sent with ...").
CREATE OR REPLACE FUNCTION public.fn_email_shop(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'id', b.id,
        'name', b.name,
        'color', b.primary_color,
        'email', NULLIF(trim(b.contact_email), ''),
        'phone', NULLIF(trim(b.contact_phone), ''),
        'address', NULLIF(trim(b.address), ''),
        'host', public.fn_website_home_host(b.id),
        'slug', b.website_slug,
        'logo', CASE WHEN COALESCE(s.show_logo, true) AND b.logo_url ~ '^https://' THEN b.logo_url END,
        'senderName', NULLIF(trim(s.sender_name), ''),
        'replyTo', COALESCE(NULLIF(trim(s.reply_to), ''), NULLIF(trim(b.contact_email), '')),
        'footerNote', NULLIF(trim(s.footer_note), ''),
        'poweredBy', COALESCE((SELECT pl.show_powered_by FROM public.tenant_subscriptions ts
                               JOIN public.plans pl ON pl.code = ts.plan_code
                               WHERE ts.tenant_id = b.tenant_id), true)))
    FROM public.businesses b
    LEFT JOIN public.business_email_settings s ON s.business_id = b.id
    WHERE b.id = p_business_id;
$$;

-- The platform's own look for platform emails.
CREATE OR REPLACE FUNCTION public.fn_email_platform() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'name', COALESCE(NULLIF(trim(ps.platform_name), ''), 'Denso'),
        'senderName', NULLIF(trim(ps.email_sender_name), ''),
        'replyTo', NULLIF(trim(ps.email_reply_to), ''),
        'footerNote', NULLIF(trim(ps.email_footer_note), ''),
        'supportEmail', NULLIF(trim(ps.support_email), ''),
        'appUrl', NULLIF(trim(ps.app_url), ''),
        'termsUrl', NULLIF(trim(ps.terms_url), ''),
        'downloads', jsonb_strip_nulls(jsonb_build_object(
            'android', NULLIF(trim(ps.download_android_url), ''),
            'windows', NULLIF(trim(ps.download_windows_url), ''),
            'linux', NULLIF(trim(ps.download_linux_url), '')))))
    FROM (SELECT 1) one LEFT JOIN public.platform_settings ps ON true
    LIMIT 1;
$$;

-- ── 4. Queueing ───────────────────────────────────────────────────────────────────────────
-- The automation in force for a kind: the business's (or platform's) row, else the default.
CREATE OR REPLACE FUNCTION public.fn_email_automation(p_business_id uuid, p_kind text)
RETURNS TABLE (enabled boolean, delay_minutes integer, cooldown_hours integer, recipient_roles text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT k.mandatory OR COALESCE(a.enabled, k.default_on),
           COALESCE(a.delay_minutes, k.default_delay_minutes),
           COALESCE(a.cooldown_hours, k.default_cooldown_hours),
           COALESCE(a.recipient_roles, k.default_roles)
    FROM public.email_kinds k
    LEFT JOIN public.email_automations a
           ON a.kind = k.kind
          AND a.business_id IS NOT DISTINCT FROM CASE WHEN k.identity = 'business' THEN p_business_id END
    WHERE k.kind = p_kind;
$$;

CREATE OR REPLACE FUNCTION public.fn_email_event(p_outbox uuid, p_event text, p_detail text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    INSERT INTO public.email_events (outbox_id, event, detail) VALUES (p_outbox, p_event, left(p_detail, 500));
$$;

-- The one way an email is queued. Returns what happened: queued, skipped, off, cooldown,
-- duplicate or error. Never raises.
CREATE OR REPLACE FUNCTION public.fn_email_queue(
    p_kind text, p_business_id uuid, p_to text, p_name text, p_payload jsonb, p_dedupe text,
    p_user_id uuid DEFAULT NULL, p_customer_id uuid DEFAULT NULL, p_ref_type text DEFAULT NULL, p_ref_id uuid DEFAULT NULL,
    p_send_after timestamptz DEFAULT NULL, p_order_id uuid DEFAULT NULL, p_campaign_id uuid DEFAULT NULL,
    p_account_id uuid DEFAULT NULL, p_explicit boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.email_kinds;
    a record;
    v_to text := lower(trim(COALESCE(p_to, '')));
    v_status text := 'queued';
    v_reason text;
    v_id uuid;
    v_due timestamptz;
BEGIN
    SELECT * INTO k FROM public.email_kinds WHERE kind = p_kind;
    IF NOT FOUND THEN
        RAISE WARNING 'fn_email_queue: unknown kind %', p_kind;
        RETURN 'error';
    END IF;
    SELECT * INTO a FROM public.fn_email_automation(p_business_id, p_kind);
    IF NOT a.enabled AND NOT p_explicit THEN
        RETURN 'off';
    END IF;
    IF a.cooldown_hours > 0 AND NOT p_explicit AND EXISTS (
        SELECT 1 FROM public.email_outbox o
        WHERE o.kind = p_kind AND o.to_email = v_to AND o.business_id IS NOT DISTINCT FROM p_business_id
          AND o.status NOT IN ('skipped', 'failed')
          AND o.created_at > now() - make_interval(hours => a.cooldown_hours)) THEN
        RETURN 'cooldown';
    END IF;

    IF v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        v_status := 'skipped'; v_reason := 'No email address.';
    ELSIF EXISTS (SELECT 1 FROM public.email_suppressions s WHERE s.email = v_to) THEN
        v_status := 'skipped'; v_reason := 'This address bounced or reported spam before.';
    ELSIF k.purpose IN ('service', 'promotion') AND p_business_id IS NOT NULL
          AND NOT public.fn_contact_allowed(p_business_id, NULL, v_to, k.purpose) THEN
        v_status := 'skipped'; v_reason := 'The customer turned these emails off.';
    ELSIF k.purpose = 'staff' AND NOT k.mandatory AND p_user_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM public.email_user_optouts u WHERE u.user_id = p_user_id AND u.kind = p_kind) THEN
        v_status := 'skipped'; v_reason := 'They turned these emails off.';
    END IF;

    v_due := COALESCE(p_send_after, now()) + make_interval(mins => a.delay_minutes);
    INSERT INTO public.email_outbox (business_id, kind, purpose, to_email, to_name, user_id, customer_id, account_id,
                                     order_id, campaign_id, ref_type, ref_id, payload, dedupe_key, status, last_error,
                                     send_after, next_attempt_at, finished_at)
    VALUES (p_business_id, p_kind, k.purpose, NULLIF(v_to, ''), left(p_name, 120), p_user_id, p_customer_id, p_account_id,
            p_order_id, p_campaign_id, p_ref_type, p_ref_id,
            CASE WHEN v_status = 'skipped' THEN COALESCE(p_payload, '{}'::jsonb) - 'secret' ELSE COALESCE(p_payload, '{}'::jsonb) END,
            p_dedupe, v_status, v_reason, v_due, v_due, CASE WHEN v_status = 'skipped' THEN now() END)
    ON CONFLICT (dedupe_key) DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RETURN 'duplicate';
    END IF;
    PERFORM public.fn_email_event(v_id, v_status, v_reason);
    IF v_status = 'queued' AND k.instant AND v_due <= now() THEN
        -- pg_net sends after commit, so the sender sees this row; codes arrive in seconds.
        PERFORM public.run_email_drain();
    END IF;
    RETURN v_status;
EXCEPTION WHEN OTHERS THEN
    -- An email must never stop the sale, payment, invitation or sign-up that queued it.
    RAISE WARNING 'fn_email_queue % %: %', p_kind, p_dedupe, SQLERRM;
    RETURN 'error';
END;
$$;

-- 20261218003's entry point, kept for its triggers (orders, welcome, campaigns).
CREATE OR REPLACE FUNCTION public.fn_email_enqueue(
    p_business_id uuid, p_kind text, p_purpose text, p_to text, p_name text,
    p_customer_id uuid, p_account_id uuid, p_order_id uuid, p_campaign_id uuid,
    p_payload jsonb, p_dedupe text, p_send_after timestamptz DEFAULT now()
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_queue(p_kind, p_business_id, p_to, p_name, p_payload, p_dedupe,
        NULL, p_customer_id,
        CASE WHEN p_order_id IS NOT NULL THEN 'online_order' WHEN p_campaign_id IS NOT NULL THEN 'campaign' END,
        COALESCE(p_order_id, p_campaign_id), p_send_after, p_order_id, p_campaign_id, p_account_id,
        p_kind = 'promotion');
END;
$$;

-- An app user's email (the verified one first) and name.
CREATE OR REPLACE FUNCTION public.fn_email_user(p_user_id uuid)
RETURNS TABLE (email text, name text, auth_user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT lower(COALESCE(NULLIF(trim(u.verified_email), ''), NULLIF(trim(u.email), ''), a.email)), u.name, u.auth_user_id
    FROM public.users u LEFT JOIN auth.users a ON a.id = u.auth_user_id
    WHERE u.id = p_user_id;
$$;

-- Staff who get a staff email: active members in the roles chosen for it (Support and supplier
-- logins never). One row per person.
CREATE OR REPLACE FUNCTION public.fn_email_staff(p_business_id uuid, p_kind text)
RETURNS TABLE (user_id uuid, email text, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT DISTINCT ON (e.email) m.user_id, e.email, e.name
    FROM public.business_memberships m
    CROSS JOIN LATERAL public.fn_email_user(m.user_id) e
    WHERE m.business_id = p_business_id AND m.status = 'Active'
      AND m.role::text NOT IN ('Support', 'Supplier')
      AND m.role::text = ANY (COALESCE((SELECT recipient_roles FROM public.fn_email_automation(p_business_id, p_kind)), '{}'))
      AND e.email IS NOT NULL
    ORDER BY e.email, m.created_at;
$$;

-- The owner of the company a business or tenant belongs to.
CREATE OR REPLACE FUNCTION public.fn_email_tenant_owner(p_tenant_id uuid)
RETURNS TABLE (user_id uuid, email text, name text, business_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT t.owner_user_id, e.email, e.name,
           (SELECT b.id FROM public.businesses b WHERE b.tenant_id = t.id AND b.deleted_at IS NULL ORDER BY b.created_at LIMIT 1)
    FROM public.tenants t CROSS JOIN LATERAL public.fn_email_user(t.owner_user_id) e
    WHERE t.id = p_tenant_id;
$$;

-- ── 5. Documents: one payload for the email body and its PDF ──────────────────────────────
-- {doc: {type, title, number, date, party, details[[label,value]], lines[], totals[], total, paid,
--        balance, status, notes, filename}, shop}. Amounts are the record's own columns.
CREATE OR REPLACE FUNCTION public.fn_email_lines(p_rows jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$ SELECT COALESCE(p_rows, '[]'::jsonb) $$;

CREATE OR REPLACE FUNCTION public.fn_email_doc(p_type text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v jsonb;
    v_business uuid;
    v_cust public.customers;
BEGIN
    CASE p_type
    WHEN 'quote' THEN
        SELECT q.business_id, jsonb_build_object(
            'type', 'quote', 'title', 'Quotation', 'number', q.number, 'date', q.issue_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'For', 'name', q.customer_name, 'phone', q.customer_phone, 'email', c.email)),
            'details', jsonb_build_array(jsonb_build_array('Valid until', to_char(q.valid_until, 'DD Mon YYYY'))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'unit', l.unit, 'quantity', l.quantity,
                       'unitPrice', l.unit_price, 'total', l.line_total) ORDER BY l.position) FROM public.quote_lines l WHERE l.quote_id = q.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', q.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(q.vat_total, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(q.delivery_fee, 0))),
            'total', q.total, 'notes', NULLIF(concat_ws(E'\n', NULLIF(q.notes, ''), NULLIF(q.terms, '')), ''),
            'validUntil', q.valid_until, 'customerId', q.customer_id)
        INTO v_business, v
        FROM public.quotes q LEFT JOIN public.customers c ON c.id = q.customer_id WHERE q.id = p_id;
    WHEN 'sales_order' THEN
        SELECT o.business_id, jsonb_build_object(
            'type', 'sales_order', 'title', 'Order confirmation', 'number', o.number, 'date', o.order_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'For', 'name', o.customer_name, 'phone', o.customer_phone, 'email', c.email)),
            'details', jsonb_build_array(jsonb_build_array('Expected', COALESCE(to_char(o.expected_date, 'DD Mon YYYY'), ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'unit', l.unit, 'quantity', l.quantity,
                       'unitPrice', l.unit_price, 'total', l.line_total) ORDER BY l.position) FROM public.sales_order_lines l WHERE l.order_id = o.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', o.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(o.vat_total, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(o.delivery_fee, 0))),
            'total', o.total, 'notes', NULLIF(concat_ws(E'\n', NULLIF(o.notes, ''), NULLIF(o.terms, '')), ''),
            'expectedDate', o.expected_date, 'customerId', o.customer_id, 'cancelled', o.cancelled_at IS NOT NULL)
        INTO v_business, v
        FROM public.sales_orders o LEFT JOIN public.customers c ON c.id = o.customer_id WHERE o.id = p_id;
    WHEN 'sales_invoice' THEN
        SELECT i.business_id, jsonb_build_object(
            'type', 'sales_invoice', 'title', 'Invoice', 'number', i.number, 'date', i.issue_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Bill to', 'name', i.customer_name, 'phone', i.customer_phone, 'email', c.email)),
            'details', jsonb_build_array(jsonb_build_array('Due', to_char(i.due_date, 'DD Mon YYYY'))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'unit', l.unit, 'quantity', l.quantity,
                       'unitPrice', l.unit_price, 'total', l.line_total) ORDER BY l.position) FROM public.sales_invoice_lines l WHERE l.invoice_id = i.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', i.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(i.vat_total, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(i.delivery_fee, 0)),
                jsonb_build_object('label', 'Credited', 'amount', NULLIF(-i.amount_credited, 0)),
                jsonb_build_object('label', 'Refunded', 'amount', NULLIF(i.amount_refunded, 0))),
            'total', i.total, 'paid', i.amount_paid, 'balance', i.balance,
            'status', CASE i.status WHEN 'paid' THEN 'paid' WHEN 'part_paid' THEN 'part_paid' WHEN 'void' THEN 'void'
                                    WHEN 'credited' THEN 'credited' ELSE 'unpaid' END,
            'dueDate', i.due_date, 'notes', NULLIF(i.notes, ''), 'customerId', i.customer_id)
        INTO v_business, v
        FROM public.sales_invoices i LEFT JOIN public.customers c ON c.id = i.customer_id WHERE i.id = p_id;
    WHEN 'credit_note' THEN
        SELECT n.business_id, jsonb_build_object(
            'type', 'credit_note', 'title', 'Credit note', 'number', n.number, 'date', n.issue_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'For', 'name', n.customer_name, 'email', c.email)),
            'details', jsonb_build_array(
                jsonb_build_array('Against', COALESCE((SELECT si.number FROM public.sales_invoices si WHERE si.id = n.invoice_id),
                                                      CASE WHEN n.transaction_id IS NOT NULL THEN public.fn_receipt_number(n.transaction_id) END, '')),
                jsonb_build_array('Settled as', CASE n.settlement WHEN 'refund' THEN 'Refund' || COALESCE(' by ' || n.refund_method, '')
                                                                   WHEN 'credit' THEN 'Credit on account' ELSE COALESCE(n.settlement, '') END),
                jsonb_build_array('Reason', COALESCE(n.reason, ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'quantity', l.quantity, 'total', l.line_total))
                               FROM public.credit_note_lines l WHERE l.credit_note_id = n.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', n.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(n.vat_total, 0))),
            'total', n.total, 'customerId', n.customer_id)
        INTO v_business, v
        FROM public.credit_notes n LEFT JOIN public.customers c ON c.id = n.customer_id WHERE n.id = p_id;
    WHEN 'debt_invoice' THEN
        -- The issued document is the record (stored when the invoice was issued).
        SELECT i.business_id, jsonb_build_object(
            'type', 'debt_invoice', 'title', COALESCE(NULLIF(i.document->'texts'->>'title', ''), 'Invoice'),
            'number', COALESCE(i.invoice_no, i.number::text), 'date', i.issued_at,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Bill to', 'name', COALESCE(i.document->'to'->>'name', c.name),
                     'phone', i.document->'to'->>'phone', 'email', COALESCE(c.email, i.document->'to'->>'email'))),
            'details', jsonb_build_array(jsonb_build_array('Due', to_char(i.due_at, 'DD Mon YYYY'))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l->>'description', 'unit', l->>'unit',
                       'quantity', (l->>'quantity')::numeric, 'unitPrice', (l->>'unitPrice')::numeric, 'total', (l->>'amount')::numeric, 'date', l->>'date'))
                       FROM jsonb_array_elements(i.document->'lines') l), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', (i.document->'totals'->>'subtotal')::numeric),
                jsonb_build_object('label', 'Discount', 'amount', NULLIF(-(i.document->'totals'->>'discount')::numeric, 0)),
                jsonb_build_object('label', 'Tax', 'amount', NULLIF((i.document->'totals'->>'tax')::numeric, 0))),
            'total', (i.document->'totals'->>'subtotal')::numeric - COALESCE((i.document->'totals'->>'discount')::numeric, 0)
                     + COALESCE((i.document->'totals'->>'tax')::numeric, 0),
            'paid', (i.document->'totals'->>'paid')::numeric, 'balance', i.balance_due,
            'status', CASE WHEN i.balance_due <= 0 THEN 'paid' WHEN COALESCE((i.document->'totals'->>'paid')::numeric, 0) > 0 THEN 'part_paid' ELSE 'unpaid' END,
            'dueDate', i.due_at, 'notes', NULLIF(concat_ws(E'\n', NULLIF(i.document->'texts'->>'note', ''),
                                                          NULLIF(i.document->'texts'->>'paymentInstructions', '')), ''),
            'customerId', i.customer_id)
        INTO v_business, v
        FROM public.invoices i LEFT JOIN public.customers c ON c.id = i.customer_id WHERE i.id = p_id;
    WHEN 'receipt' THEN
        SELECT t.business_id, jsonb_build_object(
            'type', 'receipt', 'title', 'Receipt', 'number', public.fn_receipt_number(t.id), 'date', t.timestamp,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Customer', 'name', COALESCE(c.name, t.customer_name), 'email', c.email)),
            'details', jsonb_build_array(
                jsonb_build_array('Paid by', replace(replace(t.payment_method::text, '_', ' '), 'Credit Debt', 'On account')),
                jsonb_build_array('Payment code', COALESCE(t.reference_id, '')),
                jsonb_build_array('Served by', COALESCE(t.staff_name, ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', ti.product_name, 'unit', p.unit, 'quantity', ti.quantity,
                       'unitPrice', ti.unit_price, 'total', ti.line_total) ORDER BY ti.created_at)
                       FROM public.transaction_items ti LEFT JOIN public.products p ON p.id = ti.product_id
                       WHERE ti.transaction_id = t.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', t.total),
                jsonb_build_object('label', 'Discount', 'amount', NULLIF(-t.discount, 0)),
                jsonb_build_object('label', 'Tax', 'amount', NULLIF(t.tax, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(t.delivery_fee, 0))),
            'total', t.final_total,
            -- What is still owed comes from the credit record the books use, not from the sale row.
            'balance', COALESCE(cp.balance, 0),
            'paid', t.final_total - COALESCE(cp.balance, 0),
            'status', CASE WHEN COALESCE(cp.balance, 0) <= 0 THEN 'paid'
                           WHEN t.final_total - cp.balance > 0 THEN 'part_paid' ELSE 'unpaid' END,
            'customerId', t.customer_id)
        INTO v_business, v
        FROM public.transactions t
        LEFT JOIN public.customers c ON c.id = t.customer_id
        LEFT JOIN LATERAL (SELECT sum(x.balance) AS balance FROM public.credit_payments x WHERE x.transaction_id = t.id) cp ON true
        WHERE t.id = p_id AND t.deleted_at IS NULL;
    WHEN 'purchase_order' THEN
        SELECT pu.business_id, jsonb_build_object(
            'type', 'purchase_order', 'title', 'Purchase order', 'number', public.fn_purchase_ref(pu), 'date', COALESCE(pu.ordered_at, pu.date),
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Supplier', 'name', COALESCE(NULLIF(s.company, ''), pu.supplier_name),
                     'phone', s.phone, 'email', s.email)),
            'details', jsonb_build_array(
                jsonb_build_array('Ordered by', COALESCE(pu.created_by, '')),
                jsonb_build_array('Deliver by', COALESCE(to_char(pu.supplier_expected_date, 'DD Mon YYYY'), ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', it.name, 'unit', it.unit, 'quantity', it.quantity,
                       'unitPrice', it.price, 'total', round(it.quantity * it.price, 2)) ORDER BY it.created_at)
                       FROM public.purchase_items it WHERE it.purchase_id = pu.id), '[]'),
            'totals', '[]'::jsonb,
            'total', COALESCE(pu.approved_amount, pu.total_amount), 'notes', NULLIF(pu.notes, ''),
            'supplierId', pu.supplier_id, 'supplierName', COALESCE(NULLIF(s.company, ''), pu.supplier_name))
        INTO v_business, v
        FROM public.purchases pu LEFT JOIN public.suppliers s ON s.id = pu.supplier_id WHERE pu.id = p_id;
    WHEN 'statement' THEN
        SELECT * INTO v_cust FROM public.customers WHERE id = p_id AND deleted_at IS NULL;
        IF FOUND THEN
            v_business := v_cust.business_id;
            v := jsonb_build_object(
                'type', 'statement', 'title', 'Account statement',
                'number', COALESCE(NULLIF(v_cust.account_number, ''), upper(left(replace(v_cust.id::text, '-', ''), 8))),
                'date', current_date,
                'party', jsonb_strip_nulls(jsonb_build_object('label', 'Customer', 'name', v_cust.name, 'phone', v_cust.phone, 'email', v_cust.email)),
                'details', jsonb_build_array(jsonb_build_array('Period', to_char(current_date - 90, 'DD Mon YYYY') || ' to ' || to_char(current_date, 'DD Mon YYYY'))),
                'period', to_char(current_date - 90, 'DD Mon YYYY') || ' to ' || to_char(current_date, 'DD Mon YYYY'),
                'statement', true,
                'opening', COALESCE((SELECT l.debt_balance FROM public.customer_ledger l
                                     WHERE l.customer_id = v_cust.id AND l.created_at < current_date - 90
                                     ORDER BY l.created_at DESC LIMIT 1), 0),
                'lines', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'at') FROM (
                    SELECT jsonb_build_object('at', l.created_at, 'date', to_char(l.created_at AT TIME ZONE 'Africa/Nairobi', 'DD Mon'),
                           'name', initcap(replace(l.type, '_', ' ')) || COALESCE(' ' || NULLIF(l.ref_no, ''), ''),
                           'total', l.amount, 'balanceAfter', l.debt_balance) AS x
                    FROM public.customer_ledger l
                    WHERE l.customer_id = v_cust.id AND l.created_at >= current_date - 90
                    ORDER BY l.created_at DESC LIMIT 200) y), '[]'),
                'totals', jsonb_build_array(jsonb_build_object('label', 'Wallet', 'amount', NULLIF(v_cust.wallet_balance, 0))),
                'total', v_cust.debt_balance, 'balance', v_cust.debt_balance,
                'status', CASE WHEN v_cust.debt_balance > 0 THEN 'unpaid' ELSE 'paid' END,
                'customerId', v_cust.id);
        END IF;
    WHEN 'subscription_receipt' THEN
        SELECT NULL::uuid, jsonb_build_object(
            'type', 'subscription_receipt', 'title', 'Subscription receipt',
            'number', 'SUB-' || upper(left(replace(pp.id::text, '-', ''), 8)), 'date', pp.paid_on,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Company', 'name', t.name)),
            'details', jsonb_build_array(
                jsonb_build_array('Plan', COALESCE(pl.name, pp.plan_code, '')),
                jsonb_build_array('Covers', COALESCE(to_char(pp.period_from, 'DD Mon YYYY') || ' to ' || to_char(pp.period_to, 'DD Mon YYYY'), '')),
                jsonb_build_array('Paid by', COALESCE(pp.method, '')),
                jsonb_build_array('Reference', COALESCE(pp.reference, ''))),
            'lines', jsonb_build_array(jsonb_build_object('name', COALESCE(pl.name, pp.plan_code, 'Subscription') ||
                        COALESCE(' (' || pp.billing_cycle || ')', ''), 'quantity', 1, 'unitPrice', pp.amount, 'total', pp.amount)),
            'totals', '[]'::jsonb, 'total', pp.amount, 'paid', pp.amount, 'balance', 0, 'status', 'paid',
            'planName', COALESCE(pl.name, pp.plan_code), 'periodEnd', pp.period_to, 'tenantId', pp.tenant_id)
        INTO v_business, v
        FROM public.platform_payments pp
        JOIN public.tenants t ON t.id = pp.tenant_id
        LEFT JOIN public.plans pl ON pl.code = pp.plan_code
        WHERE pp.id = p_id AND pp.voided_at IS NULL;
    ELSE
        RAISE EXCEPTION 'Unknown document type %', p_type;
    END CASE;

    IF v IS NULL THEN
        RETURN NULL;
    END IF;
    -- Totals with no amount are dropped; the file is named after the document's own number.
    v := v || jsonb_build_object(
        'totals', COALESCE((SELECT jsonb_agg(t) FROM jsonb_array_elements(v->'totals') t WHERE t->'amount' <> 'null'::jsonb), '[]'),
        'details', COALESCE((SELECT jsonb_agg(d) FROM jsonb_array_elements(v->'details') d WHERE d->>1 <> ''), '[]'),
        'filename', CASE WHEN p_type = 'statement' THEN 'STATEMENT-' ELSE '' END
                    || regexp_replace(COALESCE(v->>'number', p_type), '[^A-Za-z0-9._-]+', '-', 'g')
                    || CASE WHEN p_type = 'statement' THEN '-' || to_char(current_date, 'YYYYMMDD') ELSE '' END || '.pdf',
        'businessId', v_business);
    RETURN jsonb_build_object('doc', v, 'shop', CASE WHEN v_business IS NOT NULL THEN public.fn_email_shop(v_business) END);
END;
$$;

-- ── 6. Staff send a document ──────────────────────────────────────────────────────────────
-- The only way the app emails a document. The record's own business is checked against the
-- caller's permission, so a document never leaves its business, and the recipient defaults to the
-- record's own customer or supplier.
CREATE OR REPLACE FUNCTION public.staff_email_document(p_type text, p_id uuid, p_to text DEFAULT NULL, p_message text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_payload jsonb;
    v_doc jsonb;
    v_business uuid;
    v_kind text;
    v_to text;
    v_name text;
    v_status text;
    v_ref text := p_type;
BEGIN
    v_kind := CASE p_type
        WHEN 'quote' THEN 'quote_sent' WHEN 'sales_order' THEN 'sales_order_sent'
        WHEN 'sales_invoice' THEN 'sales_invoice_sent' WHEN 'debt_invoice' THEN 'debt_invoice_sent'
        WHEN 'credit_note' THEN 'credit_note_sent' WHEN 'receipt' THEN 'sale_receipt'
        WHEN 'purchase_order' THEN 'purchase_order' WHEN 'statement' THEN 'customer_statement' END;
    IF v_kind IS NULL THEN
        RAISE EXCEPTION 'This document can''t be emailed.';
    END IF;
    v_payload := public.fn_email_doc(p_type, p_id);
    v_doc := v_payload->'doc';
    v_business := (v_doc->>'businessId')::uuid;
    IF v_payload IS NULL OR v_business IS NULL THEN
        RAISE EXCEPTION 'That document was not found.';
    END IF;
    PERFORM public.assert_business_member(v_business);
    CASE p_type
        WHEN 'quote' THEN PERFORM public.assert_permission(v_business, 'quotes.manage');
        WHEN 'sales_order' THEN PERFORM public.assert_permission(v_business, 'sales_orders.manage', 'quotes.manage');
        WHEN 'sales_invoice', 'credit_note' THEN PERFORM public.assert_permission(v_business, 'invoices.manage');
        WHEN 'debt_invoice' THEN PERFORM public.assert_permission(v_business, 'invoices.manage', 'customers.debts');
        WHEN 'receipt' THEN PERFORM public.assert_permission(v_business, 'orders.view');
        WHEN 'purchase_order' THEN PERFORM public.assert_permission(v_business, 'purchases.create', 'purchases.update');
        WHEN 'statement' THEN PERFORM public.assert_permission(v_business, 'customers.debts', 'customers.manage');
    END CASE;

    v_to := lower(trim(COALESCE(NULLIF(trim(p_to), ''), v_doc->'party'->>'email', '')));
    IF v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter the email address to send it to.';
    END IF;
    v_name := v_doc->'party'->>'name';
    IF NULLIF(trim(COALESCE(p_message, '')), '') IS NOT NULL THEN
        v_payload := v_payload || jsonb_build_object('message', left(trim(p_message), 1000));
    END IF;
    v_payload := v_payload || jsonb_build_object('sentBy', (SELECT name FROM public.users WHERE id = public.fn_my_user_id()));

    v_status := public.fn_email_queue(v_kind, v_business, v_to, v_name, v_payload,
        -- One send a minute per document and address: a double tap doesn't send twice.
        'doc:' || p_type || ':' || p_id || ':' || v_to || ':' || floor(extract(epoch FROM now()) / 60)::bigint,
        NULL, (v_doc->>'customerId')::uuid, v_ref, p_id, NULL, NULL, NULL, NULL, true);

    IF p_type = 'quote' AND v_status = 'queued' THEN
        UPDATE public.quotes SET status = 'sent', sent_at = COALESCE(sent_at, now()), updated_at = now()
        WHERE id = p_id AND status = 'draft';
    END IF;
    RETURN jsonb_build_object('status', v_status, 'to', v_to,
        'message', CASE v_status
            WHEN 'queued' THEN 'Sending to ' || v_to || '.'
            WHEN 'duplicate' THEN 'Already sending to ' || v_to || '.'
            WHEN 'skipped' THEN (SELECT last_error FROM public.email_outbox WHERE ref_id = p_id AND to_email = v_to ORDER BY created_at DESC LIMIT 1)
            ELSE 'The email could not be queued. Try again.' END);
END;
$$;

-- ── 7. Events that send emails ────────────────────────────────────────────────────────────
-- 7a. Invitations. The plain code exists only while the row is being inserted: keep it for the
-- AFTER trigger (this transaction only), which queues the email with it in payload.secret.
CREATE OR REPLACE FUNCTION public.fn_email_invite_keep_code() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.invitation_token IS NOT NULL AND NEW.invitation_token !~ '^[0-9a-f]{64}$' THEN
        PERFORM set_config('isms.ic_' || replace(NEW.id::text, '-', ''), public.fn_code_clean(NEW.invitation_token), true);
    END IF;
    RETURN NEW;
END;
$$;
-- Named to run before trg_hash_invitation_token (triggers fire in name order).
DROP TRIGGER IF EXISTS trg_email_aa_invite_code ON public.invitations;
CREATE TRIGGER trg_email_aa_invite_code BEFORE INSERT ON public.invitations
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_invite_keep_code();

CREATE OR REPLACE FUNCTION public.fn_email_invitation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_code text := NULLIF(current_setting('isms.ic_' || replace(NEW.id::text, '-', ''), true), '');
    v_inviter text;
BEGIN
    IF v_code IS NULL OR NEW.status <> 'Pending' THEN
        RETURN NULL;
    END IF;
    SELECT name INTO v_inviter FROM public.users WHERE id = NEW.invited_by;
    PERFORM public.fn_email_queue('invitation', NEW.business_id, NEW.email, NEW.name,
        jsonb_build_object(
            'shop', public.fn_email_shop(NEW.business_id),
            'platform', public.fn_email_platform(),
            'inviter', v_inviter, 'role', NEW.role, 'expiresAt', NEW.expires_at,
            'supplier', (SELECT COALESCE(NULLIF(s.company, ''), s.name) FROM public.suppliers s WHERE s.id = NEW.supplier_id),
            'existingAccount', EXISTS (SELECT 1 FROM auth.users a WHERE lower(a.email) = lower(NEW.email)),
            'message', NULLIF(current_setting('isms.invite_message', true), ''),
            'secret', jsonb_build_object('code', v_code)),
        'invite:' || NEW.id, NEW.invited_by, NULL, 'invitation', NEW.id);
    PERFORM set_config('isms.ic_' || replace(NEW.id::text, '-', ''), '', true);
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_invitation ON public.invitations;
CREATE TRIGGER trg_email_invitation AFTER INSERT ON public.invitations
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_invitation();

-- An invitation that goes away: at commit, joined (tell the inviter), replaced by a new code
-- (nothing), or removed while still open (tell the invited person).
CREATE OR REPLACE FUNCTION public.fn_email_invitation_gone() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_member record;
    v_inviter record;
BEGIN
    IF lower(COALESCE(OLD.email, '')) = '' THEN
        RETURN NULL;
    END IF;
    -- Its code no longer works, so an invitation email still waiting is not sent.
    UPDATE public.email_outbox SET status = 'skipped', payload = payload - 'secret', finished_at = now(),
           last_error = 'The invitation was replaced or removed before this was sent.'
    WHERE ref_type = 'invitation' AND ref_id = OLD.id AND kind = 'invitation' AND status = 'queued';
    IF EXISTS (SELECT 1 FROM public.invitations i WHERE i.business_id = OLD.business_id AND lower(i.email) = lower(OLD.email)
               AND i.supplier_id IS NOT DISTINCT FROM OLD.supplier_id) THEN
        RETURN NULL;
    END IF;
    SELECT u.id, u.name INTO v_member FROM public.users u
    LEFT JOIN auth.users a ON a.id = u.auth_user_id
    WHERE lower(COALESCE(u.verified_email, u.email, a.email)) = lower(OLD.email)
      AND (EXISTS (SELECT 1 FROM public.business_memberships m WHERE m.user_id = u.id AND m.business_id = OLD.business_id AND m.status = 'Active')
           OR (OLD.supplier_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.supplier_accounts sa WHERE sa.user_id = u.id
                                                       AND sa.supplier_id = OLD.supplier_id AND sa.status = 'active')))
    LIMIT 1;
    IF v_member.id IS NOT NULL THEN
        SELECT * INTO v_inviter FROM public.fn_email_user(OLD.invited_by);
        IF v_inviter.email IS NOT NULL AND OLD.invited_by IS DISTINCT FROM v_member.id THEN
            PERFORM public.fn_email_queue('invitation_accepted', OLD.business_id, v_inviter.email, v_inviter.name,
                jsonb_build_object('shop', public.fn_email_shop(OLD.business_id), 'platform', public.fn_email_platform(),
                                   'member', COALESCE(v_member.name, OLD.name), 'role', OLD.role),
                'invite:' || OLD.id || ':accepted', OLD.invited_by, NULL, 'invitation', OLD.id);
        END IF;
    ELSIF OLD.status = 'Pending' AND OLD.expires_at > now() THEN
        PERFORM public.fn_email_queue('invitation_revoked', OLD.business_id, OLD.email, OLD.name,
            jsonb_build_object('shop', public.fn_email_shop(OLD.business_id), 'platform', public.fn_email_platform()),
            'invite:' || OLD.id || ':revoked', NULL, NULL, 'invitation', OLD.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_invitation_gone ON public.invitations;
CREATE CONSTRAINT TRIGGER trg_email_invitation_gone AFTER DELETE ON public.invitations
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_email_invitation_gone();

-- create_invitation with the inviter's optional note (it goes in the email). The old 5-argument
-- call still works: the note is optional.
DO $$
DECLARE
    v_def text;
BEGIN
    IF to_regprocedure('public.create_invitation(uuid, text, text, text, text, text)') IS NULL THEN
        v_def := pg_get_functiondef('public.create_invitation(uuid, text, text, text, text)'::regprocedure);
        v_def := replace(v_def, 'p_role text DEFAULT ''Staff''::text)', 'p_role text DEFAULT ''Staff''::text, p_message text DEFAULT NULL::text)');
        v_def := replace(v_def, E'BEGIN\n    IF NOT public.has_permission(p_business_id, ''staff.invite''',
            E'BEGIN\n    PERFORM set_config(''isms.invite_message'', left(btrim(COALESCE(p_message, '''')), 500), true);\n    IF NOT public.has_permission(p_business_id, ''staff.invite''');
        IF v_def NOT LIKE '%p_message text DEFAULT%' OR v_def NOT LIKE '%isms.invite_message%' THEN
            RAISE EXCEPTION 'create_invitation changed shape; update 20261223001 by hand.';
        END IF;
        DROP FUNCTION public.create_invitation(uuid, text, text, text, text);
        EXECUTE v_def;
    END IF;
END $$;
ALTER FUNCTION public.create_invitation(uuid, text, text, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_invitation(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invitation(uuid, text, text, text, text, text) TO authenticated, service_role;

-- 7b. Team changes.
CREATE OR REPLACE FUNCTION public.fn_email_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r record;
    v_who record;
    v_base jsonb;
BEGIN
    IF COALESCE(NEW.role, OLD.role)::text IN ('Support', 'Supplier') THEN
        RETURN NULL;
    END IF;
    v_base := jsonb_build_object('shop', public.fn_email_shop(COALESCE(NEW.business_id, OLD.business_id)),
                                 'platform', public.fn_email_platform());
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'Active' THEN
            SELECT * INTO v_who FROM public.fn_email_user(OLD.user_id);
            PERFORM public.fn_email_queue('member_removed', OLD.business_id, v_who.email, v_who.name, v_base,
                'member:' || OLD.id || ':removed:' || txid_current(), OLD.user_id, NULL, 'membership', OLD.id);
        END IF;
        RETURN NULL;
    END IF;

    SELECT * INTO v_who FROM public.fn_email_user(NEW.user_id);
    IF NEW.status = 'Active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Active') AND NEW.role::text <> 'Owner' THEN
        FOR r IN SELECT * FROM public.fn_email_staff(NEW.business_id, 'member_joined') s WHERE s.user_id <> NEW.user_id LOOP
            PERFORM public.fn_email_queue('member_joined', NEW.business_id, r.email, r.name,
                v_base || jsonb_build_object('member', v_who.name, 'role', NEW.role),
                'member:' || NEW.id || ':joined:' || r.user_id || ':' || txid_current(), r.user_id, NULL, 'membership', NEW.id);
        END LOOP;
    ELSIF TG_OP = 'UPDATE' AND OLD.status = 'Active' AND NEW.status <> 'Active' THEN
        PERFORM public.fn_email_queue('member_removed', NEW.business_id, v_who.email, v_who.name, v_base,
            'member:' || NEW.id || ':removed:' || txid_current(), NEW.user_id, NULL, 'membership', NEW.id);
    ELSIF TG_OP = 'UPDATE' AND NEW.status = 'Active' AND OLD.role IS DISTINCT FROM NEW.role THEN
        PERFORM public.fn_email_queue('role_changed', NEW.business_id, v_who.email, v_who.name,
            v_base || jsonb_build_object('oldRole', OLD.role, 'newRole', NEW.role),
            'member:' || NEW.id || ':role:' || NEW.role || ':' || txid_current(), NEW.user_id, NULL, 'membership', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_membership ON public.business_memberships;
CREATE TRIGGER trg_email_membership AFTER INSERT OR UPDATE OF status, role OR DELETE ON public.business_memberships
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_membership();

-- 7c. A new business: at commit, when its owner's membership exists.
CREATE OR REPLACE FUNCTION public.fn_email_business_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner record;
BEGIN
    SELECT e.* INTO v_owner FROM public.business_memberships m CROSS JOIN LATERAL public.fn_email_user(m.user_id) e
    WHERE m.business_id = NEW.id AND m.role = 'Owner' ORDER BY m.created_at LIMIT 1;
    IF v_owner.email IS NOT NULL THEN
        PERFORM public.fn_email_queue('business_created', NEW.id, v_owner.email, v_owner.name,
            jsonb_build_object('shop', public.fn_email_shop(NEW.id), 'platform', public.fn_email_platform()),
            'business:' || NEW.id || ':created', NULL, NULL, 'business', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_business_created ON public.businesses;
CREATE CONSTRAINT TRIGGER trg_email_business_created AFTER INSERT ON public.businesses
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_email_business_created();

-- 7d. Accounts and security (app accounts only; website customers belong to their shop).
CREATE OR REPLACE FUNCTION public.fn_email_account_ready() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NULLIF(trim(NEW.verified_email), '') IS NOT NULL
       AND (TG_OP = 'INSERT' OR NULLIF(trim(OLD.verified_email), '') IS NULL) THEN
        PERFORM public.fn_email_queue('account_created', NULL, NEW.verified_email, NEW.name,
            jsonb_build_object('platform', public.fn_email_platform(), 'userEmail', lower(NEW.verified_email)),
            'user:' || NEW.id || ':created', NEW.id, NULL, 'user', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_account_ready ON public.users;
CREATE TRIGGER trg_email_account_ready AFTER INSERT OR UPDATE OF verified_email ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_account_ready();

CREATE OR REPLACE FUNCTION public.fn_email_auth_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user record;
BEGIN
    SELECT u.id, u.name INTO v_user FROM public.users u WHERE u.auth_user_id = NEW.id;
    IF v_user.id IS NULL THEN
        RETURN NULL;
    END IF;
    IF OLD.encrypted_password IS NOT NULL AND NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
        PERFORM public.fn_email_queue('password_changed', NULL, NEW.email, v_user.name,
            jsonb_build_object('platform', public.fn_email_platform(), 'at', now()),
            'auth:' || NEW.id || ':password:' || txid_current(), v_user.id, NULL, 'user', v_user.id);
    END IF;
    IF OLD.email IS NOT NULL AND lower(NEW.email) IS DISTINCT FROM lower(OLD.email) THEN
        PERFORM public.fn_email_queue('email_changed', NULL, OLD.email, v_user.name,
            jsonb_build_object('platform', public.fn_email_platform(), 'at', now(), 'newEmail', public.fn_mask_email(NEW.email)),
            'auth:' || NEW.id || ':email:' || txid_current(), v_user.id, NULL, 'user', v_user.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_auth_change ON auth.users;
CREATE TRIGGER trg_email_auth_change AFTER UPDATE OF encrypted_password, email ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_auth_change();

-- A sign-in from a device (browser/app name) this account never used. The first device ever
-- is only remembered.
CREATE OR REPLACE FUNCTION public.fn_email_new_device() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_key text := md5(COALESCE(NEW.user_agent, ''));
    v_user record;
    v_known boolean;
    v_any boolean;
BEGIN
    SELECT EXISTS (SELECT 1 FROM public.login_devices d WHERE d.auth_user_id = NEW.user_id),
           EXISTS (SELECT 1 FROM public.login_devices d WHERE d.auth_user_id = NEW.user_id AND d.device_key = v_key)
    INTO v_any, v_known;
    INSERT INTO public.login_devices (auth_user_id, device_key) VALUES (NEW.user_id, v_key)
    ON CONFLICT (auth_user_id, device_key) DO UPDATE SET last_seen = now();
    IF v_any AND NOT v_known THEN
        SELECT u.id, u.name, a.email INTO v_user FROM public.users u JOIN auth.users a ON a.id = u.auth_user_id
        WHERE u.auth_user_id = NEW.user_id;
        IF v_user.id IS NOT NULL THEN
            PERFORM public.fn_email_queue('new_device_login', NULL, v_user.email, v_user.name,
                jsonb_build_object('platform', public.fn_email_platform(), 'at', now(),
                                   'userAgent', left(NEW.user_agent, 300), 'ip', host(NEW.ip)),
                'auth:' || NEW.user_id || ':device:' || v_key, v_user.id, NULL, 'user', v_user.id);
        END IF;
    END IF;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_email_new_device: %', SQLERRM;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_new_device ON auth.sessions;
CREATE TRIGGER trg_email_new_device AFTER INSERT ON auth.sessions
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_new_device();

-- 7e. Subscription.
CREATE OR REPLACE FUNCTION public.fn_email_platform_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner record;
    v_doc jsonb;
BEGIN
    IF NEW.voided_at IS NOT NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(NEW.tenant_id);
    v_doc := public.fn_email_doc('subscription_receipt', NEW.id);
    IF v_owner.email IS NOT NULL AND v_doc IS NOT NULL THEN
        PERFORM public.fn_email_queue('subscription_payment_received', NULL, v_owner.email, v_owner.name,
            v_doc || jsonb_build_object('platform', public.fn_email_platform()),
            'platform_payment:' || NEW.id, v_owner.user_id, NULL, 'platform_payment', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_platform_payment ON public.platform_payments;
CREATE TRIGGER trg_email_platform_payment AFTER INSERT ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_platform_payment();

CREATE OR REPLACE FUNCTION public.fn_email_subscription() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner record;
    v_base jsonb;
    v_old public.plans;
    v_new public.plans;
BEGIN
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(NEW.tenant_id);
    IF v_owner.email IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_new FROM public.plans WHERE code = NEW.plan_code;
    v_base := jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(v_new.name, NEW.plan_code),
                                 'paidUntil', NEW.paid_before);
    IF NEW.status = 'suspended' AND OLD.status IS DISTINCT FROM 'suspended' THEN
        PERFORM public.fn_email_queue('subscription_suspended', NULL, v_owner.email, v_owner.name, v_base,
            'tenant:' || NEW.tenant_id || ':suspended:' || txid_current(), v_owner.user_id, NULL, 'tenant', NEW.tenant_id);
    ELSIF OLD.status = 'suspended' AND NEW.status <> 'suspended' THEN
        PERFORM public.fn_email_queue('subscription_reactivated', NULL, v_owner.email, v_owner.name, v_base,
            'tenant:' || NEW.tenant_id || ':reactivated:' || txid_current(), v_owner.user_id, NULL, 'tenant', NEW.tenant_id);
    END IF;
    IF NEW.plan_code IS DISTINCT FROM OLD.plan_code THEN
        SELECT * INTO v_old FROM public.plans WHERE code = OLD.plan_code;
        PERFORM public.fn_email_queue('subscription_plan_changed', NULL, v_owner.email, v_owner.name,
            v_base || jsonb_build_object('oldPlan', COALESCE(v_old.name, OLD.plan_code),
                'change', CASE WHEN COALESCE(v_new.monthly_price, 0) > COALESCE(v_old.monthly_price, 0) THEN 'upgraded'
                               WHEN COALESCE(v_new.monthly_price, 0) < COALESCE(v_old.monthly_price, 0) THEN 'downgraded'
                               ELSE 'changed' END),
            'tenant:' || NEW.tenant_id || ':plan:' || NEW.plan_code || ':' || txid_current(), v_owner.user_id, NULL, 'tenant', NEW.tenant_id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_subscription ON public.tenant_subscriptions;
CREATE TRIGGER trg_email_subscription AFTER UPDATE OF status, plan_code ON public.tenant_subscriptions
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_subscription();

-- 7f. Sales and customer money.
CREATE OR REPLACE FUNCTION public.fn_email_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_payload jsonb;
    v_cust public.customers;
BEGIN
    IF NEW.customer_id IS NULL OR NEW.deleted_at IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.online_orders o WHERE o.transaction_id = NEW.id) THEN
        RETURN NULL;   -- website orders have their own emails
    END IF;
    IF NOT (SELECT enabled FROM public.fn_email_automation(NEW.business_id, 'sale_receipt')) THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_cust FROM public.customers WHERE id = NEW.customer_id;
    IF trim(COALESCE(v_cust.email, '')) = '' THEN
        RETURN NULL;
    END IF;
    v_payload := public.fn_email_doc('receipt', NEW.id);
    IF v_payload IS NOT NULL THEN
        PERFORM public.fn_email_queue('sale_receipt', NEW.business_id, v_cust.email, v_cust.name, v_payload,
            'sale:' || NEW.id || ':receipt', NULL, v_cust.id, 'receipt', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_sale ON public.transactions;
CREATE CONSTRAINT TRIGGER trg_email_sale AFTER INSERT ON public.transactions
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_email_sale();

CREATE OR REPLACE FUNCTION public.fn_email_debt_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_cust public.customers;
BEGIN
    SELECT * INTO v_cust FROM public.customers WHERE id = NEW.customer_id AND deleted_at IS NULL;
    IF trim(COALESCE(v_cust.email, '')) = '' THEN
        RETURN NULL;
    END IF;
    PERFORM public.fn_email_queue('debt_payment_received', NEW.business_id, v_cust.email, v_cust.name,
        jsonb_build_object('shop', public.fn_email_shop(NEW.business_id), 'amount', NEW.amount_paid,
                           'balance', NEW.remaining_debt, 'method', NEW.payment_method, 'at', NEW.created_at),
        'debt_payment:' || NEW.id, NULL, v_cust.id, 'debt_payment', NEW.id);
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_debt_payment ON public.debt_payments;
CREATE TRIGGER trg_email_debt_payment AFTER INSERT ON public.debt_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_debt_payment();

-- 7g. Buying.
CREATE OR REPLACE FUNCTION public.fn_email_purchase() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r record;
    v_doc jsonb;
    v_req record;
    v_base jsonb;
BEGIN
    v_doc := public.fn_email_doc('purchase_order', NEW.id);
    IF v_doc IS NULL THEN
        RETURN NULL;
    END IF;
    v_base := jsonb_build_object('shop', v_doc->'shop', 'doc', v_doc->'doc', 'requestedBy', NEW.created_by,
                                 'reason', NEW.reject_reason);
    IF NEW.status = 'Awaiting approval' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
        FOR r IN SELECT * FROM public.fn_email_staff(NEW.business_id, 'purchase_approval_requested')
                 WHERE user_id IS DISTINCT FROM NEW.requested_by_user_id LOOP
            PERFORM public.fn_email_queue('purchase_approval_requested', NEW.business_id, r.email, r.name, v_base,
                'purchase:' || NEW.id || ':approval:' || r.user_id || ':' || txid_current(), r.user_id, NULL, 'purchase', NEW.id);
        END LOOP;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.status = 'Ordered' AND OLD.status IS DISTINCT FROM 'Ordered' THEN
        IF OLD.status = 'Awaiting approval' AND NEW.requested_by_user_id IS NOT NULL THEN
            SELECT * INTO v_req FROM public.fn_email_user(NEW.requested_by_user_id);
            PERFORM public.fn_email_queue('purchase_approved', NEW.business_id, v_req.email, v_req.name, v_base,
                'purchase:' || NEW.id || ':approved', NEW.requested_by_user_id, NULL, 'purchase', NEW.id);
        END IF;
        PERFORM public.fn_email_queue('purchase_order', NEW.business_id, v_doc->'doc'->'party'->>'email',
            v_doc->'doc'->'party'->>'name', v_doc, 'purchase:' || NEW.id || ':ordered', NULL, NULL, 'purchase_order', NEW.id);
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.rejected_at IS NOT NULL AND OLD.rejected_at IS DISTINCT FROM NEW.rejected_at
       AND NEW.requested_by_user_id IS NOT NULL THEN
        SELECT * INTO v_req FROM public.fn_email_user(NEW.requested_by_user_id);
        PERFORM public.fn_email_queue('purchase_rejected', NEW.business_id, v_req.email, v_req.name, v_base,
            'purchase:' || NEW.id || ':rejected:' || NEW.rejected_at, NEW.requested_by_user_id, NULL, 'purchase', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_purchase ON public.purchases;
CREATE TRIGGER trg_email_purchase AFTER INSERT OR UPDATE OF status, rejected_at ON public.purchases
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_purchase();

CREATE OR REPLACE FUNCTION public.fn_email_supplier_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_s public.suppliers;
BEGIN
    IF NEW.voided_at IS NOT NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_s FROM public.suppliers WHERE id = NEW.supplier_id;
    IF trim(COALESCE(v_s.email, '')) = '' THEN
        RETURN NULL;
    END IF;
    PERFORM public.fn_email_queue('supplier_payment_sent', NEW.business_id, v_s.email, COALESCE(NULLIF(v_s.company, ''), v_s.name),
        jsonb_build_object('shop', public.fn_email_shop(NEW.business_id), 'amount', NEW.amount, 'method', NEW.method,
                           'reference', NEW.reference, 'at', NEW.paid_at,
                           'supplierName', COALESCE(NULLIF(v_s.company, ''), v_s.name, NEW.supplier_name),
                           'purchaseRef', (SELECT public.fn_purchase_ref(p) FROM public.purchases p WHERE p.id = NEW.purchase_id)),
        'supplier_payment:' || NEW.id, NULL, NULL, 'supplier_payment', NEW.id);
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_supplier_payment ON public.supplier_payments;
CREATE TRIGGER trg_email_supplier_payment AFTER INSERT ON public.supplier_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_supplier_payment();

-- ── 8. Daily emails (hourly job; dedupe keys make each one once a day) ────────────────────
CREATE OR REPLACE FUNCTION public.run_email_schedules(p_now timestamptz DEFAULT now()) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b record;
    r record;
    t record;
    v_items jsonb;
    v_today date := (p_now AT TIME ZONE 'Africa/Nairobi')::date;
    v_hour integer := extract(hour FROM p_now AT TIME ZONE 'Africa/Nairobi');
    v_n integer := 0;
BEGIN
    IF v_hour >= 7 THEN
        -- Low stock: one list per business per day, to the chosen roles.
        FOR b IN SELECT DISTINCT p.business_id FROM public.products p
                 WHERE p.deleted_at IS NULL AND p.min_stock IS NOT NULL AND p.stock <= p.min_stock LOOP
            SELECT jsonb_agg(jsonb_build_object('name', p.name, 'stock', p.stock, 'unit', p.unit, 'min', p.min_stock)
                             ORDER BY (p.stock > 0), p.name)
            INTO v_items
            FROM (SELECT * FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                  AND p.min_stock IS NOT NULL AND p.stock <= p.min_stock ORDER BY (p.stock > 0), p.name LIMIT 60) p;
            FOR r IN SELECT * FROM public.fn_email_staff(b.business_id, 'low_stock_digest') LOOP
                PERFORM public.fn_email_queue('low_stock_digest', b.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(b.business_id), 'items', v_items,
                        'total', (SELECT count(*) FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                                  AND p.min_stock IS NOT NULL AND p.stock <= p.min_stock),
                        'out', (SELECT count(*) FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                                AND p.min_stock IS NOT NULL AND p.stock <= 0)),
                    'low_stock:' || b.business_id || ':' || r.user_id || ':' || v_today, r.user_id);
                v_n := v_n + 1;
            END LOOP;
        END LOOP;

        -- Till payments nobody matched for over an hour.
        FOR b IN SELECT tp.business_id, count(*) AS n, sum(tp.amount - COALESCE(tp.allocated, 0)) AS amount
                 FROM public.mpesa_till_payments tp
                 WHERE tp.status IN ('unclaimed', 'partial') AND tp.created_at < p_now - interval '1 hour'
                 GROUP BY tp.business_id LOOP
            FOR r IN SELECT * FROM public.fn_email_staff(b.business_id, 'unclaimed_payments_digest') LOOP
                PERFORM public.fn_email_queue('unclaimed_payments_digest', b.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(b.business_id), 'count', b.n, 'amount', b.amount),
                    'unclaimed:' || b.business_id || ':' || r.user_id || ':' || v_today, r.user_id);
                v_n := v_n + 1;
            END LOOP;
        END LOOP;

        -- Balance reminders on Mondays, where a business turned them on.
        IF extract(isodow FROM v_today) = 1 THEN
            FOR r IN SELECT c.* FROM public.customers c
                     WHERE c.deleted_at IS NULL AND c.debt_balance > 0 AND trim(COALESCE(c.email, '')) <> ''
                       AND (SELECT enabled FROM public.fn_email_automation(c.business_id, 'debt_reminder')) LOOP
                PERFORM public.fn_email_queue('debt_reminder', r.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(r.business_id), 'balance', r.debt_balance),
                    'debt_reminder:' || r.id || ':' || v_today, NULL, r.id, 'customer', r.id);
                v_n := v_n + 1;
            END LOOP;
        END IF;

        -- Subscription: renewal 7 and 1 days before, ended the day after, trial 3 days before.
        FOR t IN SELECT ts.*, pl.name AS plan_name FROM public.tenant_subscriptions ts
                 LEFT JOIN public.plans pl ON pl.code = ts.plan_code LOOP
            SELECT * INTO r FROM public.fn_email_tenant_owner(t.tenant_id);
            CONTINUE WHEN r.email IS NULL;
            IF t.status = 'active' AND t.paid_before IS NOT NULL AND t.paid_before - v_today IN (7, 1) THEN
                PERFORM public.fn_email_queue('subscription_renewal_reminder', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.paid_before, 'daysLeft', t.paid_before - v_today),
                    'renewal:' || t.tenant_id || ':' || t.paid_before || ':' || (t.paid_before - v_today), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'active' AND t.paid_before IS NOT NULL AND v_today - t.paid_before = 1 THEN
                PERFORM public.fn_email_queue('subscription_expired', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.paid_before),
                    'expired:' || t.tenant_id || ':' || t.paid_before, r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'trial' AND t.trial_ends_at IS NOT NULL
                  AND (t.trial_ends_at AT TIME ZONE 'Africa/Nairobi')::date - v_today = 3 THEN
                PERFORM public.fn_email_queue('trial_ending', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'trialEnd', t.trial_ends_at, 'daysLeft', 3),
                    'trial:' || t.tenant_id || ':' || (t.trial_ends_at::date), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            END IF;
        END LOOP;
    END IF;

    -- Old emails go after 13 months (their events with them). Codes and documents were never kept.
    DELETE FROM public.email_outbox WHERE created_at < now() - interval '13 months';
    RETURN v_n;
END;
$$;

-- ── 9. Sending ────────────────────────────────────────────────────────────────────────────
-- A batch for the sender: account, security and staff emails first, adverts last and capped.
CREATE OR REPLACE FUNCTION public.fn_email_claim_batch(p_limit integer DEFAULT 25, p_promo_cap integer DEFAULT 80)
RETURNS SETOF public.email_outbox
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_promo_left integer;
BEGIN
    SELECT GREATEST(0, p_promo_cap - count(*)) INTO v_promo_left FROM public.email_outbox
    WHERE purpose = 'promotion' AND (status = 'sending' OR (sent_at >= date_trunc('day', now()) AND status NOT IN ('queued', 'failed', 'skipped')));

    RETURN QUERY
    WITH locked AS (
        SELECT o.id, o.purpose, o.next_attempt_at
        FROM public.email_outbox o
        WHERE (o.status = 'queued' OR (o.status = 'sending' AND o.locked_until < now()))
          AND o.send_after <= now() AND o.next_attempt_at <= now()
        ORDER BY (o.purpose = 'promotion'), (o.purpose NOT IN ('account', 'security')), o.next_attempt_at
        LIMIT GREATEST(1, LEAST(p_limit, 100)) * 2
        FOR UPDATE SKIP LOCKED
    ), due AS (
        SELECT l.id, l.purpose, l.next_attempt_at,
               row_number() OVER (PARTITION BY (l.purpose = 'promotion') ORDER BY l.next_attempt_at) AS n
        FROM locked l
    ), picked AS (
        SELECT d.id FROM due d
        WHERE d.purpose <> 'promotion' OR d.n <= v_promo_left
        ORDER BY (d.purpose = 'promotion'), (d.purpose NOT IN ('account', 'security')), d.n
        LIMIT GREATEST(1, LEAST(p_limit, 100))
    )
    UPDATE public.email_outbox o
    SET status = 'sending', attempts = o.attempts + 1, locked_until = now() + interval '5 minutes'
    FROM picked WHERE o.id = picked.id
    RETURNING o.*;
END;
$$;

-- What the sender needs besides the row: the text the business (or platform) wrote.
CREATE OR REPLACE FUNCTION public.fn_email_render_context(p_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object(
        'override', (SELECT to_jsonb(t) - 'id' - 'business_id' - 'updated_by'
                     FROM public.email_template_overrides t
                     WHERE t.kind = o.kind
                       AND t.business_id IS NOT DISTINCT FROM CASE WHEN k.identity = 'business' THEN o.business_id END),
        'identity', k.identity,
        'attachment', k.attachment,
        'platform', public.fn_email_platform(),
        'shop', CASE WHEN o.business_id IS NOT NULL THEN public.fn_email_shop(o.business_id) END)
    FROM public.email_outbox o JOIN public.email_kinds k ON k.kind = o.kind
    WHERE o.id = p_id;
$$;

-- The sender's result. 'sent' means the provider accepted it. A failure waits 2, 4, 8, 16
-- minutes and gives up after max_attempts; p_retry false gives up at once (it can't work).
-- Finished rows lose payload.secret (invitation codes).
CREATE OR REPLACE FUNCTION public.fn_email_finish(p_id uuid, p_status text, p_provider_id text DEFAULT NULL,
    p_error text DEFAULT NULL, p_subject text DEFAULT NULL, p_attachment jsonb DEFAULT NULL, p_retry boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o public.email_outbox;
    v_next text;
BEGIN
    IF p_status NOT IN ('sent', 'failed', 'skipped') THEN
        RAISE EXCEPTION 'Unknown email status %', p_status;
    END IF;
    SELECT * INTO o FROM public.email_outbox WHERE id = p_id AND status = 'sending' FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    v_next := CASE WHEN p_status = 'failed' AND p_retry AND o.attempts < o.max_attempts THEN 'queued' ELSE p_status END;
    UPDATE public.email_outbox
    SET status = v_next,
        next_attempt_at = CASE WHEN v_next = 'queued' THEN now() + make_interval(mins => power(2, o.attempts)::int) ELSE next_attempt_at END,
        locked_until = NULL,
        provider_id = COALESCE(p_provider_id, provider_id),
        last_error = CASE WHEN p_status = 'sent' THEN NULL ELSE left(p_error, 500) END,
        sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE sent_at END,
        subject = COALESCE(p_subject, subject),
        attachment = COALESCE(p_attachment, attachment),
        finished_at = CASE WHEN v_next = 'queued' THEN NULL ELSE now() END,
        payload = CASE WHEN v_next = 'queued' THEN payload ELSE payload - 'secret' END
    WHERE id = p_id;
    PERFORM public.fn_email_event(p_id, CASE
        WHEN p_status = 'sent' THEN 'accepted' WHEN v_next = 'queued' THEN 'retry'
        WHEN p_status = 'failed' THEN 'failed' ELSE 'skipped' END,
        CASE WHEN p_status = 'sent' THEN 'Accepted by the provider' || COALESCE(' (' || p_provider_id || ')', '')
             ELSE p_error END);
END;
$$;

-- 20261218003's name, for a sender deployed before this migration.
CREATE OR REPLACE FUNCTION public.fn_email_mark(p_id uuid, p_status text, p_provider_id text DEFAULT NULL, p_error text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT public.fn_email_finish(p_id, p_status, p_provider_id, p_error);
$$;

-- An email send-email sent straight away (codes, invitations from an older app, customer
-- messages), so it shows in the logs. The code itself is never stored.
CREATE OR REPLACE FUNCTION public.fn_email_log_direct(p_kind text, p_business_id uuid, p_to text, p_subject text,
    p_ok boolean, p_provider_id text DEFAULT NULL, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_id uuid;
BEGIN
    INSERT INTO public.email_outbox (business_id, kind, purpose, to_email, payload, dedupe_key, status, attempts,
                                     provider_id, last_error, sent_at, subject, finished_at)
    SELECT p_business_id, k.kind, k.purpose, lower(trim(p_to)), '{}'::jsonb, 'direct:' || gen_random_uuid(),
           CASE WHEN p_ok THEN 'sent' ELSE 'failed' END, 1, p_provider_id, left(p_error, 500),
           CASE WHEN p_ok THEN now() END, left(p_subject, 200), now()
    FROM public.email_kinds k WHERE k.kind = p_kind
    RETURNING id INTO v_id;
    IF v_id IS NOT NULL THEN
        PERFORM public.fn_email_event(v_id, CASE WHEN p_ok THEN 'accepted' ELSE 'failed' END,
            CASE WHEN p_ok THEN 'Accepted by the provider' ELSE p_error END);
    END IF;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_email_log_direct: %', SQLERRM;
END;
$$;

-- What Resend reports later (email-webhook). Only these move an email past 'sent'.
CREATE OR REPLACE FUNCTION public.fn_email_provider_event(p_provider_id text, p_event text, p_event_id text,
    p_at timestamptz DEFAULT now(), p_detail text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o public.email_outbox;
    v_event text := CASE p_event
        WHEN 'email.delivered' THEN 'delivered' WHEN 'email.delivery_delayed' THEN 'delayed'
        WHEN 'email.bounced' THEN 'bounced' WHEN 'email.complained' THEN 'complained'
        WHEN 'email.opened' THEN 'opened' WHEN 'email.clicked' THEN 'clicked' END;
    -- A later report never moves an email backwards (bounced stays bounced).
    v_rank jsonb := '{"sent":1,"delayed":2,"delivered":3,"opened":4,"complained":5,"bounced":6}';
BEGIN
    IF v_event IS NULL THEN
        RETURN 'ignored';
    END IF;
    SELECT * INTO o FROM public.email_outbox WHERE provider_id = p_provider_id ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'unknown';
    END IF;
    BEGIN
        INSERT INTO public.email_events (outbox_id, event, detail, at, provider_event_id)
        VALUES (o.id, v_event, left(p_detail, 500), COALESCE(p_at, now()), p_event_id);
    EXCEPTION WHEN unique_violation THEN
        RETURN 'duplicate';
    END;
    UPDATE public.email_outbox SET
        status = CASE WHEN v_event <> 'clicked' AND (v_rank->>v_event)::int > COALESCE((v_rank->>status)::int, 0)
                      THEN v_event ELSE status END,
        delivered_at = CASE WHEN v_event IN ('delivered', 'opened') THEN COALESCE(delivered_at, p_at) ELSE delivered_at END,
        opened_at = CASE WHEN v_event IN ('opened', 'clicked') THEN COALESCE(opened_at, p_at) ELSE opened_at END,
        bounced_at = CASE WHEN v_event = 'bounced' THEN p_at ELSE bounced_at END,
        last_error = CASE WHEN v_event IN ('bounced', 'complained') THEN left(p_detail, 500) ELSE last_error END
    WHERE id = o.id;
    IF v_event IN ('bounced', 'complained') AND o.to_email IS NOT NULL THEN
        INSERT INTO public.email_suppressions (email, reason, outbox_id) VALUES (o.to_email, v_event, o.id)
        ON CONFLICT (email) DO NOTHING;
        IF v_event = 'complained' AND o.customer_id IS NOT NULL THEN
            UPDATE public.customers SET notify_promotions = false WHERE id = o.customer_id;
        END IF;
    END IF;
    RETURN v_event;
END;
$$;

-- ── 10. The Email screens ─────────────────────────────────────────────────────────────────
-- p_business_id NULL = the platform's own emails (platform admins only).
CREATE OR REPLACE FUNCTION public.fn_email_admin_check(p_business_id uuid, p_write boolean) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_business_id IS NULL THEN
        IF NOT public.is_platform_admin() THEN
            RAISE EXCEPTION 'Only platform admins can change platform emails.' USING ERRCODE = '42501';
        END IF;
    ELSIF p_write THEN
        PERFORM public.assert_permission(p_business_id, 'business.update');
    ELSE
        PERFORM public.assert_permission(p_business_id, 'business.update', 'communication.view');
    END IF;
END;
$$;

-- Library + automation: every kind of this identity, with this business's text and choices and
-- the last 30 days' counts.
CREATE OR REPLACE FUNCTION public.email_admin_overview(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, false);
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'kind', k.kind, 'category', k.category, 'identity', k.identity, 'purpose', k.purpose, 'label', k.label,
            'description', k.description, 'trigger', k.trigger_text, 'recipient', k.recipient_text,
            'mandatory', k.mandatory, 'defaultOn', k.default_on, 'attachment', k.attachment,
            'variables', public.fn_email_common_vars() || k.variables,
            'defaultRoles', k.default_roles,
            'enabled', a.enabled, 'delayMinutes', a.delay_minutes, 'cooldownHours', a.cooldown_hours,
            'roles', a.recipient_roles,
            'automationSaved', au.id IS NOT NULL,
            'override', CASE WHEN t.id IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object(
                'subject', t.subject, 'preheader', t.preheader, 'heading', t.heading, 'intro', t.intro,
                'buttonLabel', t.button_label, 'note', t.note)) END,
            'updatedAt', GREATEST(t.updated_at, au.updated_at),
            'sent30', (SELECT count(*) FROM public.email_outbox o WHERE o.kind = k.kind
                       AND o.business_id IS NOT DISTINCT FROM p_business_id
                       AND o.created_at > now() - interval '30 days' AND o.status NOT IN ('queued', 'sending', 'skipped', 'failed')),
            'failed30', (SELECT count(*) FROM public.email_outbox o WHERE o.kind = k.kind
                         AND o.business_id IS NOT DISTINCT FROM p_business_id
                         AND o.created_at > now() - interval '30 days' AND o.status IN ('failed', 'bounced'))
        ) ORDER BY k.sort)
        FROM public.email_kinds k
        CROSS JOIN LATERAL public.fn_email_automation(p_business_id, k.kind) a
        LEFT JOIN public.email_automations au ON au.kind = k.kind AND au.business_id IS NOT DISTINCT FROM p_business_id
        LEFT JOIN public.email_template_overrides t ON t.kind = k.kind AND t.business_id IS NOT DISTINCT FROM p_business_id
        WHERE k.identity = CASE WHEN p_business_id IS NULL THEN 'platform' ELSE 'business' END), '[]'::jsonb);
END;
$$;

-- {{name}} placeholders in a text that the kind doesn't know.
CREATE OR REPLACE FUNCTION public.fn_email_unknown_vars(p_kind text, p_text text) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(array_agg(DISTINCT m[1]), '{}')
    FROM regexp_matches(COALESCE(p_text, ''), '\{\{\s*([^}]*?)\s*\}\}', 'g') m
    WHERE m[1] <> ALL (public.fn_email_common_vars() || (SELECT variables FROM public.email_kinds WHERE kind = p_kind));
$$;

CREATE OR REPLACE FUNCTION public.email_admin_save_template(p_business_id uuid, p_kind text, p_fields jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.email_kinds;
    f text;
    v_bad text[];
    v_all text := '';
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    SELECT * INTO k FROM public.email_kinds WHERE kind = p_kind;
    IF NOT FOUND OR k.identity <> (CASE WHEN p_business_id IS NULL THEN 'platform' ELSE 'business' END) THEN
        RAISE EXCEPTION 'This email can''t be changed here.';
    END IF;
    FOREACH f IN ARRAY ARRAY['subject', 'preheader', 'heading', 'intro', 'buttonLabel', 'note'] LOOP
        v_all := v_all || ' ' || COALESCE(p_fields->>f, '');
    END LOOP;
    IF v_all ~ '[<>]' THEN
        RAISE EXCEPTION 'Use plain text: the signs < and > aren''t allowed.';
    END IF;
    v_bad := public.fn_email_unknown_vars(p_kind, v_all);
    IF cardinality(v_bad) > 0 THEN
        RAISE EXCEPTION 'Unknown variable: {{%}}. Pick one from the list.', array_to_string(v_bad, '}}, {{');
    END IF;
    INSERT INTO public.email_template_overrides (business_id, kind, subject, preheader, heading, intro, button_label, note, updated_by)
    VALUES (p_business_id, p_kind, NULLIF(trim(p_fields->>'subject'), ''), NULLIF(trim(p_fields->>'preheader'), ''),
            NULLIF(trim(p_fields->>'heading'), ''), NULLIF(trim(p_fields->>'intro'), ''),
            NULLIF(trim(p_fields->>'buttonLabel'), ''), NULLIF(trim(p_fields->>'note'), ''), public.fn_my_user_id())
    ON CONFLICT (business_id, kind) DO UPDATE SET
        subject = EXCLUDED.subject, preheader = EXCLUDED.preheader, heading = EXCLUDED.heading, intro = EXCLUDED.intro,
        button_label = EXCLUDED.button_label, note = EXCLUDED.note, updated_at = now(), updated_by = EXCLUDED.updated_by;
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_reset_template(p_business_id uuid, p_kind text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    DELETE FROM public.email_template_overrides WHERE business_id IS NOT DISTINCT FROM p_business_id AND kind = p_kind;
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_save_automation(p_business_id uuid, p_kind text, p_enabled boolean,
    p_delay_minutes integer DEFAULT 0, p_cooldown_hours integer DEFAULT 0, p_roles text[] DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.email_kinds;
    v_bad text[];
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    SELECT * INTO k FROM public.email_kinds WHERE kind = p_kind;
    IF NOT FOUND OR k.identity <> (CASE WHEN p_business_id IS NULL THEN 'platform' ELSE 'business' END) THEN
        RAISE EXCEPTION 'This email can''t be changed here.';
    END IF;
    IF k.mandatory AND NOT p_enabled THEN
        RAISE EXCEPTION '"%" always goes: people need it to sign in or to keep their account safe.', k.label;
    END IF;
    IF p_roles IS NOT NULL THEN
        IF k.default_roles IS NULL THEN
            RAISE EXCEPTION 'This email goes to one person; there are no roles to choose.';
        END IF;
        SELECT array_agg(r) INTO v_bad FROM unnest(p_roles) r
        WHERE r NOT IN (SELECT unnest(enum_range(NULL::public.employee_role))::text) OR r IN ('Support', 'Supplier', 'Rider');
        IF v_bad IS NOT NULL THEN
            RAISE EXCEPTION 'These roles can''t get this email: %', array_to_string(v_bad, ', ');
        END IF;
    END IF;
    INSERT INTO public.email_automations (business_id, kind, enabled, delay_minutes, cooldown_hours, recipient_roles, updated_by)
    VALUES (p_business_id, p_kind, p_enabled, GREATEST(0, COALESCE(p_delay_minutes, 0)), GREATEST(0, COALESCE(p_cooldown_hours, 0)),
            p_roles, public.fn_my_user_id())
    ON CONFLICT (business_id, kind) DO UPDATE SET
        enabled = EXCLUDED.enabled, delay_minutes = EXCLUDED.delay_minutes, cooldown_hours = EXCLUDED.cooldown_hours,
        recipient_roles = EXCLUDED.recipient_roles, updated_at = now(), updated_by = EXCLUDED.updated_by;
END;
$$;

-- The log: never the payload (it can hold codes and customer details), only what happened.
CREATE OR REPLACE FUNCTION public.email_admin_logs(p_business_id uuid, p_search text DEFAULT NULL, p_status text DEFAULT NULL,
    p_kind text DEFAULT NULL, p_before timestamptz DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_q text := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, false);
    RETURN COALESCE((
        SELECT jsonb_agg(row_to_json(x)::jsonb ORDER BY x."createdAt" DESC) FROM (
            SELECT o.id, o.kind, k.label AS "kindLabel", o.to_email AS "to", o.to_name AS "toName", o.subject, o.status,
                   o.attempts, o.created_at AS "createdAt", o.send_after AS "sendAfter", o.sent_at AS "sentAt",
                   o.delivered_at AS "deliveredAt", o.opened_at AS "openedAt", o.bounced_at AS "bouncedAt",
                   o.last_error AS "error", o.provider_id AS "providerId", o.ref_type AS "refType", o.ref_id AS "refId",
                   o.attachment, b.name AS "businessName",
                   COALESCE(o.payload->'doc'->>'number', o.payload->>'orderNumber') AS "reference",
                   (o.status = 'failed' AND NOT (o.payload ? 'secret') AND o.kind NOT IN ('invitation', 'verification_code', 'password_reset')
                    AND o.dedupe_key NOT LIKE 'direct:%') AS "canRetry",
                   (SELECT jsonb_agg(jsonb_build_object('at', e.at, 'event', e.event, 'detail', e.detail) ORDER BY e.at)
                    FROM public.email_events e WHERE e.outbox_id = o.id) AS events
            FROM public.email_outbox o
            JOIN public.email_kinds k ON k.kind = o.kind
            LEFT JOIN public.businesses b ON b.id = o.business_id
            WHERE (CASE WHEN p_business_id IS NULL THEN k.identity = 'platform' ELSE o.business_id = p_business_id AND k.identity = 'business' END)
              AND (p_status IS NULL OR o.status = p_status OR (p_status = 'processing' AND o.status = 'sending'))
              AND (p_kind IS NULL OR o.kind = p_kind)
              AND (p_before IS NULL OR o.created_at < p_before)
              AND (v_q IS NULL OR o.to_email LIKE '%' || v_q || '%' OR lower(COALESCE(o.to_name, '')) LIKE '%' || v_q || '%'
                   OR lower(COALESCE(o.subject, '')) LIKE '%' || v_q || '%'
                   OR lower(COALESCE(o.payload->'doc'->>'number', o.payload->>'orderNumber', '')) LIKE '%' || v_q || '%')
            ORDER BY o.created_at DESC
            LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)) x), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_retry(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o public.email_outbox;
    k public.email_kinds;
BEGIN
    SELECT * INTO o FROM public.email_outbox WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That email was not found.';
    END IF;
    SELECT * INTO k FROM public.email_kinds WHERE kind = o.kind;
    PERFORM public.fn_email_admin_check(CASE WHEN k.identity = 'business' THEN o.business_id END, true);
    IF o.status <> 'failed' THEN
        RAISE EXCEPTION 'Only a failed email can be sent again.';
    END IF;
    IF o.kind IN ('invitation', 'verification_code', 'password_reset') OR o.dedupe_key LIKE 'direct:%' THEN
        RAISE EXCEPTION 'Codes aren''t kept. Send a new invitation or ask for a new code instead.';
    END IF;
    UPDATE public.email_outbox SET status = 'queued', attempts = 0, next_attempt_at = now(), finished_at = NULL, last_error = NULL
    WHERE id = p_id;
    PERFORM public.fn_email_event(p_id, 'requeued', 'Sent again by ' || COALESCE((SELECT name FROM public.users WHERE id = public.fn_my_user_id()), 'staff'));
    PERFORM public.run_email_drain();
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_settings(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v jsonb;
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, false);
    IF p_business_id IS NULL THEN
        SELECT jsonb_build_object('senderName', ps.email_sender_name, 'replyTo', ps.email_reply_to,
                                  'footerNote', ps.email_footer_note, 'supportEmail', ps.support_email,
                                  'downloadAndroid', ps.download_android_url, 'downloadWindows', ps.download_windows_url,
                                  'downloadLinux', ps.download_linux_url, 'platformName', ps.platform_name)
        INTO v FROM public.platform_settings ps LIMIT 1;
    ELSE
        SELECT jsonb_build_object('senderName', s.sender_name, 'replyTo', s.reply_to, 'footerNote', s.footer_note,
                                  'showLogo', COALESCE(s.show_logo, true), 'shop', public.fn_email_shop(p_business_id))
        INTO v FROM (SELECT 1) one LEFT JOIN public.business_email_settings s ON s.business_id = p_business_id;
    END IF;
    RETURN COALESCE(v, '{}'::jsonb) || jsonb_build_object(
        'suppressed', (SELECT count(*) FROM public.email_suppressions),
        'queued', (SELECT count(*) FROM public.email_outbox o WHERE o.business_id IS NOT DISTINCT FROM p_business_id AND o.status IN ('queued', 'sending')),
        'sentToday', (SELECT count(*) FROM public.email_outbox o WHERE o.business_id IS NOT DISTINCT FROM p_business_id
                      AND o.sent_at >= date_trunc('day', now())));
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_save_settings(p_business_id uuid, p_settings jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_reply text := NULLIF(lower(trim(COALESCE(p_settings->>'replyTo', ''))), '');
    f text;
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    IF v_reply IS NOT NULL AND v_reply !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter a valid reply-to email address.';
    END IF;
    IF concat(p_settings->>'senderName', p_settings->>'footerNote') ~ '[<>]' THEN
        RAISE EXCEPTION 'Use plain text: the signs < and > aren''t allowed.';
    END IF;
    IF p_business_id IS NULL THEN
        FOREACH f IN ARRAY ARRAY['downloadAndroid', 'downloadWindows', 'downloadLinux'] LOOP
            IF NULLIF(trim(COALESCE(p_settings->>f, '')), '') IS NOT NULL AND p_settings->>f !~ '^https://' THEN
                RAISE EXCEPTION 'Download links must start with https://';
            END IF;
        END LOOP;
        UPDATE public.platform_settings SET
            email_sender_name = NULLIF(left(trim(p_settings->>'senderName'), 70), ''),
            email_reply_to = v_reply,
            email_footer_note = NULLIF(left(trim(p_settings->>'footerNote'), 300), ''),
            support_email = NULLIF(lower(trim(p_settings->>'supportEmail')), ''),
            download_android_url = NULLIF(trim(p_settings->>'downloadAndroid'), ''),
            download_windows_url = NULLIF(trim(p_settings->>'downloadWindows'), ''),
            download_linux_url = NULLIF(trim(p_settings->>'downloadLinux'), ''),
            updated_at = now();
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

-- A person's own staff-email choices (any business they're in).
CREATE OR REPLACE FUNCTION public.my_email_optouts() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(array_agg(kind), '{}') FROM public.email_user_optouts WHERE user_id = public.fn_my_user_id();
$$;

CREATE OR REPLACE FUNCTION public.set_my_email_optout(p_kind text, p_off boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF public.fn_my_user_id() IS NULL THEN
        RAISE EXCEPTION 'Sign in first.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.email_kinds WHERE kind = p_kind AND purpose = 'staff' AND NOT mandatory) THEN
        RAISE EXCEPTION 'This email can''t be turned off.';
    END IF;
    IF p_off THEN
        INSERT INTO public.email_user_optouts (user_id, kind) VALUES (public.fn_my_user_id(), p_kind) ON CONFLICT DO NOTHING;
    ELSE
        DELETE FROM public.email_user_optouts WHERE user_id = public.fn_my_user_id() AND kind = p_kind;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_email_unsuppress(p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only platform admins can do this.' USING ERRCODE = '42501';
    END IF;
    DELETE FROM public.email_suppressions WHERE email = lower(trim(p_email));
END;
$$;

-- ── 11. Watchdog: failures and bounces reach Telegram ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_failed integer;
    v_bounced integer;
    v_stuck integer;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_storage_checks();

    SELECT count(*) FILTER (WHERE status = 'failed'), count(*) FILTER (WHERE status = 'bounced')
    INTO v_failed, v_bounced FROM public.email_outbox WHERE created_at > now() - interval '24 hours';
    SELECT count(*) INTO v_stuck FROM public.email_outbox
    WHERE status IN ('queued', 'sending') AND send_after < now() - interval '15 minutes';
    check_key := 'email:delivery';
    problem := NULL;
    IF v_failed > 0 OR v_stuck > 0 OR v_bounced >= 5 THEN
        problem := concat_ws(' ',
            CASE WHEN v_failed > 0 THEN v_failed || ' emails failed in the last day.' END,
            CASE WHEN v_bounced >= 5 THEN v_bounced || ' bounced in the last day.' END,
            CASE WHEN v_stuck > 0 THEN v_stuck || ' are waiting over 15 minutes.' END,
            'Check the RESEND_API_KEY secret, the sending domain in Resend, and the email-drain function logs.');
    END IF;
    RETURN NEXT;
END;
$$;

-- ── 12. Who may call what ─────────────────────────────────────────────────────────────────
DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'fn_email_common_vars()', 'fn_email_shop(uuid)', 'fn_email_platform()', 'fn_email_automation(uuid, text)',
        'fn_email_event(uuid, text, text)',
        'fn_email_queue(text, uuid, text, text, jsonb, text, uuid, uuid, text, uuid, timestamptz, uuid, uuid, uuid, boolean)',
        'fn_email_enqueue(uuid, text, text, text, text, uuid, uuid, uuid, uuid, jsonb, text, timestamptz)',
        'fn_email_user(uuid)', 'fn_email_staff(uuid, text)', 'fn_email_tenant_owner(uuid)', 'fn_email_lines(jsonb)',
        'fn_email_doc(text, uuid)', 'fn_email_invite_keep_code()', 'fn_email_invitation()', 'fn_email_invitation_gone()',
        'fn_email_membership()', 'fn_email_business_created()', 'fn_email_account_ready()', 'fn_email_auth_change()',
        'fn_email_new_device()', 'fn_email_platform_payment()', 'fn_email_subscription()', 'fn_email_sale()',
        'fn_email_debt_payment()', 'fn_email_purchase()', 'fn_email_supplier_payment()', 'run_email_schedules(timestamptz)',
        'fn_email_claim_batch(integer, integer)', 'fn_email_render_context(uuid)',
        'fn_email_finish(uuid, text, text, text, text, jsonb, boolean)', 'fn_email_mark(uuid, text, text, text)',
        'fn_email_log_direct(text, uuid, text, text, boolean, text, text)',
        'fn_email_provider_event(text, text, text, timestamptz, text)', 'fn_email_admin_check(uuid, boolean)',
        'fn_email_unknown_vars(text, text)', 'ops_watchdog_checks()']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    END LOOP;
    FOREACH f IN ARRAY ARRAY[
        'staff_email_document(text, uuid, text, text)', 'email_admin_overview(uuid)',
        'email_admin_save_template(uuid, text, jsonb)', 'email_admin_reset_template(uuid, text)',
        'email_admin_save_automation(uuid, text, boolean, integer, integer, text[])',
        'email_admin_logs(uuid, text, text, text, timestamptz, integer)', 'email_admin_retry(uuid)',
        'email_admin_settings(uuid)', 'email_admin_save_settings(uuid, jsonb)',
        'my_email_optouts()', 'set_my_email_optout(text, boolean)', 'platform_email_unsuppress(text)']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
    END LOOP;
END;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('email-schedules') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-schedules')$q$;
        PERFORM cron.schedule('email-schedules', '5 * * * *', $job$SELECT public.run_email_schedules()$job$);
    END IF;
END $$;

-- A business on an ended plan is read-only (20261204001): its email words, switches and settings
-- can't change either. Platform rows (business_id NULL) pass. The outbox itself is exempt, so a
-- receipt or order email still goes out.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['business_email_settings', 'email_automations', 'email_template_overrides'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.%I
            FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only()', t);
    END LOOP;
END $$;
