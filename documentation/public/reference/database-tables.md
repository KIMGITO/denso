# Database tables reference

Generated 2026-12-31 from a database built from `supabase/migrations/`. Do not edit by hand.
Regenerate with `documentation/tools/generate_db_reference.py`.

The schema has **249 tables** in the `public` schema. Row-level security is on for **249 of 249**. There are also 14 views.
Money columns are `numeric(14,2)`. Quantity columns have one decimal place.

## Index

| Table | Columns | Policies |
|---|---|---|
| [acc_accounts](#t-acc_accounts) | 10 | 1 |
| [acc_entries](#t-acc_entries) | 12 | 1 |
| [acc_lines](#t-acc_lines) | 11 | 1 |
| [acc_post_errors](#t-acc_post_errors) | 6 | 1 |
| [acc_reconciliations](#t-acc_reconciliations) | 12 | 1 |
| [acc_settings](#t-acc_settings) | 4 | 1 |
| [ai_insights](#t-ai_insights) | 7 | 4 |
| [ai_settings](#t-ai_settings) | 23 | 2 |
| [ai_usage](#t-ai_usage) | 4 | 1 |
| [airtel_payment_secrets](#t-airtel_payment_secrets) | 5 | 0 |
| [airtel_payment_settings](#t-airtel_payment_settings) | 9 | 1 |
| [airtel_transactions](#t-airtel_transactions) | 24 | 1 |
| [app_data_conversions](#t-app_data_conversions) | 2 | 0 |
| [assistant_usage](#t-assistant_usage) | 3 | 0 |
| [audit_logs](#t-audit_logs) | 13 | 2 |
| [backup_history_logs](#t-backup_history_logs) | 9 | 1 |
| [backup_restore_requests](#t-backup_restore_requests) | 11 | 0 |
| [backup_runs](#t-backup_runs) | 19 | 0 |
| [backup_settings](#t-backup_settings) | 5 | 0 |
| [bill_of_materials](#t-bill_of_materials) | 9 | 4 |
| [bom_ingredients](#t-bom_ingredients) | 7 | 2 |
| [branches](#t-branches) | 10 | 2 |
| [business_assets](#t-business_assets) | 12 | 4 |
| [business_email_domains](#t-business_email_domains) | 12 | 1 |
| [business_email_handles](#t-business_email_handles) | 5 | 1 |
| [business_email_settings](#t-business_email_settings) | 8 | 0 |
| [business_join_codes](#t-business_join_codes) | 9 | 0 |
| [business_memberships](#t-business_memberships) | 9 | 4 |
| [businesses](#t-businesses) | 31 | 3 |
| [buying_settings](#t-buying_settings) | 5 | 1 |
| [canva_connections](#t-canva_connections) | 10 | 0 |
| [canva_oauth_states](#t-canva_oauth_states) | 6 | 0 |
| [card_payment_secrets](#t-card_payment_secrets) | 3 | 0 |
| [card_payment_settings](#t-card_payment_settings) | 13 | 1 |
| [card_payments](#t-card_payments) | 30 | 1 |
| [complaint_replies](#t-complaint_replies) | 7 | 2 |
| [complaints](#t-complaints) | 19 | 4 |
| [crash_reports](#t-crash_reports) | 11 | 1 |
| [credit_note_lines](#t-credit_note_lines) | 15 | 1 |
| [credit_notes](#t-credit_notes) | 26 | 1 |
| [credit_payments](#t-credit_payments) | 15 | 3 |
| [customer_account_stores](#t-customer_account_stores) | 6 | 0 |
| [customer_accounts](#t-customer_accounts) | 15 | 1 |
| [customer_duplicate_dismissals](#t-customer_duplicate_dismissals) | 5 | 1 |
| [customer_ledger](#t-customer_ledger) | 13 | 2 |
| [customer_merges](#t-customer_merges) | 9 | 1 |
| [customer_messages](#t-customer_messages) | 9 | 1 |
| [customer_order_schedules](#t-customer_order_schedules) | 13 | 1 |
| [customers](#t-customers) | 34 | 4 |
| [daraja_callbacks](#t-daraja_callbacks) | 14 | 0 |
| [dashboard_analytics_snapshots](#t-dashboard_analytics_snapshots) | 13 | 1 |
| [data_exports](#t-data_exports) | 18 | 1 |
| [debt_payments](#t-debt_payments) | 9 | 2 |
| [delivery_trips](#t-delivery_trips) | 7 | 0 |
| [delivery_zones](#t-delivery_zones) | 10 | 4 |
| [device_fcm_tokens](#t-device_fcm_tokens) | 8 | 4 |
| [doc_counters](#t-doc_counters) | 4 | 0 |
| [email_automations](#t-email_automations) | 9 | 0 |
| [email_broadcasts](#t-email_broadcasts) | 13 | 0 |
| [email_events](#t-email_events) | 6 | 0 |
| [email_inbox_blocks](#t-email_inbox_blocks) | 4 | 0 |
| [email_inbox_unfiled](#t-email_inbox_unfiled) | 7 | 1 |
| [email_kinds](#t-email_kinds) | 17 | 1 |
| [email_mailbox_settings](#t-email_mailbox_settings) | 5 | 0 |
| [email_mailboxes](#t-email_mailboxes) | 6 | 1 |
| [email_message_files](#t-email_message_files) | 10 | 0 |
| [email_messages](#t-email_messages) | 17 | 0 |
| [email_outbox](#t-email_outbox) | 31 | 0 |
| [email_suppressions](#t-email_suppressions) | 4 | 0 |
| [email_template_drafts](#t-email_template_drafts) | 6 | 0 |
| [email_template_overrides](#t-email_template_overrides) | 11 | 0 |
| [email_thread_reads](#t-email_thread_reads) | 3 | 0 |
| [email_threads](#t-email_threads) | 19 | 1 |
| [email_user_optouts](#t-email_user_optouts) | 3 | 0 |
| [employee_pay](#t-employee_pay) | 6 | 1 |
| [employees](#t-employees) | 28 | 2 |
| [expense_categories](#t-expense_categories) | 11 | 4 |
| [expenses](#t-expenses) | 25 | 4 |
| [integration_configurations](#t-integration_configurations) | 6 | 4 |
| [inventory_adjustments](#t-inventory_adjustments) | 23 | 2 |
| [invitations](#t-invitations) | 20 | 3 |
| [invoice_counters](#t-invoice_counters) | 3 | 1 |
| [invoice_payments](#t-invoice_payments) | 13 | 1 |
| [invoices](#t-invoices) | 12 | 1 |
| [join_requests](#t-join_requests) | 13 | 1 |
| [kra_etims_credit_notes](#t-kra_etims_credit_notes) | 24 | 1 |
| [kra_etims_items](#t-kra_etims_items) | 7 | 1 |
| [kra_etims_receipts](#t-kra_etims_receipts) | 23 | 1 |
| [kra_etims_secrets](#t-kra_etims_secrets) | 4 | 0 |
| [kra_etims_settings](#t-kra_etims_settings) | 18 | 1 |
| [kra_etims_stock](#t-kra_etims_stock) | 10 | 1 |
| [kra_tax_lines](#t-kra_tax_lines) | 26 | 1 |
| [kra_tax_months](#t-kra_tax_months) | 8 | 1 |
| [kra_tax_profile](#t-kra_tax_profile) | 5 | 1 |
| [login_devices](#t-login_devices) | 4 | 0 |
| [loyalty_points_earned](#t-loyalty_points_earned) | 8 | 1 |
| [loyalty_redemptions](#t-loyalty_redemptions) | 11 | 2 |
| [loyalty_settings](#t-loyalty_settings) | 8 | 3 |
| [maintenance_settings](#t-maintenance_settings) | 5 | 0 |
| [maintenance_windows](#t-maintenance_windows) | 15 | 0 |
| [marketing_ad_daily](#t-marketing_ad_daily) | 8 | 1 |
| [marketing_ad_seen](#t-marketing_ad_seen) | 5 | 0 |
| [marketing_campaign_events](#t-marketing_campaign_events) | 7 | 1 |
| [marketing_campaigns](#t-marketing_campaigns) | 27 | 1 |
| [marketing_conversions](#t-marketing_conversions) | 5 | 0 |
| [marketing_creatives](#t-marketing_creatives) | 21 | 1 |
| [marketing_placements](#t-marketing_placements) | 10 | 1 |
| [marketing_preview_links](#t-marketing_preview_links) | 5 | 0 |
| [message_variables](#t-message_variables) | 8 | 4 |
| [module_permissions](#t-module_permissions) | 2 | 1 |
| [module_requests](#t-module_requests) | 13 | 1 |
| [money_assets](#t-money_assets) | 7 | 1 |
| [mpesa_callback_tokens](#t-mpesa_callback_tokens) | 3 | 0 |
| [mpesa_payment_secrets](#t-mpesa_payment_secrets) | 10 | 0 |
| [mpesa_settings](#t-mpesa_settings) | 5 | 2 |
| [mpesa_till_allocations](#t-mpesa_till_allocations) | 11 | 1 |
| [mpesa_till_payment_events](#t-mpesa_till_payment_events) | 13 | 1 |
| [mpesa_till_payments](#t-mpesa_till_payments) | 20 | 1 |
| [mpesa_transactions](#t-mpesa_transactions) | 27 | 1 |
| [notification_preferences](#t-notification_preferences) | 8 | 1 |
| [notification_type_levels](#t-notification_type_levels) | 4 | 1 |
| [notifications](#t-notifications) | 29 | 6 |
| [offline_sync_queue](#t-offline_sync_queue) | 13 | 1 |
| [online_order_items](#t-online_order_items) | 11 | 1 |
| [online_orders](#t-online_orders) | 39 | 1 |
| [ops_watchdog_config](#t-ops_watchdog_config) | 9 | 0 |
| [ops_watchdog_state](#t-ops_watchdog_state) | 5 | 0 |
| [otps](#t-otps) | 7 | 0 |
| [payment_asset_ledger](#t-payment_asset_ledger) | 14 | 1 |
| [payments](#t-payments) | 24 | 3 |
| [paystack_payout_items](#t-paystack_payout_items) | 4 | 0 |
| [paystack_payouts](#t-paystack_payouts) | 9 | 1 |
| [petty_cash_categories](#t-petty_cash_categories) | 5 | 1 |
| [plan_modules](#t-plan_modules) | 9 | 1 |
| [plans](#t-plans) | 24 | 1 |
| [platform_accounts](#t-platform_accounts) | 4 | 1 |
| [platform_admin_invites](#t-platform_admin_invites) | 6 | 0 |
| [platform_admins](#t-platform_admins) | 6 | 1 |
| [platform_ai_settings](#t-platform_ai_settings) | 11 | 1 |
| [platform_audit](#t-platform_audit) | 6 | 1 |
| [platform_charges](#t-platform_charges) | 24 | 1 |
| [platform_checkouts](#t-platform_checkouts) | 17 | 2 |
| [platform_fee_rates](#t-platform_fee_rates) | 5 | 1 |
| [platform_journal](#t-platform_journal) | 6 | 1 |
| [platform_journal_lines](#t-platform_journal_lines) | 5 | 1 |
| [platform_payment_problems](#t-platform_payment_problems) | 9 | 1 |
| [platform_payments](#t-platform_payments) | 32 | 1 |
| [platform_pending_actions](#t-platform_pending_actions) | 12 | 1 |
| [platform_running_costs](#t-platform_running_costs) | 9 | 1 |
| [platform_saved_cards](#t-platform_saved_cards) | 13 | 0 |
| [platform_search_status](#t-platform_search_status) | 6 | 1 |
| [platform_settings](#t-platform_settings) | 37 | 1 |
| [platform_signin_addresses](#t-platform_signin_addresses) | 10 | 1 |
| [platform_signin_hosts](#t-platform_signin_hosts) | 3 | 0 |
| [printer_settings](#t-printer_settings) | 15 | 2 |
| [problem_reports](#t-problem_reports) | 24 | 1 |
| [product_categories](#t-product_categories) | 6 | 4 |
| [product_packs](#t-product_packs) | 11 | 3 |
| [production_batches](#t-production_batches) | 16 | 4 |
| [products](#t-products) | 34 | 4 |
| [promotion_branches](#t-promotion_branches) | 2 | 1 |
| [promotion_categories](#t-promotion_categories) | 2 | 1 |
| [promotion_customers](#t-promotion_customers) | 3 | 1 |
| [promotion_products](#t-promotion_products) | 2 | 1 |
| [promotion_redemptions](#t-promotion_redemptions) | 24 | 1 |
| [provider_cost_estimates](#t-provider_cost_estimates) | 12 | 1 |
| [purchase_approval_limits](#t-purchase_approval_limits) | 5 | 1 |
| [purchase_items](#t-purchase_items) | 14 | 2 |
| [purchase_quote_lines](#t-purchase_quote_lines) | 6 | 1 |
| [purchase_quotes](#t-purchase_quotes) | 14 | 1 |
| [purchase_receipt_lines](#t-purchase_receipt_lines) | 13 | 1 |
| [purchase_receipts](#t-purchase_receipts) | 10 | 1 |
| [purchases](#t-purchases) | 26 | 4 |
| [quote_lines](#t-quote_lines) | 17 | 1 |
| [quotes](#t-quotes) | 22 | 1 |
| [rate_limits](#t-rate_limits) | 3 | 0 |
| [receipt_settings](#t-receipt_settings) | 30 | 2 |
| [receipt_verifications](#t-receipt_verifications) | 8 | 1 |
| [recipe_ingredients](#t-recipe_ingredients) | 6 | 2 |
| [recipes](#t-recipes) | 9 | 4 |
| [referral_campaigns](#t-referral_campaigns) | 30 | 1 |
| [referral_codes](#t-referral_codes) | 9 | 1 |
| [referral_rewards](#t-referral_rewards) | 22 | 1 |
| [referrals](#t-referrals) | 22 | 1 |
| [regular_order_days](#t-regular_order_days) | 15 | 0 |
| [regular_order_history](#t-regular_order_history) | 14 | 0 |
| [regular_order_pauses](#t-regular_order_pauses) | 15 | 0 |
| [regular_order_settings](#t-regular_order_settings) | 4 | 0 |
| [regular_orders](#t-regular_orders) | 26 | 0 |
| [report_tracked_items](#t-report_tracked_items) | 6 | 3 |
| [rider_pay_links](#t-rider_pay_links) | 9 | 0 |
| [role_default_permissions](#t-role_default_permissions) | 2 | 0 |
| [role_permissions](#t-role_permissions) | 7 | 2 |
| [sale_code_approvals](#t-sale_code_approvals) | 14 | 1 |
| [sale_sync_issues](#t-sale_sync_issues) | 17 | 1 |
| [sales_deliveries](#t-sales_deliveries) | 12 | 1 |
| [sales_delivery_lines](#t-sales_delivery_lines) | 12 | 1 |
| [sales_invoice_lines](#t-sales_invoice_lines) | 19 | 1 |
| [sales_invoices](#t-sales_invoices) | 26 | 1 |
| [sales_order_lines](#t-sales_order_lines) | 19 | 1 |
| [sales_orders](#t-sales_orders) | 22 | 1 |
| [scheduled_reports](#t-scheduled_reports) | 13 | 4 |
| [schedules](#t-schedules) | 16 | 2 |
| [security_events](#t-security_events) | 6 | 0 |
| [shifts](#t-shifts) | 17 | 4 |
| [shopper_logins](#t-shopper_logins) | 5 | 0 |
| [signup_requests](#t-signup_requests) | 18 | 1 |
| [staff_sessions](#t-staff_sessions) | 2 | 0 |
| [stock_alert_requests](#t-stock_alert_requests) | 7 | 0 |
| [stock_transfer_items](#t-stock_transfer_items) | 18 | 0 |
| [stock_transfers](#t-stock_transfers) | 29 | 1 |
| [storage_files](#t-storage_files) | 12 | 4 |
| [supplier_accounts](#t-supplier_accounts) | 10 | 2 |
| [supplier_bills](#t-supplier_bills) | 26 | 1 |
| [supplier_payments](#t-supplier_payments) | 16 | 1 |
| [supplier_return_lines](#t-supplier_return_lines) | 11 | 1 |
| [supplier_returns](#t-supplier_returns) | 10 | 1 |
| [supplier_stock_requests](#t-supplier_stock_requests) | 20 | 1 |
| [suppliers](#t-suppliers) | 23 | 4 |
| [support_grants](#t-support_grants) | 10 | 0 |
| [support_messages](#t-support_messages) | 9 | 1 |
| [tenant_branch_addons](#t-tenant_branch_addons) | 6 | 1 |
| [tenant_name_changes](#t-tenant_name_changes) | 7 | 1 |
| [tenant_subscriptions](#t-tenant_subscriptions) | 26 | 1 |
| [tenants](#t-tenants) | 12 | 1 |
| [transaction_items](#t-transaction_items) | 15 | 4 |
| [transactions](#t-transactions) | 42 | 3 |
| [trial_claims](#t-trial_claims) | 4 | 1 |
| [users](#t-users) | 14 | 4 |
| [wallet_transactions](#t-wallet_transactions) | 10 | 2 |
| [website_articles](#t-website_articles) | 12 | 2 |
| [website_brand](#t-website_brand) | 29 | 1 |
| [website_carts](#t-website_carts) | 5 | 0 |
| [website_domains](#t-website_domains) | 14 | 1 |
| [website_drafts](#t-website_drafts) | 5 | 0 |
| [website_media](#t-website_media) | 21 | 1 |
| [website_preview_links](#t-website_preview_links) | 4 | 0 |
| [website_product_idea_votes](#t-website_product_idea_votes) | 4 | 0 |
| [website_product_ideas](#t-website_product_ideas) | 18 | 2 |
| [website_promo_codes](#t-website_promo_codes) | 30 | 2 |
| [website_published](#t-website_published) | 3 | 0 |
| [website_reviews](#t-website_reviews) | 16 | 3 |
| [website_saved_items](#t-website_saved_items) | 4 | 0 |
| [website_search_status](#t-website_search_status) | 8 | 1 |
| [website_settings](#t-website_settings) | 17 | 2 |
| [website_slug_history](#t-website_slug_history) | 7 | 0 |
| [website_versions](#t-website_versions) | 9 | 1 |
| [website_visit_daily](#t-website_visit_daily) | 5 | 1 |
| [website_visit_history](#t-website_visit_history) | 10 | 1 |

## Views

- `v_active_customers`
- `v_active_products`
- `v_active_shifts`
- `v_customer_ledger_detail`
- `v_daily_sales_summary`
- `v_expense_summary`
- `v_low_stock_products`
- `v_open_debts`
- `v_pending_invitations`
- `v_product_sales_rank`
- `v_team_members`
- `v_transaction_summary`
- `v_unread_notifications`
- `v_upcoming_schedules`

## Tables

<a id="t-acc_accounts"></a>
### acc_accounts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `code` | text | no |  |  |
| `name` | text | no |  |  |
| `type` | text | no |  |  |
| `system_key` | text | yes |  |  |
| `description` | text | yes |  |  |
| `is_active` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `acc_accounts_type_check`: `CHECK ((type = ANY (ARRAY['asset'::text, 'liability'::text, 'equity'::text, 'income'::text, 'expense'::text])))`
- Unique `acc_accounts_business_id_code_key`: `UNIQUE (business_id, code)`

Policies:

- `pol_acc_accounts_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-acc_entries"></a>
### acc_entries

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `no` | bigint | no |  |  |
| `business_id` | uuid | no |  | FK businesses(id) |
| `entry_date` | date | no |  |  |
| `memo` | text | no | ''::text |  |
| `source_type` | text | yes |  |  |
| `source_id` | uuid | yes |  |  |
| `fingerprint` | text | yes |  |  |
| `reversal_of` | uuid | yes |  | FK acc_entries(id) |
| `reversed_at` | timestamp with time zone | yes |  |  |
| `created_by` | text | no | 'System'::text |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_acc_entries_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-acc_lines"></a>
### acc_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `entry_id` | uuid | no |  | FK acc_entries(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `account_id` | uuid | no |  | FK acc_accounts(id) |
| `entry_date` | date | no |  |  |
| `debit` | numeric(14,2) | no | 0 |  |
| `credit` | numeric(14,2) | no | 0 |  |
| `party_type` | text | yes |  |  |
| `party_id` | text | yes |  |  |
| `party_name` | text | yes |  |  |
| `memo` | text | yes |  |  |

Constraints:

- Check `acc_lines_check`: `CHECK (((debit = (0)::numeric) OR (credit = (0)::numeric)))`
- Check `acc_lines_credit_check`: `CHECK ((credit >= (0)::numeric))`
- Check `acc_lines_debit_check`: `CHECK ((debit >= (0)::numeric))`
- Check `acc_lines_party_type_check`: `CHECK ((party_type = ANY (ARRAY['customer'::text, 'supplier'::text, 'branch'::text, 'rider'::text])))`

Policies:

- `pol_acc_lines_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-acc_post_errors"></a>
### acc_post_errors

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `source_type` | text | no |  |  |
| `source_id` | uuid | no |  |  |
| `message` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `acc_post_errors_source_type_source_id_key`: `UNIQUE (source_type, source_id)`

Policies:

- `pol_acc_post_errors_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-acc_reconciliations"></a>
### acc_reconciliations

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `account_id` | uuid | no |  | FK acc_accounts(id) |
| `kind` | text | no | 'money'::text |  |
| `book_balance` | numeric(14,2) | no |  |  |
| `actual_balance` | numeric(14,2) | no |  |  |
| `app_balance` | numeric(14,2) | yes |  |  |
| `difference` | numeric(14,2) | no |  |  |
| `entry_id` | uuid | yes |  | FK acc_entries(id) |
| `note` | text | yes |  |  |
| `recorded_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `acc_reconciliations_kind_check`: `CHECK ((kind = ANY (ARRAY['money'::text, 'stock'::text])))`

Policies:

- `pol_acc_reconciliations_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-acc_settings"></a>
### acc_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `lock_date` | date | yes |  |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_acc_settings_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-ai_insights"></a>
### ai_insights

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `title` | text | no |  |  |
| `content` | text | no |  |  |
| `type` | text | no | 'Insight'::text |  |
| `date` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_ai_insights_delete` (DELETE, public)
- `pol_ai_insights_insert` (INSERT, public)
- `pol_ai_insights_select` (SELECT, public)
- `pol_ai_insights_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-ai_settings"></a>
### ai_settings

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `enabled` | boolean | no | true |  |
| `provider` | text | no | 'huggingface'::text |  |
| `api_key` | text | yes | ''::text |  |
| `model` | text | no | 'Qwen/Qwen2.5-72B-Instruct'::text |  |
| `temperature` | numeric(3,2) | no | 0.50 |  |
| `max_tokens` | integer | no | 1024 |  |
| `top_p` | numeric(3,2) | no | 0.90 |  |
| `top_k` | integer | no | 40 |  |
| `thinking_enabled` | boolean | no | false |  |
| `structured_output` | boolean | no | false |  |
| `system_prompt` | text | yes | ''::text |  |
| `language` | text | no | 'en'::text |  |
| `tone` | text | no | 'professional'::text |  |
| `auto_insights` | boolean | no | true |  |
| `auto_stock_alerts` | boolean | no | true |  |
| `auto_pricing_suggest` | boolean | no | false |  |
| `context_window_days` | integer | no | 30 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `uses` | jsonb | no | '{}'::jsonb |  |
| `base_url` | text | no | ''::text |  |

Constraints:

- Check `ai_settings_context_window_days_check`: `CHECK ((context_window_days > 0))`
- Check `ai_settings_max_tokens_check`: `CHECK ((max_tokens > 0))`
- Check `ai_settings_uses_object`: `CHECK ((jsonb_typeof(uses) = 'object'::text))`
- Unique `ai_settings_business_id_key`: `UNIQUE (business_id)`

Policies:

- `pol_ai_settings_select` (SELECT, public)
- `pol_ai_settings_write` (ALL, public)

Triggers: `trg_ai_settings_guard`, `trg_ai_settings_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-ai_usage"></a>
### ai_usage

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `tenant_id` | uuid | no |  | PK, FK tenants(id) |
| `day` | date | no |  | PK |
| `calls` | integer | no | 0 |  |
| `refused` | integer | no | 0 |  |

Constraints:

- Check `ai_usage_calls_check`: `CHECK ((calls >= 0))`
- Check `ai_usage_refused_check`: `CHECK ((refused >= 0))`

Policies:

- `pol_ai_usage_select` (SELECT, authenticated)

<a id="t-airtel_payment_secrets"></a>
### airtel_payment_secrets

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `client_id` | text | no |  |  |
| `client_secret` | text | no |  |  |
| `callback_token` | text | no |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `airtel_payment_secrets_callback_token_key`: `UNIQUE (callback_token)`

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-airtel_payment_settings"></a>
### airtel_payment_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `environment` | text | no | 'staging'::text |  |
| `country` | text | no | 'KE'::text |  |
| `currency` | text | no | 'KES'::text |  |
| `merchant_code` | text | yes |  |  |
| `status` | text | no | 'connected'::text |  |
| `last_error` | text | yes |  |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `airtel_payment_settings_country_check`: `CHECK ((country ~ '^[A-Z]{2}$'::text))`
- Check `airtel_payment_settings_currency_check`: `CHECK ((currency ~ '^[A-Z]{3}$'::text))`
- Check `airtel_payment_settings_environment_check`: `CHECK ((environment = ANY (ARRAY['staging'::text, 'production'::text])))`
- Check `airtel_payment_settings_merchant_code_check`: `CHECK (((merchant_code IS NULL) OR ((length(merchant_code) >= 3) AND (length(merchant_code) <= 20))))`
- Check `airtel_payment_settings_status_check`: `CHECK ((status = ANY (ARRAY['connected'::text, 'error'::text])))`

Policies:

- `pol_airtel_settings_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-airtel_transactions"></a>
### airtel_transactions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `reference` | text | no |  |  |
| `phone` | text | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `status` | text | no | 'Pending'::text |  |
| `airtel_money_id` | text | yes |  |  |
| `result_code` | text | yes |  |  |
| `result_message` | text | yes |  |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `description` | text | yes |  |  |
| `requested_by` | text | yes |  |  |
| `payment_id` | uuid | yes |  | FK payments(id) |
| `raw` | jsonb | yes |  |  |
| `paid_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `online_order_id` | uuid | yes |  | FK online_orders(id) |
| `for_till` | boolean | no | false |  |
| `network_hint` | text | yes |  |  |
| `ported` | boolean | no | false |  |
| `sale_id` | uuid | yes |  | FK transactions(id) |
| `till_released_at` | timestamp with time zone | yes |  |  |
| `provider` | text | no | 'airtel'::text |  |

Constraints:

- Check `airtel_transactions_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `airtel_transactions_network_hint_check`: `CHECK (((network_hint IS NULL) OR (network_hint = ANY (ARRAY['safaricom'::text, 'airtel'::text, 'telkom'::text, 'equitel'::text, 'faiba'::text]))))`
- Check `airtel_transactions_provider_check`: `CHECK ((provider = ANY (ARRAY['airtel'::text, 'paystack'::text])))`
- Check `airtel_transactions_status_check`: `CHECK ((status = ANY (ARRAY['Pending'::text, 'Completed'::text, 'Failed'::text])))`
- Unique `airtel_transactions_reference_key`: `UNIQUE (reference)`

Policies:

- `pol_airtel_transactions_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_paystack_link`, `trg_zz_plan_read_only`

<a id="t-app_data_conversions"></a>
### app_data_conversions

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `key` | text | no |  | PK |
| `applied_at` | timestamp with time zone | no | now() |  |

<a id="t-assistant_usage"></a>
### assistant_usage

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `bucket` | text | no |  | PK |
| `window_start` | timestamp with time zone | no |  | PK |
| `uses` | integer | no | 0 |  |

<a id="t-audit_logs"></a>
### audit_logs

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `employee_id` | uuid | yes |  | FK employees(id) |
| `user_id` | uuid | yes |  | FK users(id) |
| `action` | text | no |  |  |
| `table_name` | text | yes |  |  |
| `record_id` | text | yes |  |  |
| `details` | jsonb | no | '{}'::jsonb |  |
| `ip_address` | text | yes |  |  |
| `user_agent` | text | yes |  |  |
| `timestamp` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `ref_no` | text | yes |  |  |

Policies:

- `pol_audit_logs_insert` (INSERT, public)
- `pol_audit_logs_select` (SELECT, public)

Triggers: `trg_audit_logs_append_only`, `trg_ref_no`

<a id="t-backup_history_logs"></a>
### backup_history_logs

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `timestamp` | timestamp with time zone | no | now() |  |
| `type` | text | no | 'auto'::text |  |
| `status` | backup_status | no | 'running'::backup_status |  |
| `error` | text | yes |  |  |
| `retries` | integer | no | 0 |  |
| `details` | jsonb | no | '{}'::jsonb |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `backup_history_logs_retries_check`: `CHECK ((retries >= 0))`
- Check `backup_history_logs_type_check`: `CHECK ((type = ANY (ARRAY['manual'::text, 'auto'::text])))`

Policies:

- `pol_backup_logs_select` (SELECT, public)

Triggers: `trg_zz_plan_read_only`

<a id="t-backup_restore_requests"></a>
### backup_restore_requests

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `backup_name` | text | no |  |  |
| `taken_at` | timestamp with time zone | no |  |  |
| `status` | text | no | 'requested'::text |  |
| `sales_lost` | integer | no | 0 |  |
| `businesses_affected` | integer | no | 0 |  |
| `requested_by` | uuid | yes | uid() |  |
| `requested_at` | timestamp with time zone | no | now() |  |
| `expires_at` | timestamp with time zone | no | (now() + '24:00:00'::interval) |  |
| `finished_at` | timestamp with time zone | yes |  |  |
| `message` | text | yes |  |  |

Constraints:

- Check `backup_restore_requests_status_check`: `CHECK ((status = ANY (ARRAY['requested'::text, 'running'::text, 'done'::text, 'failed'::text, 'cancelled'::text])))`

<a id="t-backup_runs"></a>
### backup_runs

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no | nextval('backup_runs_id_seq'::regclass) | PK |
| `kind` | text | no |  |  |
| `status` | text | no |  |  |
| `name` | text | yes |  |  |
| `taken_at` | timestamp with time zone | yes |  |  |
| `size_bytes` | bigint | yes |  |  |
| `sha256` | text | yes |  |  |
| `verified` | boolean | no | false |  |
| `is_daily` | boolean | no | false |  |
| `pinned_until` | timestamp with time zone | yes |  |  |
| `tables_count` | integer | yes |  |  |
| `rows_count` | bigint | yes |  |  |
| `latest_migration` | text | yes |  |  |
| `code_commit` | text | yes |  |  |
| `step` | text | yes |  |  |
| `message` | text | yes |  |  |
| `run_url` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `target` | text | yes |  |  |

Constraints:

- Check `backup_runs_kind_check`: `CHECK ((kind = ANY (ARRAY['backup'::text, 'cleanup'::text, 'files'::text, 'restore_test'::text])))`
- Check `backup_runs_size_bytes_check`: `CHECK (((size_bytes IS NULL) OR (size_bytes >= 0)))`
- Check `backup_runs_status_check`: `CHECK ((status = ANY (ARRAY['ok'::text, 'failed'::text, 'check_failed'::text])))`
- Check `backup_runs_target_check`: `CHECK (((target IS NULL) OR (target = ANY (ARRAY['live'::text, 'test'::text]))))`

<a id="t-backup_settings"></a>
### backup_settings

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | boolean | no | true | PK |
| `status_key_hash` | text | yes |  |  |
| `maintenance` | boolean | no | false |  |
| `maintenance_since` | timestamp with time zone | yes |  |  |
| `last_no_backup_alert_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `backup_settings_id_check`: `CHECK (id)`

<a id="t-bill_of_materials"></a>
### bill_of_materials

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `recipe_id` | uuid | yes |  | FK recipes(id) |
| `name` | text | no |  |  |
| `yield_quantity` | numeric(14,1) | no | 1.000 |  |
| `yield_unit` | text | no | 'Unit'::text |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `bill_of_materials_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Check `bill_of_materials_yield_quantity_check`: `CHECK ((yield_quantity > (0)::numeric))`
- Unique `bill_of_materials_business_id_product_id_key`: `UNIQUE (business_id, product_id)`

Policies:

- `pol_bill_of_materials_delete` (DELETE, public)
- `pol_bill_of_materials_insert` (INSERT, public)
- `pol_bill_of_materials_select` (SELECT, public)
- `pol_bill_of_materials_update` (UPDATE, public)

Triggers: `trg_bill_of_materials_units`, `trg_bill_of_materials_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-bom_ingredients"></a>
### bom_ingredients

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `bom_id` | uuid | no |  | FK bill_of_materials(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `quantity_required` | numeric(14,1) | no |  |  |
| `unit` | text | no |  |  |
| `waste_percentage` | numeric(5,2) | no | 0.00 |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `bom_ingredients_quantity_required_check`: `CHECK ((quantity_required > (0)::numeric))`
- Check `bom_ingredients_waste_percentage_check`: `CHECK (((waste_percentage >= (0)::numeric) AND (waste_percentage <= (100)::numeric)))`

Policies:

- `pol_bom_ingredients_select` (SELECT, public)
- `pol_bom_ingredients_write` (ALL, public)

Triggers: `trg_bom_ingredients_units`, `trg_bom_line_rules`

<a id="t-branches"></a>
### branches

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `address` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `branches_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`

Policies:

- `pol_branches_select` (SELECT, public)
- `pol_branches_write` (ALL, public)

Triggers: `trg_branches_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-business_assets"></a>
### business_assets

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `code` | text | no |  |  |
| `serial_number` | text | yes |  |  |
| `value` | numeric(14,2) | no | 0.00 |  |
| `status` | text | no | 'Active'::text |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `location` | text | yes |  |  |
| `purchased_on` | date | yes |  |  |
| `notes` | text | yes |  |  |

Constraints:

- Check `business_assets_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Check `business_assets_status_check`: `CHECK ((status = ANY (ARRAY['Active'::text, 'Under Repair'::text, 'Disposed'::text, 'Sold'::text])))`
- Check `business_assets_value_check`: `CHECK ((value >= (0)::numeric))`

Policies:

- `pol_business_assets_delete` (DELETE, public)
- `pol_business_assets_insert` (INSERT, public)
- `pol_business_assets_select` (SELECT, public)
- `pol_business_assets_update` (UPDATE, public)

Triggers: `trg_audit_row_change`, `trg_business_assets_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-business_email_domains"></a>
### business_email_domains

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `domain` | text | no |  |  |
| `resend_id` | text | yes |  |  |
| `status` | text | no | 'not_started'::text |  |
| `records` | jsonb | no | '[]'::jsonb |  |
| `last_error` | text | yes |  |  |
| `checked_at` | timestamp with time zone | yes |  |  |
| `verified_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `created_by` | uuid | yes |  |  |
| `receiving_status` | text | no | 'waiting'::text |  |
| `receiving_verified_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `business_email_domains_domain_check`: `CHECK ((fn_clean_hostname(domain) = domain))`
- Check `business_email_domains_receiving_status_check`: `CHECK ((receiving_status = ANY (ARRAY['waiting'::text, 'receiving'::text, 'failing'::text])))`
- Unique `business_email_domains_domain_key`: `UNIQUE (domain)`
- Unique `business_email_domains_resend_id_key`: `UNIQUE (resend_id)`

Policies:

- `pol_business_email_domains_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-business_email_handles"></a>
### business_email_handles

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `handle` | text | no |  |  |
| `previous_handle` | text | yes |  |  |
| `previous_until` | timestamp with time zone | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `business_email_handles_shape`: `CHECK (((handle ~ '^[a-z0-9-]{3,30}$'::text) AND (handle !~ '^-\|-$'::text)))`

Policies:

- `business_email_handles_read` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-business_email_settings"></a>
### business_email_settings

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `sender_name` | text | yes |  |  |
| `reply_to` | text | yes |  |  |
| `footer_note` | text | yes |  |  |
| `show_logo` | boolean | no | true |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |
| `inbox_replies` | boolean | no | true |  |

Constraints:

- Check `business_email_settings_footer_note_check`: `CHECK ((length(footer_note) <= 300))`
- Check `business_email_settings_reply_to_check`: `CHECK (((reply_to IS NULL) OR (reply_to ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text)))`
- Check `business_email_settings_sender_name_check`: `CHECK ((length(sender_name) <= 70))`

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-business_join_codes"></a>
### business_join_codes

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `code` | text | no |  |  |
| `created_by` | uuid | yes |  |  |
| `expires_at` | timestamp with time zone | no |  |  |
| `revoked_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `used_by` | uuid | yes |  |  |
| `used_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `business_join_codes_code_check`: `CHECK ((code ~ '^[A-HJ-NP-Z2-9]{8}$'::text))`
- Unique `business_join_codes_code_key`: `UNIQUE (code)`

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-business_memberships"></a>
### business_memberships

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `user_id` | uuid | no |  | FK users(id) |
| `role` | employee_role | no | 'Staff'::employee_role |  |
| `status` | membership_status | no | 'Pending'::membership_status |  |
| `joined_at` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `support_until` | timestamp with time zone | yes |  |  |

Constraints:

- Unique `business_memberships_business_id_user_id_key`: `UNIQUE (business_id, user_id)`

Policies:

- `pol_memberships_delete` (DELETE, public)
- `pol_memberships_insert` (INSERT, public)
- `pol_memberships_select` (SELECT, public)
- `pol_memberships_update` (UPDATE, public)

Triggers: `trg_business_memberships_updated_at`, `trg_business_owner_tenant`, `trg_email_membership`, `trg_guard_maintenance`, `trg_guard_support_role`, `trg_membership_close_employee`, `trg_membership_owner_guard`, `trg_membership_staff_limit`, `trg_membership_sync_employee`, `trg_membership_top_role_guard`, `trg_memberships_guard_remove`, `trg_perm_cache_bump`

<a id="t-businesses"></a>
### businesses

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `name` | text | no |  |  |
| `business_type` | text | no | 'Retail'::text |  |
| `country` | text | no | 'Kenya'::text |  |
| `currency` | text | no | 'Ksh'::text |  |
| `timezone` | text | no | 'Africa/Nairobi'::text |  |
| `default_payment_methods` | text[] | no | ARRAY['Cash'::text, 'M-Pesa'::text, 'Card'::text, 'Bank'::text] |  |
| `description` | text | yes |  |  |
| `address` | text | yes |  |  |
| `logo_url` | text | yes |  |  |
| `cover_image_url` | text | yes |  |  |
| `contact_email` | text | yes |  |  |
| `contact_phone` | text | yes |  |  |
| `primary_color` | text | yes |  |  |
| `secondary_color` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `is_tax_enabled` | boolean | no | false |  |
| `tax_percentage` | numeric | no | 16.0 |  |
| `website_slug` | text | yes |  |  |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `email_inbox_key` | text | yes | substr(md5((gen_random_uuid())::text), 1, 10) |  |
| `website_prefer_subdomain` | boolean | no | false |  |
| `indexnow_key` | text | no | encode(extensions.gen_random_bytes(16), 'hex'::text) |  |
| `place_label` | text | yes |  |  |
| `own_name` | text | yes |  |  |
| `is_main` | boolean | no | false |  |

Constraints:

- Check `businesses_contact_email_check`: `CHECK (((contact_email IS NULL) OR (contact_email = ''::text) OR (contact_email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'::text)))`
- Check `businesses_contact_phone_check`: `CHECK (((contact_phone IS NULL) OR (contact_phone = ''::text) OR (contact_phone ~* '^\+[1-9]\d{1,14}$'::text)))`
- Check `businesses_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Check `businesses_payment_methods_check`: `CHECK (((cardinality(default_payment_methods) >= 1) AND (default_payment_methods <@ ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text])))`
- Check `businesses_website_slug_check`: `CHECK (((website_slug IS NULL) OR (website_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)))`
- Unique `businesses_website_slug_key`: `UNIQUE (website_slug)`

Policies:

- `pol_businesses_insert` (INSERT, public)
- `pol_businesses_select` (SELECT, public)
- `pol_businesses_update` (UPDATE, public)

Triggers: `trg_a_business_default_tenant`, `trg_b_branch_limit`, `trg_branch_name`, `trg_business_name_unique`, `trg_business_tenant_guard`, `trg_business_timezone_guard`, `trg_businesses_company_open`, `trg_businesses_guard_close`, `trg_businesses_updated_at`, `trg_default_loyalty_settings`, `trg_email_business_created`, `trg_guard_maintenance`, `trg_perm_cache_bump_tenant`, `trg_seed_expense_categories`, `trg_seed_petty_cash_categories`, `trg_signin_business`, `trg_tax_needs_etims`, `trg_website_slug_guard`

<a id="t-buying_settings"></a>
### buying_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `bill_tolerance_pct` | numeric(5,2) | no | 2 |  |
| `safety_days` | integer | no | 3 |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `buying_settings_bill_tolerance_pct_check`: `CHECK (((bill_tolerance_pct >= (0)::numeric) AND (bill_tolerance_pct <= (50)::numeric)))`
- Check `buying_settings_safety_days_check`: `CHECK (((safety_days >= 0) AND (safety_days <= 90)))`

Policies:

- `pol_buying_settings_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-canva_connections"></a>
### canva_connections

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `user_id` | uuid | no |  | PK |
| `canva_user_id` | text | yes |  |  |
| `canva_team_id` | text | yes |  |  |
| `display_name` | text | yes |  |  |
| `access_token_enc` | text | no |  |  |
| `refresh_token_enc` | text | no |  |  |
| `access_expires_at` | timestamp with time zone | no |  |  |
| `scopes` | text | yes |  |  |
| `connected_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

<a id="t-canva_oauth_states"></a>
### canva_oauth_states

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `state` | text | no |  | PK |
| `user_id` | uuid | no |  |  |
| `business_id` | uuid | no |  |  |
| `verifier_enc` | text | no |  |  |
| `return_to` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Triggers: `trg_guard_maintenance`

<a id="t-card_payment_secrets"></a>
### card_payment_secrets

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `secret_key` | text | no |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-card_payment_settings"></a>
### card_payment_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `provider` | text | no | 'paystack'::text |  |
| `environment` | text | no | 'test'::text |  |
| `online_enabled` | boolean | no | true |  |
| `terminal_id` | text | yes |  |  |
| `terminal_name` | text | yes |  |  |
| `status` | text | no | 'connected'::text |  |
| `last_error` | text | yes |  |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `prompts_enabled` | boolean | no | true |  |
| `last_webhook_at` | timestamp with time zone | yes |  |  |
| `payout_to` | text | no | 'Bank'::text |  |

Constraints:

- Check `card_payment_settings_environment_check`: `CHECK ((environment = ANY (ARRAY['test'::text, 'live'::text])))`
- Check `card_payment_settings_payout_to_check`: `CHECK ((payout_to = ANY (ARRAY['Bank'::text, 'M-Pesa'::text])))`
- Check `card_payment_settings_provider_check`: `CHECK ((provider = 'paystack'::text))`
- Check `card_payment_settings_status_check`: `CHECK ((status = ANY (ARRAY['connected'::text, 'error'::text])))`

Policies:

- `pol_card_settings_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-card_payments"></a>
### card_payments

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `purpose` | text | no |  |  |
| `channel` | text | no |  |  |
| `status` | text | no | 'pending'::text |  |
| `amount` | numeric(14,2) | no |  |  |
| `amount_paid` | numeric(14,2) | yes |  |  |
| `currency` | text | no | 'KES'::text |  |
| `reference` | text | no |  |  |
| `provider_reference` | text | yes |  |  |
| `authorization_url` | text | yes |  |  |
| `email` | text | yes |  |  |
| `payer_name` | text | yes |  |  |
| `payer_phone` | text | yes |  |  |
| `description` | text | yes |  |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `online_order_id` | uuid | yes |  | FK online_orders(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `payment_id` | uuid | yes |  | FK payments(id) |
| `card_brand` | text | yes |  |  |
| `card_last4` | text | yes |  |  |
| `failure_reason` | text | yes |  |  |
| `requested_by` | text | yes |  |  |
| `raw` | jsonb | yes |  |  |
| `paid_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `paid_method` | text | yes |  |  |
| `in_paystack` | boolean | no | false |  |
| `charge_reference` | text | yes |  |  |

Constraints:

- Check `card_payments_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `card_payments_card_last4_check`: `CHECK (((card_last4 IS NULL) OR (card_last4 ~ '^[0-9]{4}$'::text)))`
- Check `card_payments_channel_check`: `CHECK ((channel = ANY (ARRAY['online'::text, 'terminal'::text])))`
- Check `card_payments_paid_method_check`: `CHECK ((paid_method = ANY (ARRAY['Card'::text, 'M-Pesa'::text, 'Airtel Money'::text])))`
- Check `card_payments_purpose_check`: `CHECK ((purpose = ANY (ARRAY['sale'::text, 'payment'::text, 'online_order'::text])))`
- Check `card_payments_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'success'::text, 'failed'::text, 'cancelled'::text])))`
- Unique `card_payments_reference_key`: `UNIQUE (reference)`

Policies:

- `pol_card_payments_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_paystack_link`, `trg_zz_plan_read_only`

<a id="t-complaint_replies"></a>
### complaint_replies

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `complaint_id` | uuid | no |  | FK complaints(id) |
| `author` | text | no |  |  |
| `role` | text | no |  |  |
| `message` | text | no |  |  |
| `timestamp` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_complaint_replies_select` (SELECT, public)
- `pol_complaint_replies_write` (ALL, public)

<a id="t-complaints"></a>
### complaints

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `customer_name` | text | no |  |  |
| `rating` | integer | no |  |  |
| `comment` | text | no |  |  |
| `timestamp` | timestamp with time zone | no | now() |  |
| `resolved` | boolean | no | false |  |
| `sentiment` | sentiment | no | 'neutral'::sentiment |  |
| `branch` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `feedback_type` | text | no | 'feedback'::text |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `account_id` | uuid | yes |  | FK customer_accounts(id) |
| `archived_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `complaints_feedback_type_check`: `CHECK ((feedback_type = ANY (ARRAY['feedback'::text, 'suggestion'::text, 'complaint'::text])))`
- Check `complaints_rating_check`: `CHECK (((rating >= 1) AND (rating <= 5)))`

Policies:

- `pol_complaints_delete` (DELETE, public)
- `pol_complaints_insert` (INSERT, public)
- `pol_complaints_select` (SELECT, public)
- `pol_complaints_update` (UPDATE, public)

Triggers: `trg_complaints_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-crash_reports"></a>
### crash_reports

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `fingerprint` | text | no |  |  |
| `message` | text | no |  |  |
| `stack` | text | yes |  |  |
| `screen` | text | yes |  |  |
| `platform` | text | yes |  |  |
| `app_version` | text | yes |  |  |
| `occurrences` | integer | no | 1 |  |
| `first_seen_at` | timestamp with time zone | no | now() |  |
| `last_seen_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_crash_reports_select` (SELECT, public)

Triggers: `trg_crash_reports_alert`

<a id="t-credit_note_lines"></a>
### credit_note_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `credit_note_id` | uuid | no |  | FK credit_notes(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `invoice_line_id` | uuid | yes |  | FK sales_invoice_lines(id) |
| `transaction_item_id` | uuid | yes |  | FK transaction_items(id) |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `line_net` | numeric(14,2) | no |  |  |
| `line_vat` | numeric(14,2) | no |  |  |
| `line_total` | numeric(14,2) | no |  |  |
| `unit_cost` | numeric(14,2) | no | 0 |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `credit_note_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `credit_note_lines_quantity_check`: `CHECK ((quantity > (0)::numeric))`

Policies:

- `pol_credit_note_lines_select` (SELECT, public)

Triggers: `trg_credit_line_whole_pack`, `trg_guard_maintenance`, `trg_regular_order_sale_credited`, `trg_zz_plan_read_only`

<a id="t-credit_notes"></a>
### credit_notes

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | text | no |  |  |
| `invoice_id` | uuid | yes |  | FK sales_invoices(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `customer_name` | text | no |  |  |
| `issue_date` | date | no |  |  |
| `reason` | text | no |  |  |
| `settlement` | text | no |  |  |
| `refund_method` | text | yes |  |  |
| `return_stock` | boolean | no | false |  |
| `subtotal` | numeric(14,2) | no | 0 |  |
| `vat_total` | numeric(14,2) | no | 0 |  |
| `total` | numeric(14,2) | no | 0 |  |
| `cost_total` | numeric(14,2) | no | 0 |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `client_ref` | text | yes |  |  |
| `refund_status` | text | yes |  |  |
| `refund_due` | boolean | no | false |  |
| `refund_reference` | text | yes |  |  |
| `refund_paid_at` | timestamp with time zone | yes |  |  |
| `refund_paid_by` | text | yes |  |  |
| `refund_note` | text | yes |  |  |
| `held_for_fix` | boolean | no | false |  |

Constraints:

- Check `credit_notes_check`: `CHECK ((((invoice_id IS NULL) <> (transaction_id IS NULL)) OR ((invoice_id IS NULL) AND (transaction_id IS NULL))))`
- Check `credit_notes_refund_method_check`: `CHECK (((refund_method IS NULL) OR (refund_method = ANY (ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text]))))`
- Check `credit_notes_refund_status_check`: `CHECK ((((settlement = 'refund'::text) AND (refund_status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text]))) OR ((settlement <> 'refund'::text) AND (refund_status IS NULL))))`
- Check `credit_notes_settlement_check`: `CHECK ((settlement = ANY (ARRAY['reduce'::text, 'refund'::text, 'wallet'::text, 'debt'::text])))`
- Unique `credit_notes_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_credit_notes_select` (SELECT, public)

Triggers: `trg_acc_credit_note`, `trg_acc_refund_payout`, `trg_audit_row_change`, `trg_credit_note_refund_guard`, `trg_guard_maintenance`, `trg_kra_queue_credit_note`, `trg_kra_tax_credit_note`, `trg_sale_promotion_refund`, `trg_zz_plan_read_only`

<a id="t-credit_payments"></a>
### credit_payments

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `customer_name` | text | no |  |  |
| `amount_owed` | numeric(14,2) | no | 0.00 |  |
| `amount_paid` | numeric(14,2) | no | 0.00 |  |
| `balance` | numeric(14,2) | yes |  |  |
| `status` | credit_status | no | 'Open'::credit_status |  |
| `due_date` | timestamp with time zone | yes |  |  |
| `settled_at` | timestamp with time zone | yes |  |  |
| `note` | text | yes |  |  |
| `recorded_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `credit_payments_amount_owed_check`: `CHECK ((amount_owed >= (0)::numeric))`
- Check `credit_payments_amount_paid_check`: `CHECK ((amount_paid >= (0)::numeric))`

Policies:

- `pol_credit_payments_insert` (INSERT, public)
- `pol_credit_payments_select` (SELECT, public)
- `pol_credit_payments_update` (UPDATE, public)

Triggers: `trg_a_redirect_merged_customer`, `trg_credit_payments_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customer_account_stores"></a>
### customer_account_stores

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `account_id` | uuid | no |  | PK, FK customer_accounts(id) |
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `delivery_zone_id` | uuid | yes |  | FK delivery_zones(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Triggers: `trg_account_store_zone_branch`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customer_accounts"></a>
### customer_accounts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no |  | PK, FK auth.users(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `name` | text | no |  |  |
| `phone` | text | no |  |  |
| `email` | text | yes |  |  |
| `delivery_address` | text | yes |  |  |
| `delivery_notes` | text | yes |  |  |
| `delivery_zone_id` | uuid | yes |  | FK delivery_zones(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `delivery_building` | text | yes |  |  |
| `delivery_landmark` | text | yes |  |  |
| `first_name` | text | yes |  |  |
| `last_name` | text | yes |  |  |

Constraints:

- Check `customer_accounts_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`

Policies:

- `pol_customer_accounts_select` (SELECT, public)

Triggers: `trg_aa_person_names`, `trg_account_zone_branch`, `trg_cart_follows_branch`, `trg_customer_accounts_updated_at`, `trg_email_welcome`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customer_duplicate_dismissals"></a>
### customer_duplicate_dismissals

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_ids` | uuid[] | no |  |  |
| `dismissed_by` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_customer_duplicate_dismissals_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customer_ledger"></a>
### customer_ledger

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `type` | text | no |  |  |
| `amount` | numeric(14,2) | no | 0.00 |  |
| `wallet_balance` | numeric(14,2) | no | 0.00 |  |
| `debt_balance` | numeric(14,2) | no | 0.00 |  |
| `recorded_by` | text | no |  |  |
| `note` | text | yes |  |  |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `reference_id` | text | yes |  |  |
| `ref_no` | text | yes |  |  |

Constraints:

- Check `customer_ledger_type_check`: `CHECK ((type = ANY (ARRAY['wallet_topup'::text, 'wallet_usage'::text, 'debt_creation'::text, 'debt_payment'::text, 'debt_adjustment'::text, 'refund'::text, 'referral_reward'::text, 'referral_reversal'`

Policies:

- `pol_customer_ledger_insert` (INSERT, public)
- `pol_customer_ledger_select` (SELECT, public)

Triggers: `trg_0_guard_direct_write`, `trg_a_redirect_merged_customer`, `trg_acc_cledger`, `trg_customer_ledger_readable_note`, `trg_guard_maintenance`, `trg_ref_no`, `trg_zz_plan_read_only`

<a id="t-customer_merges"></a>
### customer_merges

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `kept_customer_id` | uuid | no |  |  |
| `merged_customer_id` | uuid | no |  |  |
| `kept_before` | jsonb | no |  |  |
| `merged_before` | jsonb | no |  |  |
| `moved_rows` | jsonb | no |  |  |
| `merged_by` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_customer_merges_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customer_messages"></a>
### customer_messages

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `account_id` | uuid | no |  | FK customer_accounts(id) |
| `sender` | text | no |  |  |
| `staff_name` | text | yes |  |  |
| `body` | text | no |  |  |
| `order_id` | uuid | yes |  | FK online_orders(id) |
| `read_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `customer_messages_body_check`: `CHECK (((length(TRIM(BOTH FROM body)) >= 1) AND (length(TRIM(BOTH FROM body)) <= 1000)))`
- Check `customer_messages_sender_check`: `CHECK ((sender = ANY (ARRAY['customer'::text, 'staff'::text, 'system'::text])))`

Policies:

- `pol_customer_messages_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customer_order_schedules"></a>
### customer_order_schedules

Replaced by regular_orders (20261130005). Kept read-only: past online_orders.schedule_id point here.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `account_id` | uuid | no |  | FK customer_accounts(id) |
| `items` | jsonb | no |  |  |
| `days_of_week` | integer[] | no |  |  |
| `fulfilment` | text | no |  |  |
| `delivery_address` | text | yes |  |  |
| `notes` | text | yes |  |  |
| `active` | boolean | no | true |  |
| `next_run_date` | date | no |  |  |
| `last_run_date` | date | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `customer_order_schedules_fulfilment_check`: `CHECK ((fulfilment = ANY (ARRAY['delivery'::text, 'pickup'::text])))`

Policies:

- `pol_order_schedules_select` (SELECT, public)

Triggers: `trg_customer_order_schedules_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-customers"></a>
### customers

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `phone` | text | no |  |  |
| `email` | text | yes |  |  |
| `loyalty_points` | integer | no | 0 |  |
| `join_date` | timestamp with time zone | no | now() |  |
| `tier` | customer_tier | no | 'Bronze'::customer_tier |  |
| `purchases_count` | integer | no | 0 |  |
| `debt_balance` | numeric(14,2) | no | 0.00 |  |
| `wallet_balance` | numeric(14,2) | no | 0.00 |  |
| `description` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `customer_type` | text | no | 'individual'::text |  |
| `payment_terms` | text | no | 'pay_now'::text |  |
| `delivery_frequency` | text | no | 'none'::text |  |
| `merged_into_id` | uuid | yes |  | FK customers(id) |
| `notify_service` | boolean | no | true |  |
| `notify_promotions` | boolean | no | false |  |
| `account_number` | text | no | (nextval('customer_account_number_seq'::regclass))::text |  |
| `delivery_zone_id` | uuid | yes |  | FK delivery_zones(id) |
| `delivery_address` | text | yes |  |  |
| `delivery_building` | text | yes |  |  |
| `delivery_landmark` | text | yes |  |  |
| `delivery_notes` | text | yes |  |  |
| `erased_at` | timestamp with time zone | yes |  |  |
| `first_name` | text | yes |  |  |
| `last_name` | text | yes |  |  |
| `kra_pin` | text | yes |  |  |

Constraints:

- Check `customers_customer_type_check`: `CHECK ((customer_type = ANY (ARRAY['individual'::text, 'institution'::text, 'business'::text, 'other'::text])))`
- Check `customers_debt_balance_check`: `CHECK ((debt_balance >= (0)::numeric))`
- Check `customers_delivery_frequency_check`: `CHECK ((delivery_frequency = ANY (ARRAY['none'::text, 'daily'::text, 'weekly'::text, 'monthly'::text])))`
- Check `customers_kra_pin_check`: `CHECK (((kra_pin IS NULL) OR (kra_pin ~ '^[AP][0-9]{9}[A-Z]$'::text)))`
- Check `customers_loyalty_points_check`: `CHECK ((loyalty_points >= 0))`
- Check `customers_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Check `customers_payment_terms_check`: `CHECK ((payment_terms = ANY (ARRAY['pay_now'::text, 'weekly'::text, 'monthly'::text])))`
- Check `customers_purchases_count_check`: `CHECK ((purchases_count >= 0))`
- Check `customers_wallet_balance_check`: `CHECK ((wallet_balance >= (0)::numeric))`

Policies:

- `pol_customers_delete` (DELETE, public)
- `pol_customers_insert` (INSERT, public)
- `pol_customers_select` (SELECT, public)
- `pol_customers_update` (UPDATE, public)

Triggers: `trg_aa_person_names`, `trg_audit_row_change`, `trg_block_merged_customer_balances`, `trg_capitalize_customer_name`, `trg_customer_standard`, `trg_customer_to_account`, `trg_customers_guard_delete`, `trg_customers_updated_at`, `trg_flag_duplicate_signup`, `trg_guard_customer_balances`, `trg_guard_maintenance`, `trg_keep_customer_account_number`, `trg_raise_customer_tier`, `trg_wallet_pays_debt`, `trg_zz_plan_read_only`

<a id="t-daraja_callbacks"></a>
### daraja_callbacks

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `kind` | text | no |  |  |
| `dedupe_key` | text | yes |  |  |
| `payload` | jsonb | no |  |  |
| `status` | text | no | 'received'::text |  |
| `result` | text | yes |  |  |
| `error` | text | yes |  |  |
| `attempts` | integer | no | 0 |  |
| `deliveries` | integer | no | 1 |  |
| `received_at` | timestamp with time zone | no | now() |  |
| `last_received_at` | timestamp with time zone | no | now() |  |
| `next_try_at` | timestamp with time zone | no | now() |  |
| `processed_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `daraja_callbacks_kind_check`: `CHECK ((kind = ANY (ARRAY['stk'::text, 'c2b_confirmation'::text, 'c2b_validation'::text])))`
- Check `daraja_callbacks_status_check`: `CHECK ((status = ANY (ARRAY['received'::text, 'processed'::text, 'unmatched'::text, 'failed'::text, 'rejected'::text])))`
- Unique `daraja_callbacks_kind_dedupe_key_key`: `UNIQUE (kind, dedupe_key)`

<a id="t-dashboard_analytics_snapshots"></a>
### dashboard_analytics_snapshots

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `snapshot_date` | date | no |  |  |
| `timeframe` | text | no | 'daily'::text |  |
| `total_sales` | numeric(14,2) | no | 0.00 |  |
| `total_expenses` | numeric(14,2) | no | 0.00 |  |
| `net_profit` | numeric(14,2) | yes |  |  |
| `order_count` | integer | no | 0 |  |
| `avg_order_value` | numeric(14,2) | no | 0.00 |  |
| `top_product_id` | uuid | yes |  | FK products(id) |
| `top_category` | text | yes |  |  |
| `payment_breakdown` | jsonb | no | '{}'::jsonb |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `dashboard_analytics_snapshots_order_count_check`: `CHECK ((order_count >= 0))`
- Check `dashboard_analytics_snapshots_timeframe_check`: `CHECK ((timeframe = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text])))`
- Unique `dashboard_analytics_snapshots_business_id_snapshot_date_tim_key`: `UNIQUE (business_id, snapshot_date, timeframe)`

Policies:

- `pol_dashboard_analytics_snapshots_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-data_exports"></a>
### data_exports

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `requested_by` | uuid | yes |  | FK users(id) |
| `reason` | text | no | 'owner'::text |  |
| `status` | text | no | 'queued'::text |  |
| `path` | text | yes |  |  |
| `size_bytes` | bigint | yes |  |  |
| `tables_count` | integer | yes |  |  |
| `rows_count` | bigint | yes |  |  |
| `files_count` | integer | yes |  |  |
| `files_skipped` | integer | yes |  |  |
| `error` | text | yes |  |  |
| `attempts` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `started_at` | timestamp with time zone | yes |  |  |
| `ready_at` | timestamp with time zone | yes |  |  |
| `expires_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `data_exports_reason_check`: `CHECK ((reason = ANY (ARRAY['owner'::text, 'before_delete'::text])))`
- Check `data_exports_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'building'::text, 'ready'::text, 'failed'::text, 'expired'::text])))`

Policies:

- `data_exports_read` (SELECT, authenticated)

<a id="t-debt_payments"></a>
### debt_payments

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `amount_paid` | numeric(14,2) | no | 0.00 |  |
| `remaining_debt` | numeric(14,2) | no | 0.00 |  |
| `payment_method` | text | no |  |  |
| `recorded_by` | text | no |  |  |
| `note` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `debt_payments_amount_paid_check`: `CHECK ((amount_paid > (0)::numeric))`
- Check `debt_payments_payment_method_check`: `CHECK ((payment_method = ANY (ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text])))`
- Check `debt_payments_remaining_debt_check`: `CHECK ((remaining_debt >= (0)::numeric))`

Policies:

- `pol_debt_payments_insert` (INSERT, public)
- `pol_debt_payments_select` (SELECT, public)

Triggers: `trg_a_redirect_merged_customer`, `trg_debt_payment_points`, `trg_email_debt_payment`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-delivery_trips"></a>
### delivery_trips

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `rider_pay` | numeric(14,2) | no |  |  |
| `label` | text | yes |  |  |
| `created_by` | uuid | yes |  | FK users(id) |
| `created_by_name` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `delivery_trips_rider_pay_check`: `CHECK ((rider_pay >= (0)::numeric))`

Triggers: `trg_acc_rider_pay_trip`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-delivery_zones"></a>
### delivery_zones

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `fee` | numeric(14,2) | no | 0.00 |  |
| `active` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `created_by` | uuid | yes |  |  |
| `created_by_name` | text | yes |  |  |
| `updated_by_name` | text | yes |  |  |

Constraints:

- Check `delivery_zones_fee_check`: `CHECK ((fee >= (0)::numeric))`
- Check `delivery_zones_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Unique `delivery_zones_business_id_name_key`: `UNIQUE (business_id, name)`

Policies:

- `pol_delivery_zones_delete` (DELETE, public)
- `pol_delivery_zones_insert` (INSERT, public)
- `pol_delivery_zones_select` (SELECT, public)
- `pol_delivery_zones_update` (UPDATE, public)

Triggers: `trg_audit_row_change`, `trg_guard_maintenance`, `trg_stamp_delivery_zone`, `trg_zz_plan_read_only`

<a id="t-device_fcm_tokens"></a>
### device_fcm_tokens

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `user_id` | uuid | no |  | FK users(id) |
| `device_token` | text | no |  |  |
| `device_type` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `sound` | text | no | 'beep'::text |  |
| `last_sound_at` | timestamp with time zone | yes |  |  |

Constraints:

- Unique `device_fcm_tokens_user_id_device_token_key`: `UNIQUE (user_id, device_token)`

Policies:

- `pol_device_fcm_delete` (DELETE, public)
- `pol_device_fcm_insert` (INSERT, public)
- `pol_device_fcm_select` (SELECT, public)
- `pol_device_fcm_update` (UPDATE, public)

<a id="t-doc_counters"></a>
### doc_counters

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `kind` | text | no |  | PK |
| `year` | integer | no |  | PK |
| `last_no` | integer | no | 0 |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-email_automations"></a>
### email_automations

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `kind` | text | no |  | FK email_kinds(kind) |
| `enabled` | boolean | no |  |  |
| `delay_minutes` | integer | no | 0 |  |
| `cooldown_hours` | integer | no | 0 |  |
| `recipient_roles` | text[] | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Constraints:

- Check `email_automations_cooldown_hours_check`: `CHECK (((cooldown_hours >= 0) AND (cooldown_hours <= 720)))`
- Check `email_automations_delay_minutes_check`: `CHECK (((delay_minutes >= 0) AND (delay_minutes <= 10080)))`
- Unique `email_automations_business_id_kind_key`: `UNIQUE NULLS NOT DISTINCT (business_id, kind)`

Triggers: `trg_zz_plan_read_only`

<a id="t-email_broadcasts"></a>
### email_broadcasts

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `name` | text | yes |  |  |
| `subject` | text | no | ''::text |  |
| `blocks` | jsonb | no | '[]'::jsonb |  |
| `audience` | jsonb | no | '{"mode": "all"}'::jsonb |  |
| `status` | text | no | 'draft'::text |  |
| `send_at` | timestamp with time zone | yes |  |  |
| `sent_at` | timestamp with time zone | yes |  |  |
| `left_out` | jsonb | no | '[]'::jsonb |  |
| `created_by` | uuid | yes |  | FK users(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `email_broadcasts_status_check`: `CHECK ((status = ANY (ARRAY['draft'::text, 'template'::text, 'scheduled'::text, 'sent'::text, 'cancelled'::text])))`

Triggers: `trg_zz_plan_read_only`

<a id="t-email_events"></a>
### email_events

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no |  | PK |
| `outbox_id` | uuid | no |  | FK email_outbox(id) |
| `at` | timestamp with time zone | no | now() |  |
| `event` | text | no |  |  |
| `detail` | text | yes |  |  |
| `provider_event_id` | text | yes |  |  |

Constraints:

- Check `email_events_event_check`: `CHECK ((event = ANY (ARRAY['queued'::text, 'skipped'::text, 'attempt'::text, 'accepted'::text, 'retry'::text, 'failed'::text, 'delivered'::text, 'delayed'::text, 'opened'::text, 'clicked'::text, 'boun`
- Unique `email_events_provider_event_id_key`: `UNIQUE (provider_event_id)`

<a id="t-email_inbox_blocks"></a>
### email_inbox_blocks

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | yes |  | FK businesses(id) |
| `email` | text | no |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `email_inbox_blocks_business_id_email_key`: `UNIQUE NULLS NOT DISTINCT (business_id, email)`

Triggers: `trg_zz_plan_read_only`

<a id="t-email_inbox_unfiled"></a>
### email_inbox_unfiled

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `provider_id` | text | yes |  |  |
| `from_address` | text | no | ''::text |  |
| `to_addresses` | text[] | no | '{}'::text[] |  |
| `subject` | text | no | ''::text |  |
| `reason` | text | no |  |  |
| `received_at` | timestamp with time zone | no | now() |  |

Policies:

- `email_inbox_unfiled_read` (SELECT, authenticated)

<a id="t-email_kinds"></a>
### email_kinds

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `kind` | text | no |  | PK |
| `category` | text | no |  |  |
| `identity` | text | no |  |  |
| `purpose` | text | no |  |  |
| `label` | text | no |  |  |
| `description` | text | no |  |  |
| `trigger_text` | text | no |  |  |
| `recipient_text` | text | no |  |  |
| `mandatory` | boolean | no | false |  |
| `default_on` | boolean | no | true |  |
| `attachment` | text | no | 'none'::text |  |
| `instant` | boolean | no | false |  |
| `default_delay_minutes` | integer | no | 0 |  |
| `default_cooldown_hours` | integer | no | 0 |  |
| `default_roles` | text[] | yes |  |  |
| `variables` | text[] | no | '{}'::text[] |  |
| `sort` | integer | no | 0 |  |

Constraints:

- Check `email_kinds_attachment_check`: `CHECK ((attachment = ANY (ARRAY['none'::text, 'pdf'::text])))`
- Check `email_kinds_category_check`: `CHECK ((category = ANY (ARRAY['account'::text, 'team'::text, 'billing'::text, 'orders'::text, 'sales'::text, 'buying'::text, 'stock'::text, 'payments'::text, 'marketing'::text, 'inbox'::text])))`
- Check `email_kinds_identity_check`: `CHECK ((identity = ANY (ARRAY['platform'::text, 'business'::text])))`
- Check `email_kinds_purpose_check`: `CHECK ((purpose = ANY (ARRAY['account'::text, 'security'::text, 'service'::text, 'promotion'::text, 'staff'::text, 'billing'::text])))`

Policies:

- `email_kinds_read` (SELECT, authenticated)

<a id="t-email_mailbox_settings"></a>
### email_mailbox_settings

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `mailbox` | text | no |  | PK |
| `roles` | text[] | no | '{}'::text[] |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Triggers: `trg_zz_plan_read_only`

<a id="t-email_mailboxes"></a>
### email_mailboxes

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `scope` | text | no |  | PK |
| `mailbox` | text | no |  | PK |
| `label` | text | no |  |  |
| `description` | text | no |  |  |
| `default_roles` | text[] | no | '{}'::text[] |  |
| `sort` | integer | no | 0 |  |

Constraints:

- Check `email_mailboxes_mailbox_check`: `CHECK ((mailbox ~ '^[a-z]+$'::text))`
- Check `email_mailboxes_scope_check`: `CHECK ((scope = ANY (ARRAY['business'::text, 'platform'::text])))`

Policies:

- `email_mailboxes_read` (SELECT, authenticated)

<a id="t-email_message_files"></a>
### email_message_files

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `message_id` | uuid | no |  | FK email_messages(id) |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `position` | integer | no |  |  |
| `filename` | text | no |  |  |
| `content_type` | text | yes |  |  |
| `bytes` | integer | yes |  |  |
| `path` | text | no |  |  |
| `stored` | boolean | no | false |  |
| `skipped_reason` | text | yes |  |  |

Constraints:

- Unique `email_message_files_path_key`: `UNIQUE (path)`

Triggers: `trg_zz_plan_read_only`

<a id="t-email_messages"></a>
### email_messages

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `thread_id` | uuid | no |  | FK email_threads(id) |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `direction` | text | no |  |  |
| `from_email` | text | no |  |  |
| `from_name` | text | yes |  |  |
| `to_email` | text | no |  |  |
| `subject` | text | no | ''::text |  |
| `body_text` | text | yes |  |  |
| `body_html` | text | yes |  |  |
| `message_id` | text | yes |  |  |
| `in_reply_to` | text | yes |  |  |
| `provider_id` | text | yes |  |  |
| `auto_reply` | boolean | no | false |  |
| `outbox_id` | uuid | yes |  | FK email_outbox(id) |
| `sent_by` | uuid | yes |  | FK users(id) |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `email_messages_direction_check`: `CHECK ((direction = ANY (ARRAY['in'::text, 'out'::text])))`

Triggers: `trg_zz_plan_read_only`

<a id="t-email_outbox"></a>
### email_outbox

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `kind` | text | no |  | FK email_kinds(kind) |
| `purpose` | text | no |  |  |
| `to_email` | text | yes |  |  |
| `to_name` | text | yes |  |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `account_id` | uuid | yes |  |  |
| `order_id` | uuid | yes |  | FK online_orders(id) |
| `campaign_id` | uuid | yes |  | FK marketing_campaigns(id) |
| `payload` | jsonb | no | '{}'::jsonb |  |
| `dedupe_key` | text | no |  |  |
| `status` | text | no | 'queued'::text |  |
| `attempts` | integer | no | 0 |  |
| `send_after` | timestamp with time zone | no | now() |  |
| `next_attempt_at` | timestamp with time zone | no | now() |  |
| `locked_until` | timestamp with time zone | yes |  |  |
| `last_error` | text | yes |  |  |
| `provider_id` | text | yes |  |  |
| `sent_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `user_id` | uuid | yes |  |  |
| `ref_type` | text | yes |  |  |
| `ref_id` | uuid | yes |  |  |
| `subject` | text | yes |  |  |
| `attachment` | jsonb | yes |  |  |
| `max_attempts` | integer | no | 5 |  |
| `delivered_at` | timestamp with time zone | yes |  |  |
| `opened_at` | timestamp with time zone | yes |  |  |
| `bounced_at` | timestamp with time zone | yes |  |  |
| `finished_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `email_outbox_purpose_check`: `CHECK ((purpose = ANY (ARRAY['account'::text, 'security'::text, 'service'::text, 'promotion'::text, 'staff'::text, 'billing'::text])))`
- Check `email_outbox_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'sending'::text, 'sent'::text, 'delivered'::text, 'delayed'::text, 'opened'::text, 'bounced'::text, 'complained'::text, 'failed'::text, 'skipped'::text])))`
- Unique `email_outbox_dedupe_key_key`: `UNIQUE (dedupe_key)`

<a id="t-email_suppressions"></a>
### email_suppressions

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `email` | text | no |  | PK |
| `reason` | text | no |  |  |
| `outbox_id` | uuid | yes |  | FK email_outbox(id) |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `email_suppressions_reason_check`: `CHECK ((reason = ANY (ARRAY['bounced'::text, 'complained'::text])))`

<a id="t-email_template_drafts"></a>
### email_template_drafts

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `kind` | text | no |  | FK email_kinds(kind) |
| `fields` | jsonb | no | '{}'::jsonb |  |
| `updated_by` | uuid | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Triggers: `trg_zz_plan_read_only`

<a id="t-email_template_overrides"></a>
### email_template_overrides

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `kind` | text | no |  | FK email_kinds(kind) |
| `subject` | text | yes |  |  |
| `preheader` | text | yes |  |  |
| `heading` | text | yes |  |  |
| `intro` | text | yes |  |  |
| `button_label` | text | yes |  |  |
| `note` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Constraints:

- Check `email_template_overrides_button_label_check`: `CHECK ((length(button_label) <= 40))`
- Check `email_template_overrides_heading_check`: `CHECK ((length(heading) <= 120))`
- Check `email_template_overrides_intro_check`: `CHECK ((length(intro) <= 1500))`
- Check `email_template_overrides_note_check`: `CHECK ((length(note) <= 600))`
- Check `email_template_overrides_preheader_check`: `CHECK ((length(preheader) <= 150))`
- Check `email_template_overrides_subject_check`: `CHECK ((length(subject) <= 150))`
- Unique `email_template_overrides_business_id_kind_key`: `UNIQUE NULLS NOT DISTINCT (business_id, kind)`

Triggers: `email_template_overrides_clear_draft`, `trg_zz_plan_read_only`

<a id="t-email_thread_reads"></a>
### email_thread_reads

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `thread_id` | uuid | no |  | PK, FK email_threads(id) |
| `user_id` | uuid | no |  | PK, FK users(id) |
| `read_at` | timestamp with time zone | no | now() |  |

<a id="t-email_threads"></a>
### email_threads

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `mailbox` | text | no |  |  |
| `token` | text | no | substr(md5((gen_random_uuid())::text), 1, 12) |  |
| `subject` | text | no | ''::text |  |
| `subject_key` | text | no | ''::text |  |
| `contact_email` | text | no |  |  |
| `contact_name` | text | yes |  |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `status` | text | no | 'open'::text |  |
| `message_count` | integer | no | 0 |  |
| `last_message_at` | timestamp with time zone | no | now() |  |
| `last_inbound_at` | timestamp with time zone | yes |  |  |
| `last_direction` | text | yes |  |  |
| `preview` | text | yes |  |  |
| `status_by` | uuid | yes |  |  |
| `status_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `email_threads_last_direction_check`: `CHECK ((last_direction = ANY (ARRAY['in'::text, 'out'::text])))`
- Check `email_threads_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text, 'spam'::text])))`
- Unique `email_threads_token_key`: `UNIQUE (token)`

Policies:

- `email_threads_read` (SELECT, authenticated)

Triggers: `trg_zz_plan_read_only`

<a id="t-email_user_optouts"></a>
### email_user_optouts

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `user_id` | uuid | no |  | PK, FK users(id) |
| `kind` | text | no |  | PK, FK email_kinds(kind) |
| `created_at` | timestamp with time zone | no | now() |  |

<a id="t-employee_pay"></a>
### employee_pay

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `employee_id` | uuid | no |  | PK, FK employees(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `salary` | numeric(14,2) | yes |  |  |
| `pay_period` | text | no | 'Monthly'::text |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | text | yes |  |  |

Constraints:

- Check `employee_pay_pay_period_check`: `CHECK ((pay_period = ANY (ARRAY['Hourly'::text, 'Daily'::text, 'Weekly'::text, 'Monthly'::text])))`
- Check `employee_pay_salary_check`: `CHECK (((salary IS NULL) OR (salary >= (0)::numeric)))`

Policies:

- `pol_employee_pay_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-employees"></a>
### employees

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no |  | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `user_id` | uuid | yes |  | FK users(id) |
| `name` | text | no |  |  |
| `role` | employee_role | no | 'Staff'::employee_role |  |
| `email` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `pin` | text | no | '0000'::text |  |
| `active_shift_id` | uuid | yes |  | FK shifts(id) |
| `tasks` | jsonb | no | '[]'::jsonb |  |
| `avatar` | text | yes |  |  |
| `assigned_branches` | jsonb | no | '[]'::jsonb |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `last_seen_at` | timestamp with time zone | yes |  |  |
| `employee_number` | text | yes |  |  |
| `job_title` | text | yes |  |  |
| `department` | text | yes |  |  |
| `employment_status` | text | no | 'Active'::text |  |
| `work_schedule` | text | yes |  |  |
| `started_on` | date | yes |  |  |
| `left_at` | timestamp with time zone | yes |  |  |
| `first_name` | text | yes |  |  |
| `last_name` | text | yes |  |  |

Constraints:

- Check `employees_detail_lengths_check`: `CHECK (((length(COALESCE(employee_number, ''::text)) <= 30) AND (length(COALESCE(job_title, ''::text)) <= 80) AND (length(COALESCE(department, ''::text)) <= 80) AND (length(COALESCE(work_schedule, '':`
- Check `employees_employment_status_check`: `CHECK ((employment_status = ANY (ARRAY['Active'::text, 'On leave'::text, 'Suspended'::text, 'Left'::text])))`

Policies:

- `pol_employees_select` (SELECT, public)
- `pol_employees_write` (ALL, public)

Triggers: `trg_aa_person_names`, `trg_audit_row_change`, `trg_employee_sensitive_audit`, `trg_employees_updated_at`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-expense_categories"></a>
### expense_categories

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `status` | expense_category_status | no | 'Enabled'::expense_category_status |  |
| `is_custom` | boolean | no | false |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `expense_categories_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Unique `expense_categories_business_id_name_key`: `UNIQUE (business_id, name)`

Policies:

- `pol_expense_categories_delete` (DELETE, public)
- `pol_expense_categories_insert` (INSERT, public)
- `pol_expense_categories_select` (SELECT, public)
- `pol_expense_categories_update` (UPDATE, public)

Triggers: `trg_audit_row_change`, `trg_expense_categories_updated_at`, `trg_expense_category_in_use`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-expenses"></a>
### expenses

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `category_id` | uuid | yes |  | FK expense_categories(id) |
| `category` | text | no |  |  |
| `amount` | numeric(14,2) | no | 0.00 |  |
| `description` | text | yes |  |  |
| `date` | timestamp with time zone | no | now() |  |
| `staff_name` | text | no |  |  |
| `receipt_ref` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `payment_method` | text | yes | 'Cash'::text |  |
| `source` | text | no | 'expense'::text |  |
| `employee_id` | uuid | yes |  | FK employees(id) |
| `reference_id` | text | yes |  |  |
| `removed_by` | text | yes |  |  |
| `removed_reason` | text | yes |  |  |
| `original_method` | text | yes |  |  |
| `rider_payment` | boolean | no | false |  |
| `ref_no` | text | yes |  |  |
| `provider_fee` | boolean | no | false |  |

Constraints:

- Check `expenses_amount_check`: `CHECK ((amount >= (0)::numeric))`
- Check `expenses_payment_method_check`: `CHECK ((payment_method = ANY (ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text, 'Paystack'::text])))`
- Check `expenses_source_check`: `CHECK ((source = ANY (ARRAY['expense'::text, 'petty_cash'::text])))`

Policies:

- `pol_expenses_delete` (DELETE, public)
- `pol_expenses_insert` (INSERT, public)
- `pol_expenses_select` (SELECT, public)
- `pol_expenses_update` (UPDATE, public)

Triggers: `trg_acc_expense`, `trg_audit_row_change`, `trg_expense_fee_guard`, `trg_expenses_updated_at`, `trg_guard_direct_write`, `trg_guard_maintenance`, `trg_guard_rider_payment`, `trg_process_expense_asset_update`, `trg_ref_no`, `trg_zz_plan_read_only`

<a id="t-integration_configurations"></a>
### integration_configurations

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `section` | text | no |  |  |
| `payload` | jsonb | no | '{}'::jsonb |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `integration_configurations_business_id_section_key`: `UNIQUE (business_id, section)`

Policies:

- `pol_integration_configurations_delete` (DELETE, public)
- `pol_integration_configurations_insert` (INSERT, public)
- `pol_integration_configurations_select` (SELECT, public)
- `pol_integration_configurations_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_integration_configurations_updated_at`, `trg_zz_plan_read_only`

<a id="t-inventory_adjustments"></a>
### inventory_adjustments

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `product_name` | text | no |  |  |
| `type` | inventory_adjustment_type | no |  |  |
| `quantity_adjusted` | numeric(14,1) | no |  |  |
| `previous_stock` | numeric(14,1) | no |  |  |
| `new_stock` | numeric(14,1) | no |  |  |
| `timestamp` | timestamp with time zone | no | now() |  |
| `reason` | text | no |  |  |
| `staff_name` | text | no |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `batch_id` | uuid | yes |  | FK production_batches(id) |
| `reference_number` | text | yes |  |  |
| `notes` | text | yes |  |  |
| `ref_no` | text | yes |  |  |
| `for_product_id` | uuid | yes |  | FK products(id) |
| `value_rounding` | numeric(14,2) | no | 0 |  |

Constraints:

- Check `inventory_adjustments_new_stock_check`: `CHECK ((new_stock >= (0)::numeric))`
- Check `inventory_adjustments_previous_stock_check`: `CHECK ((previous_stock >= (0)::numeric))`

Policies:

- `pol_inventory_adjustments_insert` (INSERT, public)
- `pol_inventory_adjustments_select` (SELECT, public)

Triggers: `trg_0_guard_direct_write`, `trg_acc_stock_adj`, `trg_guard_maintenance`, `trg_inventory_adjustments_updated_at`, `trg_ref_no`, `trg_zz_plan_read_only`

<a id="t-invitations"></a>
### invitations

Row-level security: **on**. Table grants: authenticated: DELETE, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `invited_by` | uuid | yes |  | FK users(id) |
| `name` | text | no |  |  |
| `email` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `role` | employee_role | no | 'Staff'::employee_role |  |
| `invitation_token` | text | no | encode(gen_random_bytes(32), 'hex'::text) |  |
| `expires_at` | timestamp with time zone | no | (now() + '72:00:00'::interval) |  |
| `accepted_at` | timestamp with time zone | yes |  |  |
| `status` | invitation_status | no | 'Pending'::invitation_status |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `claimed_by` | uuid | yes |  | FK auth.users(id) |
| `claimed_at` | timestamp with time zone | yes |  |  |
| `claimed_name` | text | yes |  |  |
| `claimed_phone` | text | yes |  |  |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `first_name` | text | yes |  |  |
| `last_name` | text | yes |  |  |

Constraints:

- Unique `invitations_invitation_token_key`: `UNIQUE (invitation_token)`

Policies:

- `pol_invitations_delete` (DELETE, public)
- `pol_invitations_select` (SELECT, public)
- `pol_invitations_update` (UPDATE, public)

Triggers: `trg_aa_person_names`, `trg_check_invitation_email`, `trg_email_aa_invite_code`, `trg_email_invitation`, `trg_email_invitation_gone`, `trg_guard_maintenance`, `trg_guard_support_invitation`, `trg_hash_invitation_token`, `trg_invitation_not_owner`, `trg_invitation_staff_limit`, `trg_invitations_updated_at`, `trg_zz_plan_read_only`

<a id="t-invoice_counters"></a>
### invoice_counters

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `last_number` | integer | no | 0 |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `invoice_counters_last_number_check`: `CHECK ((last_number >= 0))`

Policies:

- `pol_invoice_counters_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-invoice_payments"></a>
### invoice_payments

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `invoice_id` | uuid | no |  | FK sales_invoices(id) |
| `payment_id` | uuid | yes |  | FK payments(id) |
| `amount` | numeric(14,2) | no |  |  |
| `method` | text | no |  |  |
| `reference` | text | yes |  |  |
| `paid_at` | timestamp with time zone | no | now() |  |
| `recorded_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `voided_at` | timestamp with time zone | yes |  |  |
| `voided_by` | text | yes |  |  |
| `void_reason` | text | yes |  |  |

Constraints:

- Check `invoice_payments_amount_check`: `CHECK ((amount > (0)::numeric))`

Policies:

- `pol_invoice_payments_select` (SELECT, public)

Triggers: `trg_acc_invoice_payment`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-invoices"></a>
### invoices

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `number` | integer | no |  |  |
| `invoice_no` | text | no |  |  |
| `issued_at` | date | no |  |  |
| `due_at` | date | yes |  |  |
| `balance_due` | numeric(14,2) | no | 0 |  |
| `document` | jsonb | no |  |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `archived_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `invoices_number_check`: `CHECK ((number > 0))`
- Unique `invoices_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_invoices_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-join_requests"></a>
### join_requests

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `auth_user_id` | uuid | no |  |  |
| `user_id` | uuid | yes |  |  |
| `name` | text | no |  |  |
| `email` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `status` | text | no | 'pending'::text |  |
| `role` | employee_role | yes |  |  |
| `decided_by` | uuid | yes |  |  |
| `decided_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `join_code_id` | uuid | yes |  | FK business_join_codes(id) |

Constraints:

- Check `join_requests_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])))`

Policies:

- `pol_join_requests_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_etims_credit_notes"></a>
### kra_etims_credit_notes

A credit note on a KRA-reported sale, sent to KRA as a refund receipt (rcptTyCd R) naming the sale's invoice.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `credit_note_id` | uuid | no |  | PK, FK credit_notes(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `transaction_id` | uuid | no |  | FK kra_etims_receipts(transaction_id) |
| `environment` | text | no |  |  |
| `status` | text | no | 'queued'::text |  |
| `invoice_no` | integer | yes |  |  |
| `org_invoice_no` | integer | yes |  |  |
| `kra_pin` | text | yes |  |  |
| `branch_id` | text | yes |  |  |
| `sdc_id` | text | yes |  |  |
| `mrc_no` | text | yes |  |  |
| `rcpt_no` | integer | yes |  |  |
| `tot_rcpt_no` | integer | yes |  |  |
| `internal_data` | text | yes |  |  |
| `rcpt_signature` | text | yes |  |  |
| `signed_at_kra` | text | yes |  |  |
| `qr_url` | text | yes |  |  |
| `attempts` | integer | no | 0 |  |
| `last_error` | text | yes |  |  |
| `next_attempt_at` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `provider` | text | no | 'digitax'::text |  |
| `provider_sale_id` | text | yes |  |  |

Constraints:

- Check `kra_etims_credit_notes_environment_check`: `CHECK ((environment = ANY (ARRAY['sandbox'::text, 'production'::text])))`
- Check `kra_etims_credit_notes_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'pending'::text, 'signed'::text, 'failed'::text])))`

Policies:

- `pol_kra_credit_notes_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_etims_items"></a>
### kra_etims_items

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `item_key` | text | no |  | PK |
| `item_code` | text | no |  |  |
| `item_class_code` | text | no |  |  |
| `tax_type` | text | no |  |  |
| `registered_at` | timestamp with time zone | no | now() |  |
| `provider_item_id` | text | yes |  |  |

Constraints:

- Unique `kra_etims_items_business_id_item_code_key`: `UNIQUE (business_id, item_code)`

Policies:

- `pol_kra_items_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_etims_receipts"></a>
### kra_etims_receipts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `transaction_id` | uuid | no |  | PK, FK transactions(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `environment` | text | no |  |  |
| `status` | text | no |  |  |
| `invoice_no` | integer | yes |  |  |
| `kra_pin` | text | yes |  |  |
| `branch_id` | text | yes |  |  |
| `sdc_id` | text | yes |  |  |
| `mrc_no` | text | yes |  |  |
| `rcpt_no` | integer | yes |  |  |
| `tot_rcpt_no` | integer | yes |  |  |
| `internal_data` | text | yes |  |  |
| `rcpt_signature` | text | yes |  |  |
| `signed_at_kra` | text | yes |  |  |
| `qr_url` | text | yes |  |  |
| `attempts` | integer | no | 0 |  |
| `last_error` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `next_attempt_at` | timestamp with time zone | no | now() |  |
| `items` | jsonb | yes |  |  |
| `provider` | text | no | 'digitax'::text |  |
| `provider_sale_id` | text | yes |  |  |

Constraints:

- Check `kra_etims_receipts_environment_check`: `CHECK ((environment = ANY (ARRAY['sandbox'::text, 'production'::text])))`
- Check `kra_etims_receipts_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'pending'::text, 'signed'::text, 'failed'::text])))`

Policies:

- `pol_kra_receipts_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_etims_secrets"></a>
### kra_etims_secrets

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `cmc_key` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `api_key` | text | yes |  |  |

Constraints:

- Check `kra_etims_secrets_one_key`: `CHECK ((num_nonnulls(cmc_key, api_key) = 1))`

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_etims_settings"></a>
### kra_etims_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `environment` | text | no | 'sandbox'::text |  |
| `kra_pin` | text | no |  |  |
| `branch_id` | text | no | '00'::text |  |
| `device_serial` | text | yes |  |  |
| `taxpayer_name` | text | yes |  |  |
| `sdc_id` | text | yes |  |  |
| `mrc_no` | text | yes |  |  |
| `item_class_code` | text | no |  |  |
| `no_vat_tax_type` | text | no | 'D'::text |  |
| `status` | text | no | 'disconnected'::text |  |
| `last_error` | text | yes |  |  |
| `connected_at` | timestamp with time zone | yes |  |  |
| `last_invoice_no` | integer | no | 0 |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `provider` | text | no | 'digitax'::text |  |
| `provider_business_id` | text | yes |  |  |

Constraints:

- Check `kra_etims_settings_branch_id_check`: `CHECK ((branch_id ~ '^[0-9]{2}$'::text))`
- Check `kra_etims_settings_device_serial_check`: `CHECK ((length(TRIM(BOTH FROM device_serial)) > 0))`
- Check `kra_etims_settings_environment_check`: `CHECK ((environment = ANY (ARRAY['sandbox'::text, 'production'::text])))`
- Check `kra_etims_settings_item_class_code_check`: `CHECK ((item_class_code ~ '^[0-9]{6,10}$'::text))`
- Check `kra_etims_settings_kra_pin_check`: `CHECK ((kra_pin ~ '^[A-Z][0-9]{9}[A-Z]$'::text))`
- Check `kra_etims_settings_last_invoice_no_check`: `CHECK ((last_invoice_no >= 0))`
- Check `kra_etims_settings_no_vat_tax_type_check`: `CHECK ((no_vat_tax_type = ANY (ARRAY['A'::text, 'C'::text, 'D'::text])))`
- Check `kra_etims_settings_provider_check`: `CHECK ((provider = 'digitax'::text))`
- Check `kra_etims_settings_status_check`: `CHECK ((status = ANY (ARRAY['connected'::text, 'disconnected'::text, 'error'::text])))`

Policies:

- `pol_kra_settings_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_etims_stock"></a>
### kra_etims_stock

One row per product of a DigiTax shop: whether DigiTax holds the same stock as the shop (synced) or has to be told (queued).

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `product_id` | uuid | no |  | PK, FK products(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `status` | text | no | 'queued'::text |  |
| `stock_sent` | numeric(14,1) | yes |  |  |
| `attempts` | integer | no | 0 |  |
| `last_error` | text | yes |  |  |
| `next_attempt_at` | timestamp with time zone | no | now() |  |
| `queued_at` | timestamp with time zone | no | now() |  |
| `synced_at` | timestamp with time zone | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `kra_etims_stock_status_check`: `CHECK ((status = ANY (ARRAY['queued'::text, 'pending'::text, 'synced'::text, 'failed'::text])))`

Policies:

- `pol_kra_stock_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_tax_lines"></a>
### kra_tax_lines

Every sale, invoice and credit note line as KRA would see it (types: B 16%, E 8%, C zero-rated, A exempt, D no VAT). Insert only; refunds and voids are negative rows.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `kind` | text | no |  |  |
| `source_id` | uuid | no |  |  |
| `line_key` | text | no |  |  |
| `doc_number` | text | no |  |  |
| `occurred_at` | timestamp with time zone | no |  |  |
| `tax_month` | date | no |  |  |
| `reported_month` | date | no |  |  |
| `late` | boolean | no | false |  |
| `customer_name` | text | yes |  |  |
| `customer_pin` | text | yes |  |  |
| `product_id` | uuid | yes |  |  |
| `item_name` | text | no |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit_price` | numeric(14,2) | no |  |  |
| `vat_type` | text | no |  |  |
| `taxable` | numeric(14,2) | no |  |  |
| `vat` | numeric(14,2) | no |  |  |
| `total` | numeric(14,2) | no |  |  |
| `orig_doc_number` | text | yes |  |  |
| `orig_date` | date | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `kra_tax_lines_kind_check`: `CHECK ((kind = ANY (ARRAY['sale'::text, 'invoice'::text, 'credit_note'::text, 'void'::text])))`
- Check `kra_tax_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `kra_tax_lines_vat_type_check`: `CHECK ((vat_type = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'D'::text, 'E'::text])))`
- Unique `kra_tax_lines_kind_source_id_line_key_key`: `UNIQUE (kind, source_id, line_key)`

Policies:

- `pol_kra_tax_lines_select` (SELECT, public)

Triggers: `trg_00_kra_line_pack`, `trg_guard_maintenance`, `trg_kra_tax_line_months`, `trg_zz_plan_read_only`

<a id="t-kra_tax_months"></a>
### kra_tax_months

A month marked submitted to KRA: its file and figures are kept and never change.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `tax_month` | date | no |  | PK |
| `status` | text | no | 'open'::text |  |
| `submitted_by` | uuid | yes |  |  |
| `submitted_at` | timestamp with time zone | yes |  |  |
| `file_path` | text | yes |  |  |
| `totals` | jsonb | yes |  |  |
| `reopened_reason` | text | yes |  |  |

Constraints:

- Check `kra_tax_months_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'submitted'::text])))`
- Check `kra_tax_months_tax_month_check`: `CHECK ((EXTRACT(day FROM tax_month) = (1)::numeric))`

Policies:

- `pol_kra_tax_months_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-kra_tax_profile"></a>
### kra_tax_profile

A business's KRA tax status: VAT registered (with PIN) or Turnover Tax at tot_rate percent.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `vat_registered` | boolean | no | false |  |
| `kra_pin` | text | yes |  |  |
| `tot_rate` | numeric(5,2) | no | 1.50 |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `kra_tax_profile_kra_pin_check`: `CHECK (((kra_pin IS NULL) OR (kra_pin ~ '^[AP][0-9]{9}[A-Z]$'::text)))`
- Check `kra_tax_profile_tot_rate_check`: `CHECK (((tot_rate >= (0)::numeric) AND (tot_rate <= (100)::numeric)))`
- Check `kra_tax_profile_vat_needs_pin`: `CHECK (((NOT vat_registered) OR (kra_pin IS NOT NULL)))`

Policies:

- `pol_kra_tax_profile_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-login_devices"></a>
### login_devices

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `auth_user_id` | uuid | no |  | PK |
| `device_key` | text | no |  | PK |
| `first_seen` | timestamp with time zone | no | now() |  |
| `last_seen` | timestamp with time zone | no | now() |  |

<a id="t-loyalty_points_earned"></a>
### loyalty_points_earned

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `points` | integer | no |  |  |
| `source` | text | no |  |  |
| `amount` | numeric(14,2) | no | 0 |  |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `loyalty_points_earned_points_check`: `CHECK ((points > 0))`
- Check `loyalty_points_earned_source_check`: `CHECK ((source = ANY (ARRAY['sale'::text, 'debt_payment'::text, 'referral'::text])))`

Policies:

- `pol_loyalty_points_earned_select` (SELECT, public)

Triggers: `trg_cancel_points_when_off`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-loyalty_redemptions"></a>
### loyalty_redemptions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `points` | integer | no |  |  |
| `value` | numeric(14,2) | no |  |  |
| `recorded_by` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `order_id` | uuid | yes |  | FK online_orders(id) |
| `refunded_at` | timestamp with time zone | yes |  |  |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `kind` | text | no | 'account'::text |  |

Constraints:

- Check `loyalty_redemptions_kind_check`: `CHECK ((kind = ANY (ARRAY['till'::text, 'online'::text, 'account'::text])))`
- Check `loyalty_redemptions_points_check`: `CHECK ((points > 0))`
- Check `loyalty_redemptions_value_check`: `CHECK ((value > (0)::numeric))`

Policies:

- `pol_loyalty_redemptions_report` (SELECT, public)
- `pol_loyalty_redemptions_select` (SELECT, public)

Triggers: `trg_a_redirect_merged_customer`, `trg_block_redemption_when_off`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-loyalty_settings"></a>
### loyalty_settings

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `point_value` | numeric(10,2) | no | 0.01 |  |
| `min_redeem_points` | integer | no | 100 |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `value_bronze` | numeric(10,4) | no | 0.02 |  |
| `value_silver` | numeric(10,4) | no | 0.01 |  |
| `value_gold` | numeric(10,4) | no | 0.005 |  |
| `points_enabled` | boolean | no | true |  |

Constraints:

- Check `loyalty_settings_min_redeem_points_check`: `CHECK ((min_redeem_points > 0))`
- Check `loyalty_settings_point_value_check`: `CHECK ((point_value > (0)::numeric))`
- Check `loyalty_settings_value_bronze_check`: `CHECK ((value_bronze > (0)::numeric))`
- Check `loyalty_settings_value_gold_check`: `CHECK ((value_gold > (0)::numeric))`
- Check `loyalty_settings_value_silver_check`: `CHECK ((value_silver > (0)::numeric))`

Policies:

- `pol_loyalty_settings_insert` (INSERT, public)
- `pol_loyalty_settings_select` (SELECT, public)
- `pol_loyalty_settings_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-maintenance_settings"></a>
### maintenance_settings

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | boolean | no | true | PK |
| `incident` | text | yes |  |  |
| `incident_since` | timestamp with time zone | yes |  |  |
| `last_pushed` | jsonb | yes |  |  |
| `last_pushed_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `maintenance_settings_id_check`: `CHECK (id)`

<a id="t-maintenance_windows"></a>
### maintenance_windows

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `scope` | text | no |  |  |
| `tenant_id` | uuid | yes |  | FK tenants(id) |
| `kind` | text | no |  |  |
| `reason` | text | no |  |  |
| `emergency_reason` | text | yes |  |  |
| `starts_at` | timestamp with time zone | no |  |  |
| `minutes` | integer | no |  |  |
| `expected_end_at` | timestamp with time zone | no |  |  |
| `started_at` | timestamp with time zone | yes |  |  |
| `ended_at` | timestamp with time zone | yes |  |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `created_by` | uuid | yes | uid() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `notified` | jsonb | no | '{}'::jsonb |  |

Constraints:

- Check `maintenance_windows_check`: `CHECK (((scope = 'platform'::text) = (tenant_id IS NULL)))`
- Check `maintenance_windows_kind_check`: `CHECK ((kind = ANY (ARRAY['planned'::text, 'emergency'::text, 'restore'::text])))`
- Check `maintenance_windows_minutes_check`: `CHECK (((minutes >= 5) AND (minutes <= 1440)))`
- Check `maintenance_windows_scope_check`: `CHECK ((scope = ANY (ARRAY['platform'::text, 'company'::text])))`

<a id="t-marketing_ad_daily"></a>
### marketing_ad_daily

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `creative_id` | uuid | no |  | PK, FK marketing_creatives(id) |
| `day` | date | no |  | PK |
| `business_id` | uuid | no |  |  |
| `campaign_id` | uuid | no |  |  |
| `loads` | integer | no | 0 |  |
| `views` | integer | no | 0 |  |
| `clicks` | integer | no | 0 |  |
| `conversions` | integer | no | 0 |  |

Policies:

- `pol_marketing_ad_daily_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`

<a id="t-marketing_ad_seen"></a>
### marketing_ad_seen

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `visit` | text | no |  | PK |
| `creative_id` | uuid | no |  | PK |
| `kind` | text | no |  | PK |
| `day` | date | no |  | PK |
| `at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `marketing_ad_seen_kind_check`: `CHECK ((kind = ANY (ARRAY['load'::text, 'view'::text, 'click'::text])))`

<a id="t-marketing_campaign_events"></a>
### marketing_campaign_events

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no |  | PK |
| `campaign_id` | uuid | no |  | FK marketing_campaigns(id) |
| `business_id` | uuid | no |  |  |
| `event` | text | no |  |  |
| `note` | text | yes |  |  |
| `actor` | uuid | yes |  |  |
| `at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `marketing_campaign_events_event_check`: `CHECK ((event = ANY (ARRAY['created'::text, 'edited'::text, 'published'::text, 'unpublished'::text, 'paused'::text, 'resumed'::text, 'ended'::text, 'archived'::text, 'restored'::text, 'duplicated'::te`
- Check `marketing_campaign_events_note_check`: `CHECK ((length(note) <= 300))`

Policies:

- `pol_marketing_events_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-marketing_campaigns"></a>
### marketing_campaigns

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `description` | text | yes |  |  |
| `campaign_type` | text | no | 'other'::text |  |
| `objective` | text | no | 'sales'::text |  |
| `state` | text | no | 'draft'::text |  |
| `starts_at` | timestamp with time zone | no |  |  |
| `ends_at` | timestamp with time zone | yes |  |  |
| `priority` | integer | no | 50 |  |
| `cta_label` | text | yes |  |  |
| `cta_kind` | text | no | 'none'::text |  |
| `cta_target` | text | yes |  |  |
| `discount_label` | text | yes |  |  |
| `promotion_id` | uuid | yes |  | FK website_promo_codes(id) |
| `target_product_ids` | uuid[] | no | '{}'::uuid[] |  |
| `target_category` | text | yes |  |  |
| `landing_slug` | text | yes |  |  |
| `tone` | text | no | 'brand'::text |  |
| `revision` | integer | no | 1 |  |
| `started_logged_at` | timestamp with time zone | yes |  |  |
| `ended_logged_at` | timestamp with time zone | yes |  |  |
| `published_at` | timestamp with time zone | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `emailed_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `marketing_campaigns_campaign_type_check`: `CHECK ((campaign_type = ANY (ARRAY['seasonal'::text, 'discount'::text, 'flash_sale'::text, 'brand_awareness'::text, 'black_friday'::text, 'christmas'::text, 'new_product'::text, 'clearance'::text, 'ev`
- Check `marketing_campaigns_check`: `CHECK (((ends_at IS NULL) OR (ends_at > starts_at)))`
- Check `marketing_campaigns_cta_kind_check`: `CHECK ((cta_kind = ANY (ARRAY['none'::text, 'link'::text, 'product'::text, 'category'::text, 'landing'::text, 'promo_code'::text, 'whatsapp'::text])))`
- Check `marketing_campaigns_cta_label_check`: `CHECK ((length(cta_label) <= 30))`
- Check `marketing_campaigns_cta_target_check`: `CHECK ((length(cta_target) <= 300))`
- Check `marketing_campaigns_description_check`: `CHECK ((length(description) <= 500))`
- Check `marketing_campaigns_discount_label_check`: `CHECK ((length(discount_label) <= 40))`
- Check `marketing_campaigns_landing_slug_check`: `CHECK ((landing_slug ~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$'::text))`
- Check `marketing_campaigns_name_check`: `CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 80)))`
- Check `marketing_campaigns_objective_check`: `CHECK ((objective = ANY (ARRAY['awareness'::text, 'traffic'::text, 'sales'::text, 'product_launch'::text, 'engagement'::text, 'store_visits'::text])))`
- Check `marketing_campaigns_priority_check`: `CHECK (((priority >= 1) AND (priority <= 100)))`
- Check `marketing_campaigns_state_check`: `CHECK ((state = ANY (ARRAY['draft'::text, 'live'::text, 'paused'::text, 'ended'::text, 'archived'::text])))`
- Check `marketing_campaigns_target_category_check`: `CHECK ((length(target_category) <= 80))`
- Check `marketing_campaigns_target_product_ids_check`: `CHECK ((cardinality(target_product_ids) <= 24))`
- Check `marketing_campaigns_tone_check`: `CHECK ((tone = ANY (ARRAY['brand'::text, 'dark'::text, 'light'::text])))`
- Unique `marketing_campaigns_business_id_landing_slug_key`: `UNIQUE (business_id, landing_slug)`

Policies:

- `pol_marketing_campaigns_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_mkt_lock_landing_slug`, `trg_zz_plan_read_only`

<a id="t-marketing_conversions"></a>
### marketing_conversions

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `order_id` | uuid | no |  | PK, FK online_orders(id) |
| `business_id` | uuid | no |  |  |
| `campaign_id` | uuid | no |  | FK marketing_campaigns(id) |
| `creative_id` | uuid | no |  | FK marketing_creatives(id) |
| `at` | timestamp with time zone | no | now() |  |

Triggers: `trg_guard_maintenance`

<a id="t-marketing_creatives"></a>
### marketing_creatives

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `campaign_id` | uuid | no |  | FK marketing_campaigns(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `placement` | text | no |  |  |
| `format` | text | no |  |  |
| `media_id` | uuid | yes |  | FK website_media(id) |
| `mobile_media_id` | uuid | yes |  | FK website_media(id) |
| `poster_media_id` | uuid | yes |  | FK website_media(id) |
| `captions_media_id` | uuid | yes |  | FK website_media(id) |
| `headline` | text | yes |  |  |
| `body` | text | yes |  |  |
| `cta_label` | text | yes |  |  |
| `alt_text` | text | yes |  |  |
| `focal_x` | numeric(5,2) | yes |  |  |
| `focal_y` | numeric(5,2) | yes |  |  |
| `text_position` | text | no | 'left'::text |  |
| `autoplay_muted` | boolean | no | false |  |
| `hidden` | boolean | no | false |  |
| `position` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `marketing_creatives_alt_text_check`: `CHECK ((length(alt_text) <= 250))`
- Check `marketing_creatives_body_check`: `CHECK ((length(body) <= 200))`
- Check `marketing_creatives_cta_label_check`: `CHECK ((length(cta_label) <= 30))`
- Check `marketing_creatives_focal_x_check`: `CHECK (((focal_x >= (0)::numeric) AND (focal_x <= (100)::numeric)))`
- Check `marketing_creatives_focal_y_check`: `CHECK (((focal_y >= (0)::numeric) AND (focal_y <= (100)::numeric)))`
- Check `marketing_creatives_format_check`: `CHECK ((format = ANY (ARRAY['hero_16x9'::text, 'wide_3x1'::text, 'card_4x5'::text, 'square_1x1'::text, 'story_9x16'::text, 'video_16x9'::text, 'video_9x16'::text, 'text'::text])))`
- Check `marketing_creatives_headline_check`: `CHECK ((length(headline) <= 90))`
- Check `marketing_creatives_placement_check`: `CHECK ((placement = ANY (ARRAY['hero'::text, 'announcement'::text, 'card'::text, 'product'::text, 'video'::text, 'popup'::text, 'category'::text, 'landing'::text])))`
- Check `marketing_creatives_text_position_check`: `CHECK ((text_position = ANY (ARRAY['left'::text, 'center'::text, 'right'::text, 'none'::text])))`

Policies:

- `pol_marketing_creatives_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-marketing_placements"></a>
### marketing_placements

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `placement` | text | no |  | PK |
| `enabled` | boolean | no | true |  |
| `max_items` | integer | no |  |  |
| `rotation` | text | no | 'priority'::text |  |
| `interval_s` | integer | no | 7 |  |
| `popup_delay_s` | integer | no | 8 |  |
| `popup_every_h` | integer | no | 24 |  |
| `updated_by` | uuid | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `marketing_placements_interval_s_check`: `CHECK (((interval_s >= 4) AND (interval_s <= 30)))`
- Check `marketing_placements_max_items_check`: `CHECK (((max_items >= 1) AND (max_items <= 6)))`
- Check `marketing_placements_placement_check`: `CHECK ((placement = ANY (ARRAY['hero'::text, 'announcement'::text, 'card'::text, 'product'::text, 'video'::text, 'popup'::text, 'category'::text, 'landing'::text])))`
- Check `marketing_placements_popup_delay_s_check`: `CHECK (((popup_delay_s >= 3) AND (popup_delay_s <= 120)))`
- Check `marketing_placements_popup_every_h_check`: `CHECK (((popup_every_h >= 6) AND (popup_every_h <= 720)))`
- Check `marketing_placements_rotation_check`: `CHECK ((rotation = ANY (ARRAY['priority'::text, 'rotate'::text])))`

Policies:

- `pol_marketing_placements_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-marketing_preview_links"></a>
### marketing_preview_links

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `secret_hash` | bytea | no |  | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `campaign_id` | uuid | no |  | FK marketing_campaigns(id) |
| `created_by` | uuid | yes |  |  |
| `expires_at` | timestamp with time zone | no |  |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-message_variables"></a>
### message_variables

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `key` | text | no |  |  |
| `label` | text | no |  |  |
| `value` | text | no | ''::text |  |
| `updated_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `message_variables_key_check`: `CHECK ((key ~ '^[a-z][a-z0-9_]{1,29}$'::text))`
- Check `message_variables_label_check`: `CHECK (((char_length(label) >= 1) AND (char_length(label) <= 60)))`
- Check `message_variables_value_check`: `CHECK ((char_length(value) <= 300))`
- Unique `message_variables_business_id_key_key`: `UNIQUE (business_id, key)`

Policies:

- `pol_message_variables_delete` (DELETE, public)
- `pol_message_variables_insert` (INSERT, public)
- `pol_message_variables_select` (SELECT, public)
- `pol_message_variables_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-module_permissions"></a>
### module_permissions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `pattern` | text | no |  | PK |
| `module` | text | no |  | FK plan_modules(key) |

Policies:

- `pol_module_permissions_select` (SELECT, authenticated)

Triggers: `trg_perm_cache_bump`

<a id="t-module_requests"></a>
### module_requests

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `module_key` | text | no |  | FK plan_modules(key) |
| `note` | text | yes |  |  |
| `payment_reference` | text | yes |  |  |
| `status` | text | no | 'pending'::text |  |
| `payment_id` | uuid | yes |  | FK platform_payments(id) |
| `decision_note` | text | yes |  |  |
| `requested_by` | uuid | yes | uid() |  |
| `decided_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `decided_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `module_requests_decision_note_check`: `CHECK ((length(decision_note) <= 500))`
- Check `module_requests_note_check`: `CHECK ((length(note) <= 500))`
- Check `module_requests_payment_reference_check`: `CHECK ((length(payment_reference) <= 100))`
- Check `module_requests_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))`

Policies:

- `module_requests_read` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`

<a id="t-money_assets"></a>
### money_assets

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `method` | text | no |  |  |
| `balance` | numeric(14,2) | no | 0.00 |  |
| `last_payment_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `money_assets_method_check`: `CHECK ((method = ANY (ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text, 'Paystack'::text])))`
- Unique `money_assets_business_id_method_key`: `UNIQUE (business_id, method)`

Policies:

- `pol_money_assets_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-mpesa_callback_tokens"></a>
### mpesa_callback_tokens

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `token` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `mpesa_callback_tokens_token_check`: `CHECK ((token ~ '^[0-9a-f]{48}$'::text))`
- Unique `mpesa_callback_tokens_token_key`: `UNIQUE (token)`

Triggers: `trg_guard_maintenance`

<a id="t-mpesa_payment_secrets"></a>
### mpesa_payment_secrets

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `environment` | text | no | 'sandbox'::text |  |
| `consumer_key` | text | no |  |  |
| `consumer_secret` | text | no |  |  |
| `passkey` | text | no |  |  |
| `shortcode` | text | no |  |  |
| `party_b` | text | yes |  |  |
| `transaction_type` | text | no | 'CustomerBuyGoodsOnline'::text |  |
| `callback_token` | text | no | encode(extensions.gen_random_bytes(24), 'hex'::text) |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `mpesa_payment_secrets_consumer_key_check`: `CHECK (((length(consumer_key) >= 10) AND (length(consumer_key) <= 200)))`
- Check `mpesa_payment_secrets_consumer_secret_check`: `CHECK (((length(consumer_secret) >= 10) AND (length(consumer_secret) <= 200)))`
- Check `mpesa_payment_secrets_environment_check`: `CHECK ((environment = ANY (ARRAY['sandbox'::text, 'production'::text])))`
- Check `mpesa_payment_secrets_party_b_check`: `CHECK (((party_b IS NULL) OR (party_b ~ '^[0-9]{5,10}$'::text)))`
- Check `mpesa_payment_secrets_passkey_check`: `CHECK (((length(passkey) >= 10) AND (length(passkey) <= 200)))`
- Check `mpesa_payment_secrets_shortcode_check`: `CHECK ((shortcode ~ '^[0-9]{5,10}$'::text))`
- Check `mpesa_payment_secrets_transaction_type_check`: `CHECK ((transaction_type = ANY (ARRAY['CustomerBuyGoodsOnline'::text, 'CustomerPayBillOnline'::text])))`
- Unique `mpesa_payment_secrets_callback_token_key`: `UNIQUE (callback_token)`

Triggers: `trg_guard_maintenance`, `trg_mpesa_keep_token`, `trg_mpesa_save_token`, `trg_zz_plan_read_only`

<a id="t-mpesa_settings"></a>
### mpesa_settings

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `till_number` | text | yes |  |  |
| `registered_at` | timestamp with time zone | yes |  |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `mpesa_settings_till_number_check`: `CHECK ((till_number ~ '^[0-9]{5,10}$'::text))`
- Unique `mpesa_settings_till_number_key`: `UNIQUE (till_number)`

Policies:

- `pol_mpesa_settings_select` (SELECT, public)
- `pol_mpesa_settings_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-mpesa_till_allocations"></a>
### mpesa_till_allocations

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `till_payment_id` | uuid | no |  | FK mpesa_till_payments(id) |
| `sale_id` | uuid | no |  | FK transactions(id) |
| `amount` | numeric(14,2) | no |  |  |
| `allocated_by` | text | no |  |  |
| `allocated_by_user` | uuid | yes | uid() |  |
| `allocated_at` | timestamp with time zone | no | now() |  |
| `reversed_at` | timestamp with time zone | yes |  |  |
| `reversed_by` | text | yes |  |  |
| `reverse_reason` | text | yes |  |  |

Constraints:

- Check `mpesa_till_allocations_amount_check`: `CHECK ((amount > (0)::numeric))`

Policies:

- `pol_mpesa_till_alloc_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_paystack_link`, `trg_zz_plan_read_only`

<a id="t-mpesa_till_payment_events"></a>
### mpesa_till_payment_events

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no |  | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `till_payment_id` | uuid | no |  | FK mpesa_till_payments(id) |
| `trans_id` | text | no |  |  |
| `action` | text | no |  |  |
| `previous_status` | text | yes |  |  |
| `new_status` | text | yes |  |  |
| `amount` | numeric(14,2) | yes |  |  |
| `sale_id` | uuid | yes |  |  |
| `staff_name` | text | yes |  |  |
| `staff_user` | uuid | yes | uid() |  |
| `note` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_mpesa_till_events_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_till_events_append_only`, `trg_zz_plan_read_only`

<a id="t-mpesa_till_payments"></a>
### mpesa_till_payments

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `trans_id` | text | no |  |  |
| `trans_type` | text | yes |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `short_code` | text | yes |  |  |
| `bill_ref` | text | yes |  |  |
| `msisdn` | text | yes |  |  |
| `payer_name` | text | yes |  |  |
| `trans_time` | timestamp with time zone | no | now() |  |
| `status` | text | no | 'unclaimed'::text |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `payment_id` | uuid | yes |  | FK payments(id) |
| `handled_by` | text | yes |  |  |
| `handled_at` | timestamp with time zone | yes |  |  |
| `note` | text | yes |  |  |
| `raw` | jsonb | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `sale_id` | uuid | yes |  | FK transactions(id) |
| `allocated` | numeric(14,2) | no | 0 |  |

Constraints:

- Check `mpesa_till_payments_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `mpesa_till_payments_status_check`: `CHECK ((status = ANY (ARRAY['unclaimed'::text, 'under_review'::text, 'partial'::text, 'disputed'::text, 'recorded'::text, 'matched_sale'::text, 'ignored'::text, 'reversed'::text])))`
- Unique `mpesa_till_payments_trans_id_key`: `UNIQUE (trans_id)`

Policies:

- `pol_mpesa_till_payments_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_till_payment_immutable`, `trg_till_payment_log`, `trg_till_payment_no_delete`, `trg_till_payment_sync_alloc`, `trg_till_payment_unlink`, `trg_zz_plan_read_only`

<a id="t-mpesa_transactions"></a>
### mpesa_transactions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `checkout_request_id` | text | no |  |  |
| `merchant_request_id` | text | no |  |  |
| `phone` | text | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `status` | mpesa_status | no | 'Pending'::mpesa_status |  |
| `receipt_number` | text | yes |  |  |
| `mpesa_receipt_timestamp` | timestamp with time zone | yes |  |  |
| `raw_callback` | jsonb | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `online_order_id` | uuid | yes |  | FK online_orders(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `account_reference` | text | yes |  |  |
| `description` | text | yes |  |  |
| `requested_by` | text | yes |  |  |
| `payment_id` | uuid | yes |  | FK payments(id) |
| `unmatched_sale_id` | uuid | yes |  |  |
| `exception_resolved_at` | timestamp with time zone | yes |  |  |
| `exception_resolved_by` | text | yes |  |  |
| `requested_user_id` | uuid | yes |  | FK users(id) |
| `for_till` | boolean | no | false |  |
| `network_hint` | text | yes |  |  |
| `ported` | boolean | no | false |  |
| `provider` | text | no | 'daraja'::text |  |

Constraints:

- Check `mpesa_transactions_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `mpesa_transactions_network_hint_check`: `CHECK (((network_hint IS NULL) OR (network_hint = ANY (ARRAY['safaricom'::text, 'airtel'::text, 'telkom'::text, 'equitel'::text, 'faiba'::text]))))`
- Check `mpesa_transactions_provider_check`: `CHECK ((provider = ANY (ARRAY['daraja'::text, 'paystack'::text])))`
- Unique `mpesa_transactions_checkout_request_id_key`: `UNIQUE (checkout_request_id)`

Policies:

- `pol_mpesa_transactions_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_mpesa_transactions_updated_at`, `trg_paystack_link`, `trg_stk_mark_exception`, `trg_zz_plan_read_only`

<a id="t-notification_preferences"></a>
### notification_preferences

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `user_id` | uuid | yes |  | FK users(id) |
| `category` | text | no |  |  |
| `enabled` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `level` | text | yes |  |  |

Constraints:

- Check `notification_preferences_level_check`: `CHECK ((level = ANY (ARRAY['sound'::text, 'quiet'::text, 'off'::text])))`
- Unique `notification_preferences_business_id_user_id_category_key`: `UNIQUE (business_id, user_id, category)`

Policies:

- `pol_notif_pref_own` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_notification_preferences_updated_at`

<a id="t-notification_type_levels"></a>
### notification_type_levels

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `type` | text | no |  | PK |
| `level` | text | no |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `notification_type_levels_level_check`: `CHECK ((level = ANY (ARRAY['sound'::text, 'quiet'::text])))`

Policies:

- `notification_type_levels_read` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-notifications"></a>
### notifications

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `user_id` | uuid | yes |  | FK users(id) |
| `role` | text | yes |  |  |
| `title` | text | no |  |  |
| `message` | text | no |  |  |
| `type` | text | no | 'Custom Notification'::text |  |
| `priority` | notification_priority | no | 'medium'::notification_priority |  |
| `action_type` | notification_action_type | no | 'none'::notification_action_type |  |
| `action_target` | text | no | 'none'::text |  |
| `payload` | jsonb | no | '{}'::jsonb |  |
| `read_at` | timestamp with time zone | yes |  |  |
| `clicked_at` | timestamp with time zone | yes |  |  |
| `expires_at` | timestamp with time zone | yes |  |  |
| `sent_at` | timestamp with time zone | yes |  |  |
| `delivered_at` | timestamp with time zone | yes |  |  |
| `archived_at` | timestamp with time zone | yes |  |  |
| `status` | notification_delivery_status | no | 'pending'::notification_delivery_status |  |
| `created_by` | text | no | 'system'::text |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `ring` | boolean | no | false |  |
| `accepted_at` | timestamp with time zone | yes |  |  |
| `accepted_by` | uuid | yes |  | FK users(id) |
| `escalated_at` | timestamp with time zone | yes |  |  |

Policies:

- `pol_notifications_delete` (DELETE, public)
- `pol_notifications_insert` (INSERT, public)
- `pol_notifications_select` (SELECT, public)
- `pol_notifications_supplier_select` (SELECT, public)
- `pol_notifications_supplier_update` (UPDATE, public)
- `pol_notifications_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_mark_ringing_alert`, `trg_notifications_updated_at`, `trg_push_new_notification`, `trg_stock_request_seen`

<a id="t-offline_sync_queue"></a>
### offline_sync_queue

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `device_id` | text | yes |  |  |
| `table_name` | text | no |  |  |
| `record_id` | text | no |  |  |
| `operation` | text | no |  |  |
| `payload` | jsonb | no | '{}'::jsonb |  |
| `attempts` | integer | no | 0 |  |
| `max_attempts` | integer | no | 5 |  |
| `last_attempt_at` | timestamp with time zone | yes |  |  |
| `synced_at` | timestamp with time zone | yes |  |  |
| `error` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `offline_sync_queue_attempts_check`: `CHECK ((attempts >= 0))`
- Check `offline_sync_queue_max_attempts_check`: `CHECK ((max_attempts > 0))`
- Check `offline_sync_queue_operation_check`: `CHECK ((operation = ANY (ARRAY['INSERT'::text, 'UPDATE'::text, 'DELETE'::text])))`

Policies:

- `pol_sync_queue_all` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-online_order_items"></a>
### online_order_items

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `order_id` | uuid | no |  | FK online_orders(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `product_name` | text | no |  |  |
| `unit` | text | no |  |  |
| `unit_price` | numeric(14,2) | no |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `line_total` | numeric(14,2) | no |  |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `online_order_items_line_total_check`: `CHECK ((line_total >= (0)::numeric))`
- Check `online_order_items_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `online_order_items_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `online_order_items_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`

Policies:

- `pol_online_order_items_select` (SELECT, public)

Triggers: `trg_00_line_pack`

<a id="t-online_orders"></a>
### online_orders

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `order_seq` | bigint | no | nextval('online_orders_order_seq_seq'::regclass) |  |
| `business_id` | uuid | no |  | FK businesses(id) |
| `account_id` | uuid | yes |  | FK customer_accounts(id) |
| `schedule_id` | uuid | yes |  | FK customer_order_schedules(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `customer_name` | text | no |  |  |
| `customer_phone` | text | no |  |  |
| `status` | text | no | 'pending_payment'::text |  |
| `fulfilment` | text | no |  |  |
| `delivery_address` | text | yes |  |  |
| `delivery_zone` | text | yes |  |  |
| `notes` | text | yes |  |  |
| `subtotal` | numeric(14,2) | no |  |  |
| `delivery_fee` | numeric(14,2) | no | 0 |  |
| `discount` | numeric(14,2) | no | 0 |  |
| `total` | numeric(14,2) | no |  |  |
| `mpesa_receipt` | text | yes |  |  |
| `paid_at` | timestamp with time zone | yes |  |  |
| `needs_attention` | boolean | no | false |  |
| `attention_reason` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `rider_id` | uuid | yes |  | FK employees(id) |
| `rider_assigned_at` | timestamp with time zone | yes |  |  |
| `delivered_at` | timestamp with time zone | yes |  |  |
| `points_used` | integer | no | 0 |  |
| `points_value` | numeric(14,2) | no | 0 |  |
| `points_refunded_at` | timestamp with time zone | yes |  |  |
| `promo_code_id` | uuid | yes |  | FK website_promo_codes(id) |
| `promo_code` | text | yes |  |  |
| `promo_value` | numeric(14,2) | no | 0 |  |
| `payment_method` | text | yes |  |  |
| `payment_reference` | text | yes |  |  |
| `trip_id` | uuid | yes |  | FK delivery_trips(id) |
| `hold_expires_at` | timestamp with time zone | yes | (now() + '00:30:00'::interval) |  |
| `cancel_reason` | text | yes |  |  |
| `order_number` | text | no | fn_new_order_code() |  |
| `tracking_token` | text | no | (replace((gen_random_uuid())::text, '-'::text, ''::text) \|\| replace( |  |

Constraints:

- Check `online_orders_cancel_reason_check`: `CHECK (((cancel_reason IS NULL) OR (cancel_reason = ANY (ARRAY['customer'::text, 'staff'::text, 'hold_expired'::text, 'system'::text]))))`
- Check `online_orders_delivery_fee_check`: `CHECK ((delivery_fee >= (0)::numeric))`
- Check `online_orders_discount_check`: `CHECK ((discount >= (0)::numeric))`
- Check `online_orders_fulfilment_check`: `CHECK ((fulfilment = ANY (ARRAY['delivery'::text, 'pickup'::text])))`
- Check `online_orders_payment_method_check`: `CHECK (((payment_method IS NULL) OR (payment_method = ANY (ARRAY['M-Pesa'::text, 'Card'::text, 'Airtel Money'::text]))))`
- Check `online_orders_points_used_check`: `CHECK ((points_used >= 0))`
- Check `online_orders_points_value_check`: `CHECK ((points_value >= (0)::numeric))`
- Check `online_orders_promo_value_check`: `CHECK ((promo_value >= (0)::numeric))`
- Check `online_orders_status_check`: `CHECK ((status = ANY (ARRAY['pending_payment'::text, 'payment_failed'::text, 'paid'::text, 'preparing'::text, 'out_for_delivery'::text, 'ready_for_pickup'::text, 'completed'::text, 'cancelled'::text])`
- Check `online_orders_subtotal_check`: `CHECK ((subtotal >= (0)::numeric))`
- Check `online_orders_total_check`: `CHECK (((total > (0)::numeric) AND (total = trunc(total))))`
- Unique `online_orders_order_number_key`: `UNIQUE (order_number)`
- Unique `online_orders_order_seq_key`: `UNIQUE (order_seq)`

Policies:

- `pol_online_orders_select` (SELECT, public)

Triggers: `trg_acc_rider_pay_online_ins`, `trg_acc_rider_pay_online_upd`, `trg_announce_order_request`, `trg_capitalize_customer_name`, `trg_email_order_placed`, `trg_email_order_status`, `trg_guard_maintenance`, `trg_online_order_cancel_reason`, `trg_online_order_needs_store`, `trg_online_orders_updated_at`, `trg_order_promotion_sync`, `trg_refund_order_points`, `trg_zz_plan_read_only`

<a id="t-ops_watchdog_config"></a>
### ops_watchdog_config

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | boolean | no | true | PK |
| `db_size_limit_mb` | integer | no | 500 |  |
| `payment_stuck_minutes` | integer | no | 30 |  |
| `edge_failures_threshold` | integer | no | 3 |  |
| `realert_hours` | integer | no | 6 |  |
| `last_run_at` | timestamp with time zone | yes |  |  |
| `abuse_refused_threshold` | integer | no | 10 |  |
| `abuse_limited_threshold` | integer | no | 20 |  |
| `storage_limit_mb` | integer | no | 1024 |  |

Constraints:

- Check `ops_watchdog_config_id_check`: `CHECK (id)`

<a id="t-ops_watchdog_state"></a>
### ops_watchdog_state

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `check_key` | text | no |  | PK |
| `problem` | text | yes |  |  |
| `first_seen_at` | timestamp with time zone | yes |  |  |
| `last_alerted_at` | timestamp with time zone | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

<a id="t-otps"></a>
### otps

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `email` | text | no |  |  |
| `code` | text | no |  |  |
| `type` | text | no |  |  |
| `expires_at` | timestamp with time zone | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `attempts` | integer | no | 0 |  |

Constraints:

- Check `otps_type_check`: `CHECK ((type = ANY (ARRAY['signup'::text, 'password_reset'::text])))`
- Unique `otps_email_type_key`: `UNIQUE (email, type)`

<a id="t-payment_asset_ledger"></a>
### payment_asset_ledger

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `payment_id` | uuid | yes |  | FK payments(id) |
| `method` | text | yes |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `balance_before` | numeric(14,2) | no | 0.00 |  |
| `balance_after` | numeric(14,2) | no | 0.00 |  |
| `recorded_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `asset_id` | uuid | no |  | FK money_assets(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `expense_id` | uuid | yes |  | FK expenses(id) |
| `type` | text | no |  |  |
| `description` | text | yes |  |  |

Constraints:

- Check `payment_asset_ledger_amount_check`: `CHECK ((amount <> (0)::numeric))`
- Check `payment_asset_ledger_type_check`: `CHECK ((type = ANY (ARRAY['Credit'::text, 'Debit'::text])))`

Policies:

- `pol_payment_asset_ledger_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-payments"></a>
### payments

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `reference_code` | text | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `method` | text | no |  |  |
| `sender_name` | text | no |  |  |
| `sender_phone` | text | yes |  |  |
| `status` | text | no | 'Success'::text |  |
| `date` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `customer_name` | text | yes |  |  |
| `payment_type` | text | no | 'walk-in'::text |  |
| `description` | text | yes |  |  |
| `applied_to` | text | no | 'none'::text |  |
| `debt_applied` | numeric(14,2) | no | 0.00 |  |
| `wallet_applied` | numeric(14,2) | no | 0.00 |  |
| `reference_id` | text | yes |  |  |
| `recorded_by` | text | yes |  |  |
| `voided_at` | timestamp with time zone | yes |  |  |
| `voided_by` | text | yes |  |  |
| `void_reason` | text | yes |  |  |
| `original_method` | text | yes |  |  |
| `collected_by` | text | yes |  |  |

Constraints:

- Check `payments_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `payments_applied_to_check`: `CHECK ((applied_to = ANY (ARRAY['none'::text, 'debt'::text, 'wallet'::text, 'mixed'::text])))`
- Check `payments_collected_by_check`: `CHECK ((collected_by = 'paystack'::text))`
- Check `payments_debt_applied_check`: `CHECK ((debt_applied >= (0)::numeric))`
- Check `payments_method_check`: `CHECK ((method = ANY (ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text])))`
- Check `payments_payment_type_check`: `CHECK ((payment_type = ANY (ARRAY['customer'::text, 'walk-in'::text])))`
- Check `payments_status_check`: `CHECK ((status = ANY (ARRAY['Success'::text, 'Pending'::text, 'Failed'::text, 'Voided'::text])))`
- Check `payments_wallet_applied_check`: `CHECK ((wallet_applied >= (0)::numeric))`

Policies:

- `pol_payments_insert` (INSERT, public)
- `pol_payments_select` (SELECT, public)
- `pol_payments_update` (UPDATE, public)

Triggers: `trg_0_guard_direct_write`, `trg_a_redirect_merged_customer`, `trg_acc_payment`, `trg_guard_maintenance`, `trg_payment_collected_by`, `trg_payment_paystack_money`, `trg_sd_guard_payment_void`, `trg_zz_plan_read_only`

<a id="t-paystack_payout_items"></a>
### paystack_payout_items

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `reference` | text | no |  | PK |
| `payout_id` | uuid | no |  | FK paystack_payouts(id) |
| `net` | numeric(14,2) | no |  |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-paystack_payouts"></a>
### paystack_payouts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `settlement_id` | text | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `paid_to` | text | no |  |  |
| `settled_on` | date | no |  |  |
| `payments_count` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `paystack_payouts_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `paystack_payouts_paid_to_check`: `CHECK ((paid_to = ANY (ARRAY['Bank'::text, 'M-Pesa'::text])))`
- Unique `paystack_payouts_business_id_settlement_id_key`: `UNIQUE (business_id, settlement_id)`

Policies:

- `paystack_payouts_read` (SELECT, authenticated)

Triggers: `trg_acc_paystack_payout`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-petty_cash_categories"></a>
### petty_cash_categories

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `sort_order` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `petty_cash_categories_name_check`: `CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 40)))`

Policies:

- `pol_petty_cash_categories_select` (SELECT, public)

Triggers: `trg_audit_row_change`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-plan_modules"></a>
### plan_modules

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `key` | text | no |  | PK |
| `name` | text | no |  |  |
| `tier` | text | no |  |  |
| `addable` | boolean | no | false |  |
| `sort` | integer | no | 0 |  |
| `addon_monthly_price` | numeric(14,2) | yes |  |  |
| `addon_annual_price` | numeric(14,2) | yes |  |  |
| `addon_pct` | numeric(5,2) | yes |  |  |
| `included_from` | text | yes |  | FK plans(code) |

Constraints:

- Check `plan_modules_addon_annual_price_check`: `CHECK ((addon_annual_price >= (0)::numeric))`
- Check `plan_modules_addon_monthly_price_check`: `CHECK ((addon_monthly_price >= (0)::numeric))`
- Check `plan_modules_addon_pct_check`: `CHECK (((addon_pct >= (0)::numeric) AND (addon_pct <= (100)::numeric)))`
- Check `plan_modules_key_check`: `CHECK ((key ~ '^[a-z_]+$'::text))`
- Check `plan_modules_tier_check`: `CHECK ((tier = ANY (ARRAY['growth'::text, 'advanced'::text])))`
- Check `plan_modules_whole_shillings`: `CHECK ((((addon_monthly_price IS NULL) OR (addon_monthly_price = trunc(addon_monthly_price))) AND ((addon_annual_price IS NULL) OR (addon_annual_price = trunc(addon_annual_price)))))`

Policies:

- `pol_plan_modules_select` (SELECT, authenticated)

Triggers: `trg_top_plan_has_every_addon`

<a id="t-plans"></a>
### plans

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `code` | text | no |  | PK |
| `name` | text | no |  |  |
| `kind` | text | no |  |  |
| `description` | text | yes |  |  |
| `monthly_price` | numeric(14,2) | yes |  |  |
| `annual_price` | numeric(14,2) | yes |  |  |
| `one_time_price` | numeric(14,2) | yes |  |  |
| `max_branches` | integer | no |  |  |
| `max_staff` | integer | no |  |  |
| `storage_mb` | integer | no |  |  |
| `ai_daily_cap` | integer | no | 0 |  |
| `ai_addon_daily_cap` | integer | no | 0 |  |
| `modules` | text[] | no | '{}'::text[] |  |
| `addons_allowed` | boolean | no | false |  |
| `own_ai_key` | boolean | no | false |  |
| `show_powered_by` | boolean | no | false |  |
| `is_public` | boolean | no | true |  |
| `active` | boolean | no | true |  |
| `sort` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `setup_fee` | numeric(14,2) | no | 0 |  |
| `branch_name_addon` | boolean | no | false |  |
| `suggested` | boolean | no | false |  |

Constraints:

- Check `plans_ai_addon_daily_cap_check`: `CHECK ((ai_addon_daily_cap >= 0))`
- Check `plans_ai_daily_cap_check`: `CHECK ((ai_daily_cap >= 0))`
- Check `plans_annual_price_check`: `CHECK ((annual_price >= (0)::numeric))`
- Check `plans_code_check`: `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- Check `plans_kind_check`: `CHECK ((kind = ANY (ARRAY['trial'::text, 'subscription'::text, 'perpetual'::text])))`
- Check `plans_max_branches_check`: `CHECK ((max_branches >= 1))`
- Check `plans_max_staff_check`: `CHECK ((max_staff >= 0))`
- Check `plans_monthly_price_check`: `CHECK ((monthly_price >= (0)::numeric))`
- Check `plans_one_time_price_check`: `CHECK ((one_time_price >= (0)::numeric))`
- Check `plans_setup_fee_check`: `CHECK ((setup_fee >= (0)::numeric))`
- Check `plans_storage_mb_check`: `CHECK ((storage_mb >= 0))`
- Check `plans_whole_shillings`: `CHECK ((((monthly_price IS NULL) OR (monthly_price = trunc(monthly_price))) AND ((annual_price IS NULL) OR (annual_price = trunc(annual_price))) AND ((one_time_price IS NULL) OR (one_time_price = trun`

Policies:

- `pol_plans_select` (SELECT, authenticated)

Triggers: `trg_perm_cache_bump`

<a id="t-platform_accounts"></a>
### platform_accounts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `code` | text | no |  | PK |
| `name` | text | no |  |  |
| `type` | text | no |  |  |
| `sort` | integer | no |  |  |

Constraints:

- Check `platform_accounts_type_check`: `CHECK ((type = ANY (ARRAY['asset'::text, 'income'::text, 'expense'::text, 'holding'::text])))`

Policies:

- `pol_platform_accounts_select` (SELECT, authenticated)

<a id="t-platform_admin_invites"></a>
### platform_admin_invites

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `email` | text | no |  | PK |
| `invited_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `status` | text | no | 'pending'::text |  |
| `expires_at` | timestamp with time zone | no | (now() + '7 days'::interval) |  |
| `responded_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `platform_admin_invites_email_check`: `CHECK (((email = lower(email)) AND (POSITION(('@'::text) IN (email)) > 1)))`
- Check `platform_admin_invites_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'declined'::text])))`

<a id="t-platform_admins"></a>
### platform_admins

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `auth_user_id` | uuid | no |  | PK, FK auth.users(id) |
| `name` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `added_by` | uuid | yes |  |  |
| `is_owner` | boolean | no | false |  |
| `can_manage_admins` | boolean | no | false |  |

Policies:

- `pol_platform_admins_select` (SELECT, authenticated)

Triggers: `trg_platform_admins_lock`, `trg_platform_admins_owner`

<a id="t-platform_ai_settings"></a>
### platform_ai_settings

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | boolean | no | true | PK |
| `provider` | text | no | 'huggingface'::text |  |
| `model` | text | no | 'Qwen/Qwen2.5-72B-Instruct'::text |  |
| `temperature` | numeric(4,2) | no | 0.7 |  |
| `max_tokens` | integer | no | 2048 |  |
| `top_p` | numeric(4,2) | no | 0.95 |  |
| `top_k` | integer | no | 40 |  |
| `enabled` | boolean | no | true |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `api_key` | text | no | ''::text |  |
| `base_url` | text | no | ''::text |  |

Constraints:

- Check `platform_ai_settings_id_check`: `CHECK (id)`
- Check `platform_ai_settings_max_tokens_check`: `CHECK (((max_tokens >= 64) AND (max_tokens <= 32768)))`
- Check `platform_ai_settings_temperature_check`: `CHECK (((temperature >= (0)::numeric) AND (temperature <= (2)::numeric)))`
- Check `platform_ai_settings_top_k_check`: `CHECK ((top_k >= 0))`
- Check `platform_ai_settings_top_p_check`: `CHECK (((top_p > (0)::numeric) AND (top_p <= (1)::numeric)))`

Policies:

- `pol_platform_ai_settings_select` (SELECT, authenticated)

<a id="t-platform_audit"></a>
### platform_audit

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no | nextval('platform_audit_id_seq'::regclass) | PK |
| `tenant_id` | uuid | yes |  |  |
| `action` | text | no |  |  |
| `details` | jsonb | no | '{}'::jsonb |  |
| `by_auth_user_id` | uuid | yes | uid() |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_platform_audit_select` (SELECT, authenticated)

<a id="t-platform_charges"></a>
### platform_charges

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | yes |  | FK tenants(id) |
| `kind` | text | no |  |  |
| `plan_code` | text | yes |  | FK plans(code) |
| `billing_cycle` | text | yes |  |  |
| `units` | integer | yes |  |  |
| `module_key` | text | yes |  |  |
| `business_id` | uuid | yes |  |  |
| `module_request_id` | uuid | yes |  |  |
| `price` | numeric(14,2) | no |  |  |
| `note` | text | yes |  |  |
| `status` | text | no | 'open'::text |  |
| `created_by` | uuid | yes | uid() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `approved_at` | timestamp with time zone | yes |  |  |
| `approved_by` | uuid | yes |  |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `signup_request_id` | uuid | yes |  | FK signup_requests(id) |
| `addons` | text[] | yes |  |  |
| `days` | integer | yes |  |  |
| `lines` | jsonb | yes |  |  |
| `renewal_period_start` | date | yes |  |  |
| `covers_from` | date | yes |  |  |
| `covers_to` | date | yes |  |  |

Constraints:

- Check `platform_charges_billing_cycle_check`: `CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text])))`
- Check `platform_charges_days_check`: `CHECK (((days IS NULL) OR ((days >= 0) AND (days <= 1100))))`
- Check `platform_charges_kind_check`: `CHECK ((kind = ANY (ARRAY['subscription'::text, 'addon'::text, 'maintenance'::text, 'signup'::text, 'upgrade'::text])))`
- Check `platform_charges_note_check`: `CHECK (((note IS NULL) OR (length(note) <= 500)))`
- Check `platform_charges_price_check`: `CHECK ((price > (0)::numeric))`
- Check `platform_charges_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'paid'::text, 'approved'::text, 'cancelled'::text])))`
- Check `platform_charges_target_check`: `CHECK (((tenant_id IS NOT NULL) OR ((kind = 'signup'::text) AND (signup_request_id IS NOT NULL))))`
- Check `platform_charges_units_check`: `CHECK (((units IS NULL) OR ((units >= 1) AND (units <= 36))))`

Policies:

- `pol_platform_charges_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_platform_charges_whole_shillings`

<a id="t-platform_checkouts"></a>
### platform_checkouts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `charge_id` | uuid | no |  | FK platform_charges(id) |
| `channel` | text | no |  |  |
| `price_part` | numeric(14,2) | no |  |  |
| `fee` | numeric(14,2) | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `reference` | text | no |  |  |
| `phone` | text | yes |  |  |
| `status` | text | no | 'pending'::text |  |
| `paystack_url` | text | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `paid_at` | timestamp with time zone | yes |  |  |
| `failed_at` | timestamp with time zone | yes |  |  |
| `failure_reason` | text | yes |  |  |
| `auto` | boolean | no | false |  |
| `save_card` | boolean | no | false |  |

Constraints:

- Check `platform_checkouts_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `platform_checkouts_channel_check`: `CHECK ((channel = ANY (ARRAY['mpesa'::text, 'card'::text])))`
- Check `platform_checkouts_check`: `CHECK ((amount = (price_part + fee)))`
- Check `platform_checkouts_fee_check`: `CHECK ((fee >= (0)::numeric))`
- Check `platform_checkouts_price_part_check`: `CHECK ((price_part > (0)::numeric))`
- Check `platform_checkouts_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text])))`
- Unique `platform_checkouts_reference_key`: `UNIQUE (reference)`

Policies:

- `pol_platform_checkouts_owner` (SELECT, authenticated)
- `pol_platform_checkouts_select` (SELECT, authenticated)

Triggers: `platform_checkout_failed_at`, `trg_platform_checkout_way`, `trg_platform_checkouts_whole_shillings`

<a id="t-platform_fee_rates"></a>
### platform_fee_rates

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `channel` | text | no |  | PK |
| `percent` | numeric(6,3) | no |  |  |
| `flat` | numeric(14,2) | no | 0 |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Constraints:

- Check `platform_fee_rates_channel_check`: `CHECK ((channel = ANY (ARRAY['mpesa'::text, 'card'::text])))`
- Check `platform_fee_rates_flat_check`: `CHECK ((flat >= (0)::numeric))`
- Check `platform_fee_rates_percent_check`: `CHECK (((percent >= (0)::numeric) AND (percent < (30)::numeric)))`

Policies:

- `pol_platform_fee_rates_select` (SELECT, authenticated)

<a id="t-platform_journal"></a>
### platform_journal

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `payment_id` | uuid | yes |  | FK platform_payments(id) |
| `posted_on` | date | no | fn_platform_today() |  |
| `entry` | text | no |  |  |
| `memo` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `platform_journal_entry_check`: `CHECK ((entry = ANY (ARRAY['payment'::text, 'void'::text, 'link'::text])))`

Policies:

- `pol_platform_journal_select` (SELECT, authenticated)

Triggers: `trg_platform_journal_keep_head`

<a id="t-platform_journal_lines"></a>
### platform_journal_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `journal_id` | uuid | no |  | FK platform_journal(id) |
| `account` | text | no |  | FK platform_accounts(code) |
| `debit` | numeric(14,2) | no | 0 |  |
| `credit` | numeric(14,2) | no | 0 |  |

Constraints:

- Check `platform_journal_lines_check`: `CHECK (((debit = (0)::numeric) OR (credit = (0)::numeric)))`
- Check `platform_journal_lines_credit_check`: `CHECK ((credit >= (0)::numeric))`
- Check `platform_journal_lines_debit_check`: `CHECK ((debit >= (0)::numeric))`

Policies:

- `pol_platform_journal_lines_select` (SELECT, authenticated)

Triggers: `trg_platform_journal_balanced`, `trg_platform_journal_keep`

<a id="t-platform_payment_problems"></a>
### platform_payment_problems

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `auth_user_id` | uuid | no |  |  |
| `email` | text | yes |  |  |
| `reference` | text | yes |  |  |
| `checkout_id` | uuid | yes |  | FK platform_checkouts(id) |
| `tenant_id` | uuid | yes |  | FK tenants(id) |
| `message` | text | no |  |  |
| `mpesa_text` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `platform_payment_problems_message_check`: `CHECK (((length(btrim(message)) >= 5) AND (length(btrim(message)) <= 2000)))`
- Check `platform_payment_problems_mpesa_text_check`: `CHECK (((mpesa_text IS NULL) OR (length(mpesa_text) <= 1000)))`
- Check `platform_payment_problems_reference_check`: `CHECK (((reference IS NULL) OR (length(reference) <= 60)))`

Policies:

- `pol_platform_payment_problems_select` (SELECT, authenticated)

<a id="t-platform_payments"></a>
### platform_payments

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | yes |  | FK tenants(id) |
| `request_id` | uuid | yes |  | FK signup_requests(id) |
| `paid_on` | date | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `method` | text | no |  |  |
| `reference` | text | yes |  |  |
| `received_by` | text | yes |  |  |
| `plan_code` | text | yes |  | FK plans(code) |
| `billing_cycle` | text | yes |  |  |
| `full_price` | numeric(14,2) | yes |  |  |
| `days` | integer | yes |  |  |
| `period_from` | date | yes |  |  |
| `period_to` | date | yes |  |  |
| `note` | text | yes |  |  |
| `recorded_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `voided_at` | timestamp with time zone | yes |  |  |
| `voided_by` | uuid | yes |  |  |
| `void_reason` | text | yes |  |  |
| `charge_id` | uuid | yes |  | FK platform_charges(id) |
| `kind` | text | no | 'subscription'::text |  |
| `provider` | text | no | 'manual'::text |  |
| `fee_charged` | numeric(14,2) | no | 0 |  |
| `provider_fee` | numeric(14,2) | no | 0 |  |
| `module_key` | text | yes |  |  |
| `approved_at` | timestamp with time zone | yes |  |  |
| `approved_by` | uuid | yes |  |  |
| `last_reminded_at` | timestamp with time zone | yes |  |  |
| `lines` | jsonb | yes |  |  |
| `addons` | text[] | yes |  |  |
| `starts_on` | date | yes |  |  |

Constraints:

- Check `platform_payments_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `platform_payments_billing_cycle_check`: `CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text, 'one_time'::text])))`
- Check `platform_payments_check1`: `CHECK (((method = 'Cash'::text) OR (reference IS NOT NULL)))`
- Check `platform_payments_check2`: `CHECK (((method <> 'Cash'::text) OR (received_by IS NOT NULL)))`
- Check `platform_payments_check3`: `CHECK (((voided_at IS NULL) OR (length(btrim(COALESCE(void_reason, ''::text))) >= 3)))`
- Check `platform_payments_days_check`: `CHECK (((days IS NULL) OR (days >= 0)))`
- Check `platform_payments_fee_charged_check`: `CHECK ((fee_charged >= (0)::numeric))`
- Check `platform_payments_kind_check`: `CHECK ((kind = ANY (ARRAY['subscription'::text, 'addon'::text, 'maintenance'::text])))`
- Check `platform_payments_method_check`: `CHECK ((method = ANY (ARRAY['M-Pesa'::text, 'Airtel Money'::text, 'Cash'::text, 'Bank'::text, 'Card'::text])))`
- Check `platform_payments_note_check`: `CHECK (((note IS NULL) OR (length(note) <= 500)))`
- Check `platform_payments_provider_check`: `CHECK ((provider = ANY (ARRAY['manual'::text, 'paystack'::text])))`
- Check `platform_payments_provider_fee_check`: `CHECK ((provider_fee >= (0)::numeric))`
- Check `platform_payments_received_by_check`: `CHECK (((received_by IS NULL) OR ((length(received_by) >= 2) AND (length(received_by) <= 80))))`
- Check `platform_payments_reference_check`: `CHECK (((reference IS NULL) OR ((length(reference) >= 3) AND (length(reference) <= 80))))`
- Check `platform_payments_target_check`: `CHECK (((tenant_id IS NOT NULL) OR (request_id IS NOT NULL) OR (provider = 'paystack'::text)))`

Policies:

- `pol_platform_payments_select` (SELECT, authenticated)

Triggers: `trg_email_platform_payment`, `trg_email_platform_payment_admin`, `trg_platform_charge_after_void`, `trg_platform_payment_defaults`, `trg_platform_payment_ledger`, `trg_platform_payment_snapshot`, `trg_platform_payments_keep`

<a id="t-platform_pending_actions"></a>
### platform_pending_actions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `action` | text | no |  |  |
| `reason` | text | no |  |  |
| `confirm_name` | text | yes |  |  |
| `run_at` | timestamp with time zone | no |  |  |
| `created_by` | uuid | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `cancelled_by` | uuid | yes |  |  |
| `done_at` | timestamp with time zone | yes |  |  |
| `error` | text | yes |  |  |

Constraints:

- Check `platform_pending_actions_action_check`: `CHECK ((action = ANY (ARRAY['suspend'::text, 'delete'::text])))`
- Check `platform_pending_actions_reason_check`: `CHECK ((length(btrim(reason)) >= 3))`

Policies:

- `pol_platform_pending_select` (SELECT, authenticated)

<a id="t-platform_running_costs"></a>
### platform_running_costs

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `item` | text | no |  |  |
| `kind` | text | no | 'fixed'::text |  |
| `per` | text | no | 'month'::text |  |
| `amount` | numeric(14,2) | no | 0 |  |
| `note` | text | yes |  |  |
| `active` | boolean | no | true |  |
| `sort` | integer | no | 0 |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `platform_running_costs_amount_check`: `CHECK ((amount >= (0)::numeric))`
- Check `platform_running_costs_item_check`: `CHECK (((length(btrim(item)) >= 1) AND (length(btrim(item)) <= 120)))`
- Check `platform_running_costs_kind_check`: `CHECK ((kind = ANY (ARRAY['fixed'::text, 'per_company'::text, 'share'::text])))`
- Check `platform_running_costs_note_check`: `CHECK (((note IS NULL) OR (length(note) <= 500)))`
- Check `platform_running_costs_per_check`: `CHECK ((per = ANY (ARRAY['month'::text, 'year'::text])))`

Policies:

- `pol_platform_running_costs_select` (SELECT, authenticated)

<a id="t-platform_saved_cards"></a>
### platform_saved_cards

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `authorization_code` | text | no |  |  |
| `email` | text | no |  |  |
| `brand` | text | yes |  |  |
| `last4` | text | yes |  |  |
| `exp_month` | integer | yes |  |  |
| `exp_year` | integer | yes |  |  |
| `signature` | text | yes |  |  |
| `saved_by` | uuid | yes |  |  |
| `saved_at` | timestamp with time zone | no | now() |  |
| `removed_at` | timestamp with time zone | yes |  |  |
| `relinkable` | boolean | no | false |  |

<a id="t-platform_search_status"></a>
### platform_search_status

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `engine` | text | no |  | PK |
| `status` | text | no | 'not_submitted'::text |  |
| `detail` | text | yes |  |  |
| `urls` | integer | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Constraints:

- Check `platform_search_status_detail_check`: `CHECK ((length(detail) <= 500))`
- Check `platform_search_status_engine_check`: `CHECK ((engine = ANY (ARRAY['google'::text, 'bing'::text, 'indexnow'::text])))`
- Check `platform_search_status_status_check`: `CHECK ((status = ANY (ARRAY['not_submitted'::text, 'submitted'::text, 'discovered'::text, 'crawled'::text, 'indexed'::text, 'excluded'::text, 'error'::text])))`
- Check `platform_search_status_urls_check`: `CHECK ((urls >= 0))`

Policies:

- `pol_platform_search_status_select` (SELECT, authenticated)

<a id="t-platform_settings"></a>
### platform_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | boolean | no | true | PK |
| `trial_enabled` | boolean | no | true |  |
| `trial_days` | integer | no | 14 |  |
| `trial_plan` | text | no | 'trial'::text |  |
| `grace_days` | integer | no | 7 |  |
| `read_only_days` | integer | no | 30 |  |
| `platform_domain` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |
| `vat_percent` | numeric(5,2) | no | 0 |  |
| `payment_instructions` | text | yes |  |  |
| `terms_url` | text | yes |  |  |
| `contact_text` | text | yes |  |  |
| `platform_name` | text | yes |  |  |
| `custom_domain_target` | text | yes |  |  |
| `app_url` | text | yes |  |  |
| `email_sender_name` | text | yes |  |  |
| `email_reply_to` | text | yes |  |  |
| `email_footer_note` | text | yes |  |  |
| `support_email` | text | yes |  |  |
| `download_android_url` | text | yes |  |  |
| `download_windows_url` | text | yes |  |  |
| `download_linux_url` | text | yes |  |  |
| `email_inbound_domain` | text | yes |  |  |
| `legacy_platform_domains` | text[] | no | '{}'::text[] |  |
| `google_site_verification` | text | yes |  |  |
| `bing_site_verification` | text | yes |  |  |
| `directory_enabled` | boolean | no | false |  |
| `indexnow_key` | text | no | encode(extensions.gen_random_bytes(16), 'hex'::text) |  |
| `email_inbound_extra_domains` | text[] | no | '{}'::text[] |  |
| `pay_mpesa` | boolean | no | true |  |
| `pay_card` | boolean | no | true |  |
| `pay_wallet` | boolean | no | true |  |
| `email_broadcast_daily_cap` | integer | yes | 80 |  |
| `support_whatsapp` | text | yes |  |  |
| `support_phone` | text | yes |  |  |
| `business_location` | text | yes |  |  |

Constraints:

- Check `platform_settings_app_url_check`: `CHECK (((app_url IS NULL) OR (app_url ~ '^https://[^\s/?#]+(/[^\s?#]*)?$'::text)))`
- Check `platform_settings_bing_site_verification_check`: `CHECK (((bing_site_verification IS NULL) OR (bing_site_verification ~ '^[A-Fa-f0-9]{32}$'::text)))`
- Check `platform_settings_contact_check`: `CHECK ((((support_whatsapp IS NULL) OR (support_whatsapp ~ '^\+?[0-9 ]{7,20}$'::text)) AND ((support_phone IS NULL) OR (support_phone ~ '^\+?[0-9 ]{7,20}$'::text)) AND ((business_location IS NULL) OR `
- Check `platform_settings_contact_text_check`: `CHECK (((contact_text IS NULL) OR (length(contact_text) <= 300)))`
- Check `platform_settings_custom_domain_target_check`: `CHECK (((custom_domain_target IS NULL) OR (custom_domain_target ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'::text)))`
- Check `platform_settings_email_broadcast_daily_cap_check`: `CHECK ((email_broadcast_daily_cap > 0))`
- Check `platform_settings_google_site_verification_check`: `CHECK (((google_site_verification IS NULL) OR (google_site_verification ~ '^[A-Za-z0-9_-]{10,100}$'::text)))`
- Check `platform_settings_grace_days_check`: `CHECK (((grace_days >= 0) AND (grace_days <= 60)))`
- Check `platform_settings_id_check`: `CHECK (id)`
- Check `platform_settings_payment_instructions_check`: `CHECK (((payment_instructions IS NULL) OR (length(payment_instructions) <= 1000)))`
- Check `platform_settings_platform_domain_check`: `CHECK (((platform_domain IS NULL) OR (platform_domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'::text)))`
- Check `platform_settings_platform_name_check`: `CHECK (((platform_name IS NULL) OR ((length(TRIM(BOTH FROM platform_name)) >= 1) AND (length(TRIM(BOTH FROM platform_name)) <= 60))))`
- Check `platform_settings_read_only_days_check`: `CHECK (((read_only_days >= 0) AND (read_only_days <= 365)))`
- Check `platform_settings_terms_url_check`: `CHECK (((terms_url IS NULL) OR (terms_url ~ '^https://'::text)))`
- Check `platform_settings_trial_days_check`: `CHECK (((trial_days >= 1) AND (trial_days <= 90)))`
- Check `platform_settings_vat_percent_check`: `CHECK (((vat_percent >= (0)::numeric) AND (vat_percent <= (50)::numeric)))`

Policies:

- `pol_platform_settings_select` (SELECT, authenticated)

Triggers: `trg_perm_cache_bump`

<a id="t-platform_signin_addresses"></a>
### platform_signin_addresses

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `company_key` | uuid | no |  |  |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `company_name` | text | no |  |  |
| `host` | text | no |  |  |
| `action` | text | no |  |  |
| `reason` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `done_at` | timestamp with time zone | yes |  |  |
| `done_by` | uuid | yes |  |  |

Constraints:

- Check `platform_signin_addresses_action_check`: `CHECK ((action = ANY (ARRAY['add'::text, 'remove'::text])))`

Policies:

- `pol_signin_addresses_admin` (SELECT, authenticated)

<a id="t-platform_signin_hosts"></a>
### platform_signin_hosts

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `company_key` | uuid | no |  | PK |
| `hosts` | text[] | no | '{}'::text[] |  |
| `updated_at` | timestamp with time zone | no | now() |  |

<a id="t-printer_settings"></a>
### printer_settings

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `default_printer_id` | text | yes |  |  |
| `paper_width` | text | no | '80mm'::text |  |
| `characters_per_line` | integer | no | 48 |  |
| `is_auto_cut_enabled` | boolean | no | true |  |
| `print_density` | integer | no | 3 |  |
| `copies` | integer | no | 1 |  |
| `print_logo` | boolean | no | true |  |
| `print_qr_code` | boolean | no | true |  |
| `print_barcode` | boolean | no | true |  |
| `connection_timeout` | integer | no | 5000 |  |
| `auto_reconnect` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `printer_settings_characters_per_line_check`: `CHECK ((characters_per_line > 0))`
- Check `printer_settings_connection_timeout_check`: `CHECK ((connection_timeout > 0))`
- Check `printer_settings_copies_check`: `CHECK ((copies > 0))`
- Check `printer_settings_print_density_check`: `CHECK (((print_density >= 1) AND (print_density <= 5)))`
- Unique `printer_settings_business_id_key`: `UNIQUE (business_id)`

Policies:

- `pol_printer_settings_select` (SELECT, public)
- `pol_printer_settings_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_printer_settings_updated_at`, `trg_zz_plan_read_only`

<a id="t-problem_reports"></a>
### problem_reports

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `reference` | text | no | ('PR-'::text \|\| upper(substr(replace((gen_random_uuid())::text, '-': |  |
| `business_id` | uuid | no |  | FK businesses(id) |
| `reported_by` | uuid | yes |  | FK auth.users(id) |
| `reporter` | text | yes |  |  |
| `severity` | text | no |  |  |
| `summary` | text | no |  |  |
| `details` | text | yes |  |  |
| `screen` | text | yes |  |  |
| `platform` | text | yes |  |  |
| `app_version` | text | yes |  |  |
| `app_commit` | text | yes |  |  |
| `status` | text | no | 'open'::text |  |
| `alert_sent` | boolean | no | false |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `resolved_at` | timestamp with time zone | yes |  |  |
| `notify_status` | text | no | 'pending'::text |  |
| `notify_attempts` | integer | no | 0 |  |
| `notify_error` | text | yes |  |  |
| `notified_at` | timestamp with time zone | yes |  |  |
| `last_attempt_at` | timestamp with time zone | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `status_note` | text | yes |  |  |
| `status_by` | text | yes |  |  |

Constraints:

- Check `problem_reports_details_check`: `CHECK ((char_length(details) <= 4000))`
- Check `problem_reports_notify_status_check`: `CHECK ((notify_status = ANY (ARRAY['pending'::text, 'sent'::text, 'failed'::text])))`
- Check `problem_reports_severity_check`: `CHECK ((severity = ANY (ARRAY['blocking'::text, 'broken'::text, 'minor'::text])))`
- Check `problem_reports_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text])))`
- Check `problem_reports_summary_check`: `CHECK (((char_length(summary) >= 1) AND (char_length(summary) <= 200)))`
- Unique `problem_reports_reference_key`: `UNIQUE (reference)`

Policies:

- `pol_problem_reports_select` (SELECT, authenticated)

Triggers: `trg_problem_reports_updated_at`

<a id="t-product_categories"></a>
### product_categories

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `product_categories_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) > 0) AND (length(name) <= 60)))`

Policies:

- `pol_product_categories_delete` (DELETE, public)
- `pol_product_categories_insert` (INSERT, public)
- `pol_product_categories_select` (SELECT, public)
- `pol_product_categories_update` (UPDATE, public)

Triggers: `trg_audit_row_change`, `trg_guard_maintenance`, `trg_product_category_in_use`, `trg_zz_plan_read_only`

<a id="t-product_packs"></a>
### product_packs

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `name` | text | no |  |  |
| `size` | numeric(14,1) | no |  |  |
| `price` | numeric(14,2) | no |  |  |
| `barcode` | text | yes |  |  |
| `sort` | integer | no | 0 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `deleted_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `product_packs_barcode_check`: `CHECK (((barcode IS NULL) OR ((length(btrim(barcode)) >= 1) AND (length(btrim(barcode)) <= 60))))`
- Check `product_packs_name_check`: `CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 30)))`
- Check `product_packs_price_check`: `CHECK ((price > (0)::numeric))`
- Check `product_packs_size_check`: `CHECK (((size >= (2)::numeric) AND (size = trunc(size))))`

Policies:

- `pol_product_packs_insert` (INSERT, authenticated)
- `pol_product_packs_select` (SELECT, authenticated)
- `pol_product_packs_update` (UPDATE, authenticated)

Triggers: `trg_guard_maintenance`, `trg_product_pack_tidy`, `trg_zz_plan_read_only`

<a id="t-production_batches"></a>
### production_batches

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `recipe_id` | uuid | yes |  | FK recipes(id) |
| `recipe_name` | text | no |  |  |
| `quantity_produced` | numeric(14,1) | no |  |  |
| `unit` | text | no |  |  |
| `status` | text | no | 'Pending'::text |  |
| `staff_name` | text | no |  |  |
| `date` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `bom_id` | uuid | yes |  | FK bill_of_materials(id) |
| `reference_number` | text | yes |  |  |
| `ingredient_cost` | numeric(14,2) | no | 0 |  |
| `planned_quantity` | numeric(14,1) | yes |  |  |

Constraints:

- Check `production_batches_quantity_produced_check`: `CHECK ((quantity_produced > (0)::numeric))`
- Check `production_batches_status_check`: `CHECK ((status = ANY (ARRAY['Pending'::text, 'In Progress'::text, 'Completed'::text, 'Cancelled'::text])))`

Policies:

- `pol_production_batches_delete` (DELETE, public)
- `pol_production_batches_insert` (INSERT, public)
- `pol_production_batches_select` (SELECT, public)
- `pol_production_batches_update` (UPDATE, public)

Triggers: `trg_0_batch_not_made_to_order`, `trg_guard_maintenance`, `trg_production_batches_updated_at`, `trg_zz_plan_read_only`

<a id="t-products"></a>
### products

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `category` | text | no |  |  |
| `price` | numeric(14,2) | no | 0.00 |  |
| `cost` | numeric(14,2) | no | 0.00 |  |
| `image` | text | yes |  |  |
| `stock` | numeric(14,1) | no | 0.000 |  |
| `min_stock` | numeric(14,1) | no | 0.000 |  |
| `unit` | text | no | 'Litres'::text |  |
| `sku` | text | yes |  |  |
| `description` | text | yes |  |  |
| `perishable` | boolean | no | true |  |
| `expiry_days` | integer | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `show_on_website` | boolean | no | true |  |
| `website_was_price` | numeric(14,2) | yes |  |  |
| `reorder_level` | numeric(14,1) | yes |  |  |
| `reorder_qty` | numeric(14,1) | yes |  |  |
| `preferred_supplier_id` | uuid | yes |  | FK suppliers(id) |
| `supplier_price` | numeric(14,2) | yes |  |  |
| `lead_time_days` | integer | yes |  |  |
| `vat_type` | text | no | 'B'::text |  |
| `sold_to_customers` | boolean | no | true |  |
| `made_to_order` | boolean | no | false |  |
| `price_includes_vat` | boolean | no | false |  |
| `ingredient_of` | uuid | yes |  | FK products(id) |
| `website_group` | text | yes |  |  |
| `website_option` | text | yes |  |  |

Constraints:

- Check `products_cost_check`: `CHECK ((cost >= (0)::numeric))`
- Check `products_expiry_days_check`: `CHECK (((expiry_days IS NULL) OR (expiry_days > 0)))`
- Check `products_ingredient_of_not_sold`: `CHECK (((ingredient_of IS NULL) OR (NOT sold_to_customers)))`
- Check `products_lead_time_days_check`: `CHECK (((lead_time_days IS NULL) OR ((lead_time_days >= 0) AND (lead_time_days <= 365))))`
- Check `products_made_to_order_is_sold`: `CHECK ((sold_to_customers OR (NOT made_to_order)))`
- Check `products_min_stock_check`: `CHECK ((min_stock >= (0)::numeric))`
- Check `products_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Check `products_price_check`: `CHECK ((price >= (0)::numeric))`
- Check `products_reorder_level_check`: `CHECK (((reorder_level IS NULL) OR (reorder_level >= (0)::numeric)))`
- Check `products_reorder_qty_check`: `CHECK (((reorder_qty IS NULL) OR (reorder_qty > (0)::numeric)))`
- Check `products_stock_check`: `CHECK ((stock >= (0)::numeric))`
- Check `products_supplier_price_check`: `CHECK (((supplier_price IS NULL) OR (supplier_price >= (0)::numeric)))`
- Check `products_vat_type_check`: `CHECK ((vat_type = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'E'::text])))`
- Check `products_website_group_check`: `CHECK ((length(website_group) <= 60))`
- Check `products_website_option_check`: `CHECK ((length(website_option) <= 60))`
- Check `products_website_was_price_check`: `CHECK (((website_was_price IS NULL) OR (website_was_price > (0)::numeric)))`
- Unique `products_business_id_sku_key`: `UNIQUE (business_id, sku)`

Policies:

- `pol_products_delete` (DELETE, public)
- `pol_products_insert` (INSERT, public)
- `pol_products_select` (SELECT, public)
- `pol_products_update` (UPDATE, public)

Triggers: `trg_0_guard_direct_write`, `trg_0_product_switches`, `trg_audit_row_change`, `trg_check_low_stock`, `trg_guard_maintenance`, `trg_kitchen_follows_product`, `trg_kra_queue_stock_change`, `trg_kra_queue_stock_new`, `trg_product_cost_revalue`, `trg_product_opening_stock`, `trg_products_back_in_stock`, `trg_products_guard_delete`, `trg_products_updated_at`, `trg_register_product_category`, `trg_tidy_website_group`, `trg_trap_product_hard_deletes`, `trg_zz_plan_read_only`

<a id="t-promotion_branches"></a>
### promotion_branches

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `promotion_id` | uuid | no |  | PK, FK website_promo_codes(id) |
| `business_id` | uuid | no |  | PK, FK businesses(id) |

Policies:

- `pol_promotion_branches_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-promotion_categories"></a>
### promotion_categories

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `promotion_id` | uuid | no |  | PK, FK website_promo_codes(id) |
| `category` | text | no |  | PK |

Constraints:

- Check `promotion_categories_category_check`: `CHECK ((length(TRIM(BOTH FROM category)) > 0))`

Policies:

- `pol_promotion_categories_select` (SELECT, public)

<a id="t-promotion_customers"></a>
### promotion_customers

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `promotion_id` | uuid | no |  | PK, FK website_promo_codes(id) |
| `customer_id` | uuid | no |  | PK, FK customers(id) |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_promotion_customers_select` (SELECT, public)

<a id="t-promotion_products"></a>
### promotion_products

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `promotion_id` | uuid | no |  | PK, FK website_promo_codes(id) |
| `product_id` | uuid | no |  | PK, FK products(id) |

Policies:

- `pol_promotion_products_select` (SELECT, public)

<a id="t-promotion_redemptions"></a>
### promotion_redemptions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `promotion_id` | uuid | no |  | FK website_promo_codes(id) |
| `code` | text | no |  |  |
| `business_id` | uuid | no |  | FK businesses(id) |
| `channel` | text | no |  |  |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `order_id` | uuid | yes |  | FK online_orders(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `account_id` | uuid | yes |  |  |
| `staff_id` | uuid | yes |  |  |
| `staff_name` | text | yes |  |  |
| `status` | text | no |  |  |
| `discount` | numeric(14,2) | no |  |  |
| `subtotal` | numeric(14,2) | no | 0 |  |
| `sale_total` | numeric(14,2) | yes |  |  |
| `refunded_amount` | numeric(14,2) | no | 0 |  |
| `lines` | jsonb | no | '[]'::jsonb |  |
| `reference_id` | text | yes |  |  |
| `reserved_at` | timestamp with time zone | no | now() |  |
| `expires_at` | timestamp with time zone | yes |  |  |
| `redeemed_at` | timestamp with time zone | yes |  |  |
| `ended_at` | timestamp with time zone | yes |  |  |
| `end_reason` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `promotion_redemptions_channel_check`: `CHECK ((channel = ANY (ARRAY['pos'::text, 'online'::text])))`
- Check `promotion_redemptions_discount_check`: `CHECK ((discount >= (0)::numeric))`
- Check `promotion_redemptions_status_check`: `CHECK ((status = ANY (ARRAY['reserved'::text, 'redeemed'::text, 'released'::text, 'expired'::text, 'cancelled'::text, 'refunded'::text, 'partially_refunded'::text])))`

Policies:

- `pol_promotion_redemptions_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_promo_redemption_guard`, `trg_zz_plan_read_only`

<a id="t-provider_cost_estimates"></a>
### provider_cost_estimates

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `provider` | text | no |  |  |
| `item` | text | no |  |  |
| `basis` | text | no |  |  |
| `amount` | numeric(14,2) | no | 0 |  |
| `max_amount` | numeric(14,2) | yes |  |  |
| `needs` | text | yes |  | FK plan_modules(key) |
| `note` | text | yes |  |  |
| `checked_on` | date | yes |  |  |
| `sort` | integer | no | 0 |  |
| `active` | boolean | no | true |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `provider_cost_estimates_amount_check`: `CHECK ((amount >= (0)::numeric))`
- Check `provider_cost_estimates_basis_check`: `CHECK ((basis = ANY (ARRAY['percent_mpesa'::text, 'percent_card'::text, 'per_sms'::text, 'per_month'::text, 'per_year'::text, 'free'::text])))`
- Check `provider_cost_estimates_item_check`: `CHECK ((length(TRIM(BOTH FROM item)) > 0))`
- Check `provider_cost_estimates_max_amount_check`: `CHECK (((max_amount IS NULL) OR (max_amount >= (0)::numeric)))`
- Check `provider_cost_estimates_note_check`: `CHECK (((note IS NULL) OR (length(note) <= 500)))`
- Check `provider_cost_estimates_provider_check`: `CHECK ((length(TRIM(BOTH FROM provider)) > 0))`

Policies:

- `pol_provider_cost_estimates_select` (SELECT, authenticated)

<a id="t-purchase_approval_limits"></a>
### purchase_approval_limits

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `role` | text | no |  | PK |
| `max_amount` | numeric(14,2) | no |  |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `purchase_approval_limits_max_amount_check`: `CHECK ((max_amount >= (0)::numeric))`

Policies:

- `pol_purchase_approval_limits_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-purchase_items"></a>
### purchase_items

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `purchase_id` | uuid | no |  | FK purchases(id) |
| `name` | text | no |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit` | text | no |  |  |
| `price` | numeric(14,2) | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `qty_received` | numeric(14,1) | no | 0 |  |
| `qty_damaged` | numeric(14,1) | no | 0 |  |
| `for_business_id` | uuid | yes |  | FK businesses(id) |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `purchase_items_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `purchase_items_price_check`: `CHECK ((price >= (0)::numeric))`
- Check `purchase_items_qty_damaged_check`: `CHECK ((qty_damaged >= (0)::numeric))`
- Check `purchase_items_qty_received_check`: `CHECK ((qty_received >= (0)::numeric))`
- Check `purchase_items_quantity_check`: `CHECK ((quantity > (0)::numeric))`

Policies:

- `pol_purchase_items_select` (SELECT, public)
- `pol_purchase_items_write` (ALL, public)

Triggers: `trg_00_line_pack`, `trg_purchase_item_guard`

<a id="t-purchase_quote_lines"></a>
### purchase_quote_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `quote_id` | uuid | no |  | FK purchase_quotes(id) |
| `purchase_item_id` | uuid | no |  | FK purchase_items(id) |
| `unit_price` | numeric(14,2) | no | 0 |  |
| `available` | boolean | no | true |  |

Constraints:

- Check `purchase_quote_lines_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`
- Unique `purchase_quote_lines_quote_id_purchase_item_id_key`: `UNIQUE (quote_id, purchase_item_id)`

Policies:

- `pol_purchase_quote_lines_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-purchase_quotes"></a>
### purchase_quotes

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `purchase_id` | uuid | no |  | FK purchases(id) |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `supplier_name` | text | no |  |  |
| `status` | text | no | 'asked'::text |  |
| `sent_via` | text | yes |  |  |
| `delivery_days` | integer | yes |  |  |
| `note` | text | yes |  |  |
| `total` | numeric(14,2) | no | 0 |  |
| `asked_by` | text | yes |  |  |
| `asked_at` | timestamp with time zone | no | now() |  |
| `priced_at` | timestamp with time zone | yes |  |  |
| `priced_by_supplier` | boolean | no | false |  |

Constraints:

- Check `purchase_quotes_delivery_days_check`: `CHECK (((delivery_days IS NULL) OR ((delivery_days >= 0) AND (delivery_days <= 365))))`
- Check `purchase_quotes_status_check`: `CHECK ((status = ANY (ARRAY['asked'::text, 'priced'::text, 'won'::text, 'lost'::text])))`
- Unique `purchase_quotes_purchase_id_supplier_id_key`: `UNIQUE (purchase_id, supplier_id)`

Policies:

- `pol_purchase_quotes_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_supplier_portal_quote`, `trg_zz_plan_read_only`

<a id="t-purchase_receipt_lines"></a>
### purchase_receipt_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `receipt_id` | uuid | no |  | FK purchase_receipts(id) |
| `purchase_item_id` | uuid | yes |  | FK purchase_items(id) |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `unit` | text | yes |  |  |
| `unit_price` | numeric(14,2) | no | 0 |  |
| `qty_received` | numeric(14,1) | no | 0 |  |
| `qty_damaged` | numeric(14,1) | no | 0 |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `purchase_receipt_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `purchase_receipt_lines_qty_damaged_check`: `CHECK ((qty_damaged >= (0)::numeric))`
- Check `purchase_receipt_lines_qty_received_check`: `CHECK ((qty_received >= (0)::numeric))`

Policies:

- `pol_purchase_receipt_lines_select` (SELECT, public)

Triggers: `trg_00_line_pack`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-purchase_receipts"></a>
### purchase_receipts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `purchase_id` | uuid | no |  | FK purchases(id) |
| `number` | text | no |  |  |
| `received_at` | timestamp with time zone | no | now() |  |
| `received_by` | text | yes |  |  |
| `note` | text | yes |  |  |
| `total_value` | numeric(14,2) | no | 0 |  |
| `damaged_value` | numeric(14,2) | no | 0 |  |
| `bill_id` | uuid | yes |  | FK supplier_bills(id) |

Constraints:

- Unique `purchase_receipts_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_purchase_receipts_select` (SELECT, public)

Triggers: `trg_acc_purchase_receipt`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-purchases"></a>
### purchases

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `supplier_name` | text | no |  |  |
| `total_amount` | numeric(14,2) | no | 0.00 |  |
| `status` | text | no | 'Pending'::text |  |
| `date` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `reference_number` | text | yes |  |  |
| `notes` | text | yes |  |  |
| `created_by` | text | yes |  |  |
| `received_at` | timestamp with time zone | yes |  |  |
| `received_by` | text | yes |  |  |
| `requested_by_user_id` | uuid | yes |  | FK users(id) |
| `approved_amount` | numeric(14,2) | yes |  |  |
| `approved_by` | text | yes |  |  |
| `approved_at` | timestamp with time zone | yes |  |  |
| `rejected_by` | text | yes |  |  |
| `rejected_at` | timestamp with time zone | yes |  |  |
| `reject_reason` | text | yes |  |  |
| `ordered_at` | timestamp with time zone | yes |  |  |
| `closed_note` | text | yes |  |  |
| `supplier_confirmed_at` | timestamp with time zone | yes |  |  |
| `supplier_expected_date` | date | yes |  |  |
| `supplier_note` | text | yes |  |  |

Constraints:

- Check `purchases_status_check`: `CHECK ((status = ANY (ARRAY['Pending'::text, 'RFQ'::text, 'Awaiting approval'::text, 'Ordered'::text, 'Part received'::text, 'Received'::text, 'Cancelled'::text])))`
- Check `purchases_total_amount_check`: `CHECK ((total_amount >= (0)::numeric))`

Policies:

- `pol_purchases_delete` (DELETE, public)
- `pol_purchases_insert` (INSERT, public)
- `pol_purchases_select` (SELECT, public)
- `pol_purchases_update` (UPDATE, public)

Triggers: `trg_acc_purchase`, `trg_audit_row_change`, `trg_email_purchase`, `trg_guard_maintenance`, `trg_purchase_guard`, `trg_purchase_notify`, `trg_purchases_updated_at`, `trg_supplier_portal_order`, `trg_supplier_portal_order_new`, `trg_zz_plan_read_only`

<a id="t-quote_lines"></a>
### quote_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `quote_id` | uuid | no |  | FK quotes(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `position` | integer | no | 0 |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `unit` | text | yes |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit_price` | numeric(14,2) | no |  |  |
| `discount_pct` | numeric(5,2) | no | 0 |  |
| `vat_rate` | numeric(5,2) | no | 0 |  |
| `line_net` | numeric(14,2) | no |  |  |
| `line_vat` | numeric(14,2) | no |  |  |
| `line_total` | numeric(14,2) | no |  |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `quote_lines_discount_pct_check`: `CHECK (((discount_pct >= (0)::numeric) AND (discount_pct <= (100)::numeric)))`
- Check `quote_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `quote_lines_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `quote_lines_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`
- Check `quote_lines_vat_rate_check`: `CHECK ((vat_rate = ANY (ARRAY[(0)::numeric, (8)::numeric, (16)::numeric])))`

Policies:

- `pol_quote_lines_select` (SELECT, public)

Triggers: `trg_00_line_pack`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-quotes"></a>
### quotes

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | text | no |  |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `customer_name` | text | no |  |  |
| `customer_phone` | text | yes |  |  |
| `issue_date` | date | no |  |  |
| `valid_until` | date | no |  |  |
| `status` | text | no | 'draft'::text |  |
| `notes` | text | yes |  |  |
| `terms` | text | yes |  |  |
| `delivery_fee` | numeric(14,2) | no | 0 |  |
| `subtotal` | numeric(14,2) | no | 0 |  |
| `vat_total` | numeric(14,2) | no | 0 |  |
| `total` | numeric(14,2) | no | 0 |  |
| `order_id` | uuid | yes |  | FK sales_orders(id) |
| `sent_at` | timestamp with time zone | yes |  |  |
| `decided_at` | timestamp with time zone | yes |  |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `transaction_id` | uuid | yes |  |  |

Constraints:

- Check `quotes_delivery_fee_check`: `CHECK ((delivery_fee >= (0)::numeric))`
- Check `quotes_status_check`: `CHECK ((status = ANY (ARRAY['draft'::text, 'sent'::text, 'accepted'::text, 'declined'::text])))`
- Unique `quotes_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_quotes_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_sd_link_customer`, `trg_zz_plan_read_only`

<a id="t-rate_limits"></a>
### rate_limits

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `key` | text | no |  | PK |
| `window_start` | timestamp with time zone | no | now() |  |
| `count` | integer | no | 0 |  |

<a id="t-receipt_settings"></a>
### receipt_settings

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `logo_url` | text | yes |  |  |
| `business_name` | text | yes |  |  |
| `address` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `email` | text | yes |  |  |
| `website` | text | yes |  |  |
| `pin_number` | text | yes |  |  |
| `registration_number` | text | yes |  |  |
| `social_media` | text | yes |  |  |
| `header_message` | text | yes |  |  |
| `footer_message` | text | yes |  |  |
| `terms_and_conditions` | text | yes |  |  |
| `return_policy` | text | yes |  |  |
| `thank_you_message` | text | yes |  |  |
| `receipt_prefix` | text | no | 'KKM'::text |  |
| `receipt_number_format` | text | no | 'PREFIX-YYYY-INCREMENT'::text |  |
| `paper_width` | text | no | '80mm'::text |  |
| `currency_format` | text | no | 'KSh'::text |  |
| `date_format` | text | no | 'DD/MM/YYYY'::text |  |
| `time_format` | text | no | '24h'::text |  |
| `is_tax_enabled` | boolean | no | true |  |
| `tax_percentage` | numeric(5,2) | no | 16.00 |  |
| `qr_code_option` | text | no | 'verification_url'::text |  |
| `custom_qr_url` | text | yes |  |  |
| `template_type` | text | no | 'isms_app'::text |  |
| `show_ai_recommendation` | boolean | no | false |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `receipt_settings_tax_percentage_check`: `CHECK (((tax_percentage >= (0)::numeric) AND (tax_percentage <= (100)::numeric)))`
- Unique `receipt_settings_business_id_key`: `UNIQUE (business_id)`

Policies:

- `pol_receipt_settings_select` (SELECT, public)
- `pol_receipt_settings_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_receipt_settings_updated_at`, `trg_zz_plan_read_only`

<a id="t-receipt_verifications"></a>
### receipt_verifications

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `transaction_id` | uuid | no |  | FK transactions(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `receipt_number` | text | no |  |  |
| `verification_token` | text | no | encode(gen_random_bytes(16), 'hex'::text) |  |
| `verified_at` | timestamp with time zone | yes |  |  |
| `verification_ip` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `receipt_verifications_verification_token_key`: `UNIQUE (verification_token)`

Policies:

- `pol_receipt_verif_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-recipe_ingredients"></a>
### recipe_ingredients

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `recipe_id` | uuid | no |  | FK recipes(id) |
| `name` | text | no |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `recipe_ingredients_quantity_check`: `CHECK ((quantity > (0)::numeric))`

Policies:

- `pol_recipe_ingredients_select` (SELECT, public)
- `pol_recipe_ingredients_write` (ALL, public)

<a id="t-recipes"></a>
### recipes

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `code` | text | no |  |  |
| `description` | text | yes |  |  |
| `yield_quantity` | numeric(14,1) | no | 1.000 |  |
| `yield_unit` | text | no | 'Unit'::text |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `recipes_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`
- Check `recipes_yield_quantity_check`: `CHECK ((yield_quantity > (0)::numeric))`

Policies:

- `pol_recipes_delete` (DELETE, public)
- `pol_recipes_insert` (INSERT, public)
- `pol_recipes_select` (SELECT, public)
- `pol_recipes_update` (UPDATE, public)

Triggers: `trg_audit_row_change`, `trg_guard_maintenance`, `trg_recipes_updated_at`, `trg_zz_plan_read_only`

<a id="t-referral_campaigns"></a>
### referral_campaigns

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `description` | text | yes |  |  |
| `active` | boolean | no | true |  |
| `starts_at` | timestamp with time zone | yes |  |  |
| `ends_at` | timestamp with time zone | yes |  |  |
| `referrer_kind` | text | no |  |  |
| `referrer_value` | numeric(14,2) | no | 0 |  |
| `referrer_product_id` | uuid | yes |  | FK products(id) |
| `referrer_qty` | numeric(14,1) | yes |  |  |
| `welcome_kind` | text | no |  |  |
| `welcome_value` | numeric(14,2) | no | 0 |  |
| `welcome_product_id` | uuid | yes |  | FK products(id) |
| `welcome_qty` | numeric(14,1) | yes |  |  |
| `welcome_promotion_id` | uuid | no |  | FK website_promo_codes(id) |
| `max_per_referrer` | integer | yes |  |  |
| `max_total` | integer | yes |  |  |
| `max_rewards_per_customer` | integer | yes |  |  |
| `reward_expiry_days` | integer | yes |  |  |
| `hold_days` | integer | no | 3 |  |
| `exclude_existing` | boolean | no | true |  |
| `new_customer_days` | integer | no | 30 |  |
| `require_phone` | boolean | no | true |  |
| `review_flagged` | boolean | no | true |  |
| `created_by` | text | yes |  |  |
| `updated_by` | text | yes |  |  |
| `archived_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `referral_campaigns_check`: `CHECK (((ends_at IS NULL) OR (starts_at IS NULL) OR (ends_at > starts_at)))`
- Check `referral_campaigns_check1`: `CHECK (((archived_at IS NULL) OR (NOT active)))`
- Check `referral_campaigns_check2`: `CHECK (((referrer_kind <> 'free_product'::text) OR ((referrer_product_id IS NOT NULL) AND (referrer_qty > (0)::numeric))))`
- Check `referral_campaigns_check3`: `CHECK (((welcome_kind <> 'free_product'::text) OR ((welcome_product_id IS NOT NULL) AND (welcome_qty > (0)::numeric))))`
- Check `referral_campaigns_check4`: `CHECK (((referrer_kind <> ALL (ARRAY['amount'::text, 'percent'::text, 'wallet'::text, 'points'::text])) OR (referrer_value > (0)::numeric)))`
- Check `referral_campaigns_check5`: `CHECK (((welcome_kind <> ALL (ARRAY['amount'::text, 'percent'::text, 'wallet'::text, 'points'::text])) OR (welcome_value > (0)::numeric)))`
- Check `referral_campaigns_check6`: `CHECK (((referrer_kind <> 'percent'::text) OR (referrer_value <= (90)::numeric)))`
- Check `referral_campaigns_check7`: `CHECK (((welcome_kind <> 'percent'::text) OR (welcome_value <= (90)::numeric)))`
- Check `referral_campaigns_description_check`: `CHECK (((description IS NULL) OR (length(description) <= 500)))`
- Check `referral_campaigns_hold_days_check`: `CHECK (((hold_days >= 0) AND (hold_days <= 60)))`
- Check `referral_campaigns_max_per_referrer_check`: `CHECK (((max_per_referrer IS NULL) OR (max_per_referrer > 0)))`
- Check `referral_campaigns_max_rewards_per_customer_check`: `CHECK (((max_rewards_per_customer IS NULL) OR (max_rewards_per_customer > 0)))`
- Check `referral_campaigns_max_total_check`: `CHECK (((max_total IS NULL) OR (max_total > 0)))`
- Check `referral_campaigns_name_check`: `CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 80)))`
- Check `referral_campaigns_new_customer_days_check`: `CHECK (((new_customer_days >= 1) AND (new_customer_days <= 365)))`
- Check `referral_campaigns_referrer_kind_check`: `CHECK ((referrer_kind = ANY (ARRAY['amount'::text, 'percent'::text, 'wallet'::text, 'free_product'::text, 'points'::text])))`
- Check `referral_campaigns_referrer_value_check`: `CHECK ((referrer_value >= (0)::numeric))`
- Check `referral_campaigns_reward_expiry_days_check`: `CHECK (((reward_expiry_days IS NULL) OR (reward_expiry_days > 0)))`
- Check `referral_campaigns_welcome_kind_check`: `CHECK ((welcome_kind = ANY (ARRAY['amount'::text, 'percent'::text, 'wallet'::text, 'free_product'::text, 'points'::text])))`
- Check `referral_campaigns_welcome_value_check`: `CHECK ((welcome_value >= (0)::numeric))`

Policies:

- `pol_referral_campaigns_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-referral_codes"></a>
### referral_codes

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `code` | text | no |  |  |
| `status` | text | no | 'active'::text |  |
| `status_reason` | text | yes |  |  |
| `status_by` | text | yes |  |  |
| `status_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `referral_codes_code_check`: `CHECK ((code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'::text))`
- Check `referral_codes_status_check`: `CHECK ((status = ANY (ARRAY['active'::text, 'suspended'::text, 'revoked'::text])))`
- Unique `referral_codes_business_id_code_key`: `UNIQUE (business_id, code)`

Policies:

- `pol_referral_codes_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_referral_code_not_taken`, `trg_zz_plan_read_only`

<a id="t-referral_rewards"></a>
### referral_rewards

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `referral_id` | uuid | no |  | FK referrals(id) |
| `campaign_id` | uuid | no |  | FK referral_campaigns(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `side` | text | no |  |  |
| `kind` | text | no |  |  |
| `value` | numeric(14,2) | no | 0 |  |
| `points` | integer | no | 0 |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `qty` | numeric(14,1) | yes |  |  |
| `promotion_id` | uuid | yes |  | FK website_promo_codes(id) |
| `status` | text | no |  |  |
| `cost` | numeric(14,2) | no | 0 |  |
| `reversed_amount` | numeric(14,2) | no | 0 |  |
| `used_transaction_id` | uuid | yes |  | FK transactions(id) |
| `expires_at` | timestamp with time zone | yes |  |  |
| `issued_at` | timestamp with time zone | no | now() |  |
| `used_at` | timestamp with time zone | yes |  |  |
| `ended_at` | timestamp with time zone | yes |  |  |
| `end_reason` | text | yes |  |  |
| `issued_by` | text | yes |  |  |

Constraints:

- Check `referral_rewards_kind_check`: `CHECK ((kind = ANY (ARRAY['amount'::text, 'percent'::text, 'wallet'::text, 'free_product'::text, 'points'::text, 'discount_at_sale'::text])))`
- Check `referral_rewards_side_check`: `CHECK ((side = ANY (ARRAY['referrer'::text, 'referred'::text])))`
- Check `referral_rewards_status_check`: `CHECK ((status = ANY (ARRAY['issued'::text, 'used'::text, 'expired'::text, 'revoked'::text, 'reversed'::text])))`
- Unique `referral_rewards_referral_id_side_key`: `UNIQUE (referral_id, side)`

Policies:

- `pol_referral_rewards_select` (SELECT, public)

Triggers: `trg_acc_referral_reward`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-referrals"></a>
### referrals

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `campaign_id` | uuid | no |  | FK referral_campaigns(id) |
| `code_id` | uuid | no |  | FK referral_codes(id) |
| `code` | text | no |  |  |
| `referrer_customer_id` | uuid | no |  | FK customers(id) |
| `referred_customer_id` | uuid | no |  | FK customers(id) |
| `status` | text | no |  |  |
| `redemption_id` | uuid | yes |  | FK promotion_redemptions(id) |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `purchase_amount` | numeric(14,2) | yes |  |  |
| `welcome_discount` | numeric(14,2) | no | 0 |  |
| `flags` | text[] | no | '{}'::text[] |  |
| `staff_id` | uuid | yes |  |  |
| `staff_name` | text | yes |  |  |
| `reward_due_at` | timestamp with time zone | yes |  |  |
| `qualified_at` | timestamp with time zone | yes |  |  |
| `rewarded_at` | timestamp with time zone | yes |  |  |
| `ended_at` | timestamp with time zone | yes |  |  |
| `end_reason` | text | yes |  |  |
| `decided_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `referrals_check`: `CHECK ((referrer_customer_id <> referred_customer_id))`
- Check `referrals_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'qualified'::text, 'rewarded'::text, 'rejected'::text, 'cancelled'::text, 'expired'::text])))`

Policies:

- `pol_referrals_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-regular_order_days"></a>
### regular_order_days

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `regular_order_id` | uuid | no |  | FK regular_orders(id) |
| `day` | date | no |  |  |
| `status` | text | no |  |  |
| `quantity` | numeric(14,1) | no | 0 |  |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `message` | text | yes |  |  |
| `by_name` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `regular_order_days_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `regular_order_days_quantity_check`: `CHECK ((quantity >= (0)::numeric))`
- Check `regular_order_days_sale`: `CHECK (((status = 'delivered'::text) = (transaction_id IS NOT NULL)))`
- Check `regular_order_days_status_check`: `CHECK ((status = ANY (ARRAY['changed'::text, 'skipped'::text, 'delivered'::text])))`
- Unique `regular_order_days_regular_order_id_day_key`: `UNIQUE (regular_order_id, day)`

Triggers: `trg_guard_maintenance`, `trg_regular_order_days_updated_at`, `trg_zz_plan_read_only`

<a id="t-regular_order_history"></a>
### regular_order_history

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `regular_order_id` | uuid | no |  | FK regular_orders(id) |
| `action` | text | no |  |  |
| `by_name` | text | no | 'Staff'::text |  |
| `by_user` | uuid | yes |  |  |
| `at` | timestamp with time zone | no | now() |  |
| `old_status` | text | yes |  |  |
| `new_status` | text | yes |  |  |
| `pause_from` | date | yes |  |  |
| `pause_to` | date | yes |  |  |
| `auto_resume` | boolean | yes |  |  |
| `reason` | text | yes |  |  |
| `changes` | jsonb | no | '{}'::jsonb |  |

Triggers: `trg_guard_maintenance`, `trg_regular_order_history_keep`, `trg_zz_plan_read_only`

<a id="t-regular_order_pauses"></a>
### regular_order_pauses

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `regular_order_id` | uuid | no |  | FK regular_orders(id) |
| `kind` | text | no |  |  |
| `starts_on` | date | no |  |  |
| `ends_on` | date | yes |  |  |
| `group_id` | uuid | yes |  |  |
| `reason` | text | yes |  |  |
| `created_by` | text | no | 'Staff'::text |  |
| `created_by_user` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `resumed_at` | timestamp with time zone | yes |  |  |
| `resumed_by` | text | yes |  |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `cancelled_by` | text | yes |  |  |

Constraints:

- Check `regular_order_pauses_dates`: `CHECK (((ends_on IS NULL) OR (ends_on >= starts_on)))`
- Check `regular_order_pauses_kind_check`: `CHECK ((kind = ANY (ARRAY['indefinite'::text, 'range'::text, 'days'::text, 'dates'::text])))`

Triggers: `trg_guard_maintenance`, `trg_regular_order_pause_keep`, `trg_zz_plan_read_only`

<a id="t-regular_order_settings"></a>
### regular_order_settings

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `ring_at` | time without time zone | no | '16:00:00'::time without time zone |  |
| `updated_by` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-regular_orders"></a>
### regular_orders

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `day_qty` | numeric(14,1)[] | no |  |  |
| `status` | text | no | 'active'::text |  |
| `fulfilment` | text | no | 'delivery'::text |  |
| `delivery_address` | text | yes |  |  |
| `note` | text | yes |  |  |
| `starts_on` | date | no | fn_nairobi_today() |  |
| `ends_on` | date | yes |  |  |
| `pending_day_qty` | numeric(14,1)[] | yes |  |  |
| `pending_fulfilment` | text | yes |  |  |
| `pending_address` | text | yes |  |  |
| `pending_note` | text | yes |  |  |
| `pending_since` | timestamp with time zone | yes |  |  |
| `requested_by_customer` | boolean | no | false |  |
| `decision_note` | text | yes |  |  |
| `decided_by` | text | yes |  |  |
| `decided_at` | timestamp with time zone | yes |  |  |
| `created_by` | text | no | 'System'::text |  |
| `updated_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `every_weeks` | smallint | no | 1 |  |

Constraints:

- Check `regular_orders_dates`: `CHECK (((ends_on IS NULL) OR (ends_on >= starts_on)))`
- Check `regular_orders_every_weeks`: `CHECK (((every_weeks >= 1) AND (every_weeks <= 4)))`
- Check `regular_orders_fulfilment_check`: `CHECK ((fulfilment = ANY (ARRAY['delivery'::text, 'pickup'::text])))`
- Check `regular_orders_pending_fulfilment_check`: `CHECK (((pending_fulfilment IS NULL) OR (pending_fulfilment = ANY (ARRAY['delivery'::text, 'pickup'::text]))))`
- Check `regular_orders_pending_week`: `CHECK (((pending_day_qty IS NULL) OR ((array_length(pending_day_qty, 1) = 7) AND ((0)::numeric <= ALL (pending_day_qty)))))`
- Check `regular_orders_status_check`: `CHECK ((status = ANY (ARRAY['requested'::text, 'active'::text, 'paused'::text, 'declined'::text, 'ended'::text])))`
- Check `regular_orders_week`: `CHECK (((array_length(day_qty, 1) = 7) AND ((0)::numeric <= ALL (day_qty))))`

Triggers: `trg_guard_maintenance`, `trg_regular_order_track`, `trg_regular_orders_updated_at`, `trg_zz_plan_read_only`

<a id="t-report_tracked_items"></a>
### report_tracked_items

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `item_type` | text | no |  |  |
| `item_key` | text | no |  |  |
| `label` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `report_tracked_items_item_type_check`: `CHECK ((item_type = ANY (ARRAY['customer'::text, 'product'::text, 'customer_type'::text, 'payment_terms'::text, 'delivery_frequency'::text])))`
- Unique `report_tracked_items_business_id_item_type_item_key_key`: `UNIQUE (business_id, item_type, item_key)`

Policies:

- `pol_report_tracked_items_delete` (DELETE, public)
- `pol_report_tracked_items_insert` (INSERT, public)
- `pol_report_tracked_items_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-rider_pay_links"></a>
### rider_pay_links

Which deliveries a rider payment (an expenses row, rider_payment = true) paid for.

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `expense_id` | uuid | no |  | FK expenses(id) |
| `kind` | text | no |  |  |
| `item_id` | uuid | no |  |  |
| `rider_key` | text | no |  |  |
| `rider_name` | text | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `rider_pay_links_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `rider_pay_links_kind_check`: `CHECK ((kind = ANY (ARRAY['sale'::text, 'online'::text, 'trip'::text])))`

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-role_default_permissions"></a>
### role_default_permissions

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `role` | text | no |  | PK |
| `permissions` | text[] | no |  |  |

Triggers: `trg_perm_cache_bump`

<a id="t-role_permissions"></a>
### role_permissions

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `role` | employee_role | no |  |  |
| `permission` | text | no |  |  |
| `granted` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `role_permissions_business_id_role_permission_key`: `UNIQUE (business_id, role, permission)`

Policies:

- `pol_role_perms_select` (SELECT, public)
- `pol_role_perms_write` (ALL, public)

Triggers: `trg_audit_role_permissions`, `trg_guard_maintenance`, `trg_perm_cache_bump`, `trg_role_permissions_updated_at`, `trg_zz_plan_read_only`

<a id="t-sale_code_approvals"></a>
### sale_code_approvals

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `method` | text | no |  |  |
| `code` | text | no |  |  |
| `amount` | numeric(14,2) | no |  |  |
| `requested_by` | uuid | no |  |  |
| `requested_by_name` | text | no |  |  |
| `status` | text | no | 'pending'::text |  |
| `decided_by` | uuid | yes |  |  |
| `decided_by_name` | text | yes |  |  |
| `decided_at` | timestamp with time zone | yes |  |  |
| `expires_at` | timestamp with time zone | no | (now() + '00:10:00'::interval) |  |
| `sale_id` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `sale_code_approvals_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `sale_code_approvals_method_check`: `CHECK ((method = ANY (ARRAY['M-Pesa'::text, 'Airtel Money'::text])))`
- Check `sale_code_approvals_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text, 'used'::text])))`

Policies:

- `pol_sale_code_approvals_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-sale_sync_issues"></a>
### sale_sync_issues

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `reference_id` | text | no |  |  |
| `sale` | jsonb | no |  |  |
| `amount` | numeric(14,2) | yes |  |  |
| `payment_method` | text | yes |  |  |
| `payment_ref` | text | yes |  |  |
| `error` | text | no |  |  |
| `attempts` | integer | no | 1 |  |
| `reported_by` | text | yes |  |  |
| `reported_by_user` | uuid | yes | uid() |  |
| `first_seen_at` | timestamp with time zone | no | now() |  |
| `last_seen_at` | timestamp with time zone | no | now() |  |
| `status` | text | no | 'open'::text |  |
| `resolved_at` | timestamp with time zone | yes |  |  |
| `resolved_by` | text | yes |  |  |
| `resolution_note` | text | yes |  |  |

Constraints:

- Check `sale_sync_issues_status_check`: `CHECK ((status = ANY (ARRAY['open'::text, 'synced'::text, 'discarded'::text])))`
- Unique `sale_sync_issues_business_id_reference_id_key`: `UNIQUE (business_id, reference_id)`

Policies:

- `pol_sale_sync_issues_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-sales_deliveries"></a>
### sales_deliveries

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `order_id` | uuid | no |  | FK sales_orders(id) |
| `number` | text | no |  |  |
| `delivered_at` | timestamp with time zone | no | now() |  |
| `delivered_by` | text | yes |  |  |
| `note` | text | yes |  |  |
| `total_cost` | numeric(14,2) | no | 0 |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `cancelled_by` | text | yes |  |  |
| `cancel_reason` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `sales_deliveries_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_sales_deliveries_select` (SELECT, public)

Triggers: `trg_acc_sales_delivery`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-sales_delivery_lines"></a>
### sales_delivery_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `delivery_id` | uuid | no |  | FK sales_deliveries(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `order_line_id` | uuid | no |  | FK sales_order_lines(id) |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit_cost` | numeric(14,2) | no | 0 |  |
| `made_to_order` | boolean | no | false |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `sales_delivery_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `sales_delivery_lines_quantity_check`: `CHECK ((quantity > (0)::numeric))`

Policies:

- `pol_sales_delivery_lines_select` (SELECT, public)

Triggers: `trg_00_line_pack`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-sales_invoice_lines"></a>
### sales_invoice_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `invoice_id` | uuid | no |  | FK sales_invoices(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `order_line_id` | uuid | yes |  | FK sales_order_lines(id) |
| `position` | integer | no | 0 |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `unit` | text | yes |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit_price` | numeric(14,2) | no |  |  |
| `discount_pct` | numeric(5,2) | no | 0 |  |
| `vat_rate` | numeric(5,2) | no | 0 |  |
| `line_net` | numeric(14,2) | no |  |  |
| `line_vat` | numeric(14,2) | no |  |  |
| `line_total` | numeric(14,2) | no |  |  |
| `qty_credited` | numeric(14,1) | no | 0 |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `sales_invoice_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `sales_invoice_lines_qty_credited_check`: `CHECK ((qty_credited >= (0)::numeric))`
- Check `sales_invoice_lines_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `sales_invoice_lines_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`

Policies:

- `pol_sales_invoice_lines_select` (SELECT, public)

Triggers: `trg_00_line_pack`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-sales_invoices"></a>
### sales_invoices

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | text | no |  |  |
| `order_id` | uuid | yes |  | FK sales_orders(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `customer_name` | text | no |  |  |
| `customer_phone` | text | yes |  |  |
| `issue_date` | date | no |  |  |
| `terms_days` | integer | no | 0 |  |
| `due_date` | date | no |  |  |
| `notes` | text | yes |  |  |
| `subtotal` | numeric(14,2) | no | 0 |  |
| `vat_total` | numeric(14,2) | no | 0 |  |
| `delivery_fee` | numeric(14,2) | no | 0 |  |
| `total` | numeric(14,2) | no | 0 |  |
| `amount_paid` | numeric(14,2) | no | 0 |  |
| `amount_credited` | numeric(14,2) | no | 0 |  |
| `amount_refunded` | numeric(14,2) | no | 0 |  |
| `balance` | numeric(14,2) | yes |  |  |
| `status` | text | no | 'unpaid'::text |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `voided_at` | timestamp with time zone | yes |  |  |
| `voided_by` | text | yes |  |  |
| `void_reason` | text | yes |  |  |

Constraints:

- Check `sales_invoices_delivery_fee_check`: `CHECK ((delivery_fee >= (0)::numeric))`
- Check `sales_invoices_status_check`: `CHECK ((status = ANY (ARRAY['unpaid'::text, 'part_paid'::text, 'paid'::text, 'credited'::text, 'void'::text])))`
- Check `sales_invoices_terms_days_check`: `CHECK (((terms_days >= 0) AND (terms_days <= 365)))`
- Unique `sales_invoices_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_sales_invoices_select` (SELECT, public)

Triggers: `trg_acc_sales_invoice`, `trg_guard_maintenance`, `trg_kra_tax_invoice`, `trg_kra_tax_invoice_void`, `trg_sd_link_customer`, `trg_zz_plan_read_only`

<a id="t-sales_order_lines"></a>
### sales_order_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `order_id` | uuid | no |  | FK sales_orders(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `position` | integer | no | 0 |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `unit` | text | yes |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit_price` | numeric(14,2) | no |  |  |
| `discount_pct` | numeric(5,2) | no | 0 |  |
| `vat_rate` | numeric(5,2) | no | 0 |  |
| `line_net` | numeric(14,2) | no |  |  |
| `line_vat` | numeric(14,2) | no |  |  |
| `line_total` | numeric(14,2) | no |  |  |
| `qty_delivered` | numeric(14,1) | no | 0 |  |
| `qty_invoiced` | numeric(14,1) | no | 0 |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `sales_order_lines_discount_pct_check`: `CHECK (((discount_pct >= (0)::numeric) AND (discount_pct <= (100)::numeric)))`
- Check `sales_order_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `sales_order_lines_qty_delivered_check`: `CHECK ((qty_delivered >= (0)::numeric))`
- Check `sales_order_lines_qty_invoiced_check`: `CHECK ((qty_invoiced >= (0)::numeric))`
- Check `sales_order_lines_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `sales_order_lines_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`
- Check `sales_order_lines_vat_rate_check`: `CHECK ((vat_rate = ANY (ARRAY[(0)::numeric, (8)::numeric, (16)::numeric])))`

Policies:

- `pol_sales_order_lines_select` (SELECT, public)

Triggers: `trg_00_line_pack`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-sales_orders"></a>
### sales_orders

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | text | no |  |  |
| `quote_id` | uuid | yes |  | FK quotes(id) |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `customer_name` | text | no |  |  |
| `customer_phone` | text | yes |  |  |
| `order_date` | date | no |  |  |
| `expected_date` | date | yes |  |  |
| `status` | text | no | 'confirmed'::text |  |
| `notes` | text | yes |  |  |
| `terms` | text | yes |  |  |
| `delivery_fee` | numeric(14,2) | no | 0 |  |
| `subtotal` | numeric(14,2) | no | 0 |  |
| `vat_total` | numeric(14,2) | no | 0 |  |
| `total` | numeric(14,2) | no | 0 |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `cancelled_by` | text | yes |  |  |
| `cancel_reason` | text | yes |  |  |

Constraints:

- Check `sales_orders_delivery_fee_check`: `CHECK ((delivery_fee >= (0)::numeric))`
- Check `sales_orders_status_check`: `CHECK ((status = ANY (ARRAY['confirmed'::text, 'part_delivered'::text, 'delivered'::text, 'invoiced'::text, 'paid'::text, 'cancelled'::text])))`
- Unique `sales_orders_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_sales_orders_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_sd_link_customer`, `trg_zz_plan_read_only`

<a id="t-scheduled_reports"></a>
### scheduled_reports

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `frequency` | report_schedule_frequency | no | 'daily'::report_schedule_frequency |  |
| `recipients` | jsonb | no | '[]'::jsonb |  |
| `report_type` | text | no | 'full'::text |  |
| `format` | text | no | 'email'::text |  |
| `last_run_at` | timestamp with time zone | yes |  |  |
| `next_run_at` | timestamp with time zone | yes |  |  |
| `enabled` | boolean | no | true |  |
| `created_by` | uuid | yes |  | FK users(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_scheduled_reports_delete` (DELETE, public)
- `pol_scheduled_reports_insert` (INSERT, public)
- `pol_scheduled_reports_select` (SELECT, public)
- `pol_scheduled_reports_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_scheduled_reports_updated_at`, `trg_zz_plan_read_only`

<a id="t-schedules"></a>
### schedules

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `employee_id` | uuid | no |  | FK employees(id) |
| `title` | text | no | ''::text |  |
| `notes` | text | yes |  |  |
| `date` | date | no |  |  |
| `start_time` | time without time zone | no |  |  |
| `end_time` | time without time zone | yes |  |  |
| `repeat` | schedule_repeat | no | 'None'::schedule_repeat |  |
| `color` | text | no | '#f59e0b'::text |  |
| `reminder_sent` | boolean | no | false |  |
| `created_by` | uuid | yes |  | FK employees(id) |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `last_reminded_on` | date | yes |  |  |

Policies:

- `pol_schedules_select` (SELECT, public)
- `pol_schedules_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_schedule_alarm_sync`, `trg_schedule_reset_reminder`, `trg_schedules_updated_at`, `trg_zz_plan_read_only`

<a id="t-security_events"></a>
### security_events

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no |  | PK |
| `created_at` | timestamp with time zone | no | now() |  |
| `kind` | text | no |  |  |
| `source` | text | no |  |  |
| `ip` | text | yes |  |  |
| `detail` | text | yes |  |  |

<a id="t-shifts"></a>
### shifts

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | yes |  | FK businesses(id) |
| `employee_id` | uuid | no |  | FK employees(id) |
| `start_time` | timestamp with time zone | no |  |  |
| `end_time` | timestamp with time zone | yes |  |  |
| `sales_count` | integer | no | 0 |  |
| `sales_total` | numeric(14,2) | no | 0.00 |  |
| `status` | shift_status | no | 'Active'::shift_status |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `still_on_asked_at` | timestamp with time zone | yes |  |  |
| `still_on_confirmed_at` | timestamp with time zone | yes |  |  |
| `closed_automatically` | boolean | no | false |  |

Constraints:

- Check `shifts_sales_count_check`: `CHECK ((sales_count >= 0))`
- Check `shifts_sales_total_check`: `CHECK ((sales_total >= (0)::numeric))`

Policies:

- `pol_shifts_delete` (DELETE, public)
- `pol_shifts_insert` (INSERT, public)
- `pol_shifts_select` (SELECT, public)
- `pol_shifts_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_shifts_updated_at`, `trg_zz_plan_read_only`

<a id="t-shopper_logins"></a>
### shopper_logins

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `auth_user_id` | uuid | no |  | PK, FK auth.users(id) |
| `tenant_id` | uuid | no |  |  |
| `email` | text | no |  |  |
| `google_sub` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `shopper_logins_email_check`: `CHECK ((email = lower(TRIM(BOTH FROM email))))`

<a id="t-signup_requests"></a>
### signup_requests

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `auth_user_id` | uuid | no |  |  |
| `email` | text | yes |  |  |
| `plan_code` | text | no |  | FK plans(code) |
| `billing_cycle` | text | no |  |  |
| `business_name` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `message` | text | yes |  |  |
| `addons` | text[] | no | '{}'::text[] |  |
| `status` | text | no | 'pending'::text |  |
| `payment_reference` | text | yes |  |  |
| `decided_by` | uuid | yes |  |  |
| `decided_at` | timestamp with time zone | yes |  |  |
| `decision_note` | text | yes |  |  |
| `tenant_id` | uuid | yes |  | FK tenants(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `kind` | text | no | 'new'::text |  |

Constraints:

- Check `signup_requests_billing_cycle_check`: `CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text, 'one_time'::text])))`
- Check `signup_requests_business_name_check`: `CHECK ((length(TRIM(BOTH FROM business_name)) > 0))`
- Check `signup_requests_kind_check`: `CHECK ((kind = ANY (ARRAY['new'::text, 'change'::text])))`
- Check `signup_requests_message_check`: `CHECK (((message IS NULL) OR (length(message) <= 2000)))`
- Check `signup_requests_status_check`: `CHECK ((status = ANY (ARRAY['checkout'::text, 'pending'::text, 'approved'::text, 'rejected'::text, 'used'::text, 'cancelled'::text])))`

Policies:

- `pol_signup_requests_select` (SELECT, authenticated)

Triggers: `trg_signup_request_used`

<a id="t-staff_sessions"></a>
### staff_sessions

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `session_id` | uuid | no |  | PK, FK sessions(id) |
| `last_active_at` | timestamp with time zone | no | now() |  |

<a id="t-stock_alert_requests"></a>
### stock_alert_requests

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `account_id` | uuid | no |  | FK customer_accounts(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `notified_at` | timestamp with time zone | yes |  |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-stock_transfer_items"></a>
### stock_transfer_items

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `transfer_id` | uuid | no |  | FK stock_transfers(id) |
| `from_product_id` | uuid | yes |  | FK products(id) |
| `to_product_id` | uuid | yes |  | FK products(id) |
| `product_name` | text | no |  |  |
| `sku` | text | yes |  |  |
| `unit` | text | no |  |  |
| `category` | text | no |  |  |
| `unit_cost` | numeric(14,2) | no |  |  |
| `unit_price` | numeric(14,2) | no |  |  |
| `quantity_sent` | numeric(14,1) | no |  |  |
| `quantity_received` | numeric(14,1) | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `quantity_requested` | numeric(14,1) | yes |  |  |
| `quantity_late` | numeric(14,1) | no | 0 |  |
| `quantity_found` | numeric(14,1) | no | 0 |  |
| `quantity_written_off` | numeric(14,1) | no | 0 |  |
| `short_note` | text | yes |  |  |

Constraints:

- Check `stock_transfer_items_check`: `CHECK (((quantity_received IS NULL) OR ((quantity_received >= (0)::numeric) AND (quantity_received <= quantity_sent))))`
- Check `stock_transfer_items_quantity_found_check`: `CHECK ((quantity_found >= (0)::numeric))`
- Check `stock_transfer_items_quantity_late_check`: `CHECK ((quantity_late >= (0)::numeric))`
- Check `stock_transfer_items_quantity_sent_check`: `CHECK ((quantity_sent > (0)::numeric))`
- Check `stock_transfer_items_quantity_written_off_check`: `CHECK ((quantity_written_off >= (0)::numeric))`
- Check `stock_transfer_items_unit_cost_check`: `CHECK ((unit_cost >= (0)::numeric))`
- Check `stock_transfer_items_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`

<a id="t-stock_transfers"></a>
### stock_transfers

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `reference` | text | no |  |  |
| `from_business_id` | uuid | no |  | FK businesses(id) |
| `to_business_id` | uuid | no |  | FK businesses(id) |
| `status` | text | no | 'in_transit'::text |  |
| `note` | text | yes |  |  |
| `sent_by_name` | text | yes |  |  |
| `sent_by_user_id` | uuid | yes |  | FK users(id) |
| `sent_at` | timestamp with time zone | no | now() |  |
| `received_by_name` | text | yes |  |  |
| `received_at` | timestamp with time zone | yes |  |  |
| `receive_note` | text | yes |  |  |
| `cancelled_by_name` | text | yes |  |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `cancel_reason` | text | yes |  |  |
| `client_reference` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `requested_by_name` | text | yes |  |  |
| `requested_by_user_id` | uuid | yes |  | FK users(id) |
| `requested_at` | timestamp with time zone | yes |  |  |
| `request_note` | text | yes |  |  |
| `declined_by_name` | text | yes |  |  |
| `declined_at` | timestamp with time zone | yes |  |  |
| `decline_reason` | text | yes |  |  |
| `approved_by_name` | text | yes |  |  |
| `approved_at` | timestamp with time zone | yes |  |  |
| `purchase_id` | uuid | yes |  | FK purchases(id) |
| `settled_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `stock_transfers_check`: `CHECK ((from_business_id <> to_business_id))`
- Check `stock_transfers_status_check`: `CHECK ((status = ANY (ARRAY['requested'::text, 'draft'::text, 'awaiting_approval'::text, 'in_transit'::text, 'received'::text, 'cancelled'::text, 'declined'::text])))`
- Unique `stock_transfers_reference_key`: `UNIQUE (reference)`

Policies:

- `pol_stock_transfers_select` (SELECT, public)

Triggers: `trg_acc_stock_transfer`

<a id="t-storage_files"></a>
### storage_files

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `size` | text | no |  |  |
| `type` | text | no |  |  |
| `url` | text | no |  |  |
| `uploaded_by` | text | no |  |  |
| `date` | timestamp with time zone | no | now() |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `storage_path` | text | yes |  |  |
| `size_bytes` | bigint | yes |  |  |
| `notes` | text | yes |  |  |

Policies:

- `pol_storage_files_delete` (DELETE, public)
- `pol_storage_files_insert` (INSERT, public)
- `pol_storage_files_select` (SELECT, public)
- `pol_storage_files_update` (UPDATE, public)

Triggers: `trg_audit_row_change`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-supplier_accounts"></a>
### supplier_accounts

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `supplier_id` | uuid | no |  | FK suppliers(id) |
| `user_id` | uuid | no |  | FK users(id) |
| `status` | text | no | 'active'::text |  |
| `invited_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `removed_at` | timestamp with time zone | yes |  |  |
| `removed_by` | text | yes |  |  |
| `last_seen_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `supplier_accounts_status_check`: `CHECK ((status = ANY (ARRAY['active'::text, 'removed'::text])))`
- Unique `supplier_accounts_supplier_id_user_id_key`: `UNIQUE (supplier_id, user_id)`

Policies:

- `pol_supplier_accounts_own` (SELECT, public)
- `pol_supplier_accounts_staff` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-supplier_bills"></a>
### supplier_bills

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | text | no |  |  |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `supplier_name` | text | no |  |  |
| `purchase_id` | uuid | yes |  | FK purchases(id) |
| `supplier_invoice_no` | text | yes |  |  |
| `bill_date` | date | no |  |  |
| `due_date` | date | no |  |  |
| `subtotal` | numeric(14,2) | no |  |  |
| `vat_total` | numeric(14,2) | no | 0 |  |
| `total` | numeric(14,2) | no |  |  |
| `receipts_value` | numeric(14,2) | no | 0 |  |
| `difference` | numeric(14,2) | no | 0 |  |
| `status` | text | no | 'open'::text |  |
| `check_note` | text | yes |  |  |
| `approved_by` | text | yes |  |  |
| `approved_at` | timestamp with time zone | yes |  |  |
| `paid` | numeric(14,2) | no | 0 |  |
| `balance` | numeric(14,2) | no | 0 |  |
| `note` | text | yes |  |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `voided_at` | timestamp with time zone | yes |  |  |
| `voided_by` | text | yes |  |  |
| `void_reason` | text | yes |  |  |

Constraints:

- Check `supplier_bills_status_check`: `CHECK ((status = ANY (ARRAY['needs_check'::text, 'open'::text, 'paid'::text, 'void'::text])))`
- Check `supplier_bills_subtotal_check`: `CHECK ((subtotal >= (0)::numeric))`
- Check `supplier_bills_vat_total_check`: `CHECK ((vat_total >= (0)::numeric))`
- Unique `supplier_bills_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_supplier_bills_select` (SELECT, public)

Triggers: `trg_acc_supplier_bill`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-supplier_payments"></a>
### supplier_payments

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `supplier_name` | text | no |  |  |
| `purchase_id` | uuid | yes |  | FK purchases(id) |
| `amount` | numeric(14,2) | no |  |  |
| `method` | text | no |  |  |
| `paid_at` | timestamp with time zone | no | now() |  |
| `reference` | text | yes |  |  |
| `note` | text | yes |  |  |
| `recorded_by` | text | yes |  |  |
| `voided_at` | timestamp with time zone | yes |  |  |
| `voided_by` | text | yes |  |  |
| `void_reason` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `bill_id` | uuid | yes |  | FK supplier_bills(id) |

Constraints:

- Check `supplier_payments_amount_check`: `CHECK ((amount > (0)::numeric))`
- Check `supplier_payments_method_check`: `CHECK ((method = ANY (ARRAY['Cash'::text, 'M-Pesa'::text, 'Airtel Money'::text, 'Card'::text, 'Bank'::text])))`

Policies:

- `pol_supplier_payments_select` (SELECT, public)

Triggers: `trg_acc_supplier_payment`, `trg_email_supplier_payment`, `trg_guard_maintenance`, `trg_supplier_payment_bill`, `trg_supplier_portal_payment`, `trg_zz_plan_read_only`

<a id="t-supplier_return_lines"></a>
### supplier_return_lines

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `return_id` | uuid | no |  | FK supplier_returns(id) |
| `product_id` | uuid | yes |  | FK products(id) |
| `name` | text | no |  |  |
| `unit` | text | yes |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `unit_cost` | numeric(14,2) | no |  |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `supplier_return_lines_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `supplier_return_lines_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `supplier_return_lines_unit_cost_check`: `CHECK ((unit_cost >= (0)::numeric))`

Policies:

- `pol_supplier_return_lines_select` (SELECT, public)

Triggers: `trg_00_line_pack`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-supplier_returns"></a>
### supplier_returns

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | text | no |  |  |
| `supplier_id` | uuid | yes |  | FK suppliers(id) |
| `supplier_name` | text | no |  |  |
| `purchase_id` | uuid | yes |  | FK purchases(id) |
| `reason` | text | no |  |  |
| `total` | numeric(14,2) | no | 0 |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Unique `supplier_returns_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_supplier_returns_select` (SELECT, public)

Triggers: `trg_acc_supplier_return`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-supplier_stock_requests"></a>
### supplier_stock_requests

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `supplier_id` | uuid | no |  | FK suppliers(id) |
| `product_id` | uuid | yes |  | FK products(id) |
| `product_name` | text | no |  |  |
| `unit` | text | yes |  |  |
| `quantity` | numeric(14,1) | no |  |  |
| `needed_by` | date | yes |  |  |
| `note` | text | yes |  |  |
| `status` | text | no | 'sent'::text |  |
| `in_app` | boolean | no | false |  |
| `asked_by` | uuid | yes |  | FK users(id) |
| `asked_by_name` | text | yes |  |  |
| `seen_at` | timestamp with time zone | yes |  |  |
| `responded_at` | timestamp with time zone | yes |  |  |
| `responded_by` | uuid | yes |  | FK users(id) |
| `delivery_date` | date | yes |  |  |
| `response_note` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `supplier_stock_requests_note_check`: `CHECK (((note IS NULL) OR (char_length(note) <= 500)))`
- Check `supplier_stock_requests_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `supplier_stock_requests_response_note_check`: `CHECK (((response_note IS NULL) OR (char_length(response_note) <= 500)))`
- Check `supplier_stock_requests_status_check`: `CHECK ((status = ANY (ARRAY['sent'::text, 'seen'::text, 'accepted'::text, 'declined'::text, 'cancelled'::text])))`

Policies:

- `pol_supplier_stock_requests_select` (SELECT, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-suppliers"></a>
### suppliers

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `name` | text | no |  |  |
| `phone` | text | no |  |  |
| `email` | text | yes |  |  |
| `company` | text | yes |  |  |
| `product_supplied` | text | no |  |  |
| `notes` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `kra_pin` | text | yes |  |  |
| `mpesa_paybill` | text | yes |  |  |
| `mpesa_account` | text | yes |  |  |
| `mpesa_till` | text | yes |  |  |
| `bank_name` | text | yes |  |  |
| `bank_account` | text | yes |  |  |
| `details_updated_by_supplier_at` | timestamp with time zone | yes |  |  |
| `first_name` | text | yes |  |  |
| `last_name` | text | yes |  |  |

Constraints:

- Check `suppliers_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`

Policies:

- `pol_suppliers_delete` (DELETE, public)
- `pol_suppliers_insert` (INSERT, public)
- `pol_suppliers_select` (SELECT, public)
- `pol_suppliers_update` (UPDATE, public)

Triggers: `trg_aa_person_names`, `trg_audit_row_change`, `trg_guard_maintenance`, `trg_suppliers_guard_delete`, `trg_suppliers_updated_at`, `trg_zz_plan_read_only`

<a id="t-support_grants"></a>
### support_grants

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `granted_by` | uuid | yes |  | FK users(id) |
| `granted_by_name` | text | no |  |  |
| `reason` | text | yes |  |  |
| `starts_at` | timestamp with time zone | no | now() |  |
| `expires_at` | timestamp with time zone | no |  |  |
| `ended_at` | timestamp with time zone | yes |  |  |
| `ended_by_name` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `support_grants_check`: `CHECK ((expires_at > starts_at))`
- Check `support_grants_reason_check`: `CHECK (((reason IS NULL) OR (length(reason) <= 300)))`

Triggers: `trg_guard_maintenance`

<a id="t-support_messages"></a>
### support_messages

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `from_platform` | boolean | no | false |  |
| `sender_id` | uuid | yes | uid() |  |
| `sender_name` | text | yes |  |  |
| `body` | text | no |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `read_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `support_messages_body_check`: `CHECK (((length(body) >= 1) AND (length(body) <= 2000)))`

Policies:

- `support_messages_read` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`

<a id="t-tenant_branch_addons"></a>
### tenant_branch_addons

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `addon` | text | no |  | PK, FK plan_modules(key) |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `active_until` | timestamp with time zone | no |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Policies:

- `pol_tenant_branch_addons_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`

<a id="t-tenant_name_changes"></a>
### tenant_name_changes

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `tenant_id` | uuid | no |  | FK tenants(id) |
| `old_name` | text | no |  |  |
| `new_name` | text | no |  |  |
| `by_platform` | boolean | no | false |  |
| `changed_by` | uuid | yes | uid() |  |
| `changed_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_tenant_name_changes_select` (SELECT, authenticated)

<a id="t-tenant_subscriptions"></a>
### tenant_subscriptions

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `tenant_id` | uuid | no |  | PK, FK tenants(id) |
| `plan_code` | text | no |  | FK plans(code) |
| `status` | text | no | 'trial'::text |  |
| `billing_cycle` | text | no | 'trial'::text |  |
| `started_at` | timestamp with time zone | no | now() |  |
| `trial_ends_at` | timestamp with time zone | yes |  |  |
| `current_period_end` | timestamp with time zone | yes |  |  |
| `addons` | text[] | no | '{}'::text[] |  |
| `custom_limits` | jsonb | no | '{}'::jsonb |  |
| `note` | text | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |
| `agreed_price` | numeric(14,2) | yes |  |  |
| `agreed_note` | text | yes |  |  |
| `paid_before` | date | yes |  |  |
| `auto_renew` | boolean | no | false |  |
| `next_plan_code` | text | yes |  | FK plans(code) |
| `next_billing_cycle` | text | yes |  |  |
| `next_addons` | text[] | yes |  |  |
| `change_scheduled_at` | timestamp with time zone | yes |  |  |
| `cancelled_at` | timestamp with time zone | yes |  |  |
| `cancel_reason` | text | yes |  |  |
| `renewal_failures` | integer | no | 0 |  |
| `last_renewal_attempt_at` | timestamp with time zone | yes |  |  |
| `card_save_note` | text | yes |  |  |
| `next_change_on` | timestamp with time zone | yes |  |  |

Constraints:

- Check `tenant_subscriptions_agreed_note_check`: `CHECK (((agreed_note IS NULL) OR (length(agreed_note) <= 500)))`
- Check `tenant_subscriptions_agreed_price_check`: `CHECK (((agreed_price IS NULL) OR (agreed_price >= (0)::numeric)))`
- Check `tenant_subscriptions_billing_cycle_check`: `CHECK ((billing_cycle = ANY (ARRAY['trial'::text, 'monthly'::text, 'annual'::text, 'one_time'::text, 'manual'::text])))`
- Check `tenant_subscriptions_cancel_reason_check`: `CHECK (((cancel_reason IS NULL) OR (length(cancel_reason) <= 500)))`
- Check `tenant_subscriptions_next_billing_cycle_check`: `CHECK (((next_billing_cycle IS NULL) OR (next_billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text]))))`
- Check `tenant_subscriptions_status_check`: `CHECK ((status = ANY (ARRAY['trial'::text, 'active'::text, 'suspended'::text, 'awaiting_payment'::text])))`

Policies:

- `pol_tenant_subscriptions_select` (SELECT, authenticated)

Triggers: `trg_email_subscription`, `trg_perm_cache_bump`

<a id="t-tenants"></a>
### tenants

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `name` | text | no |  |  |
| `owner_user_id` | uuid | yes |  | FK users(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `archived_at` | timestamp with time zone | yes |  |  |
| `purge_after` | timestamp with time zone | yes |  |  |
| `archived_by` | uuid | yes |  |  |
| `archive_reason` | text | yes |  |  |
| `archived_prev_status` | text | yes |  |  |
| `purged_at` | timestamp with time zone | yes |  |  |
| `purged_owner` | jsonb | yes |  |  |

Constraints:

- Check `tenants_archive_check`: `CHECK ((((archived_at IS NULL) AND (purge_after IS NULL) AND (purged_at IS NULL)) OR ((archived_at IS NOT NULL) AND (purge_after IS NOT NULL))))`
- Check `tenants_name_check`: `CHECK ((length(TRIM(BOTH FROM name)) > 0))`

Policies:

- `pol_tenants_select` (SELECT, authenticated)

Triggers: `trg_export_before_delete`, `trg_tenant_default_subscription`, `trg_tenant_name_cascade`, `trg_tenant_name_unique`

<a id="t-transaction_items"></a>
### transaction_items

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `transaction_id` | uuid | no |  | FK transactions(id) |
| `product_id` | uuid | no |  | FK products(id) |
| `product_name` | text | no |  |  |
| `unit_price` | numeric(14,2) | no | 0.00 |  |
| `quantity` | numeric(14,1) | no | 1.000 |  |
| `discount_percentage` | numeric(5,2) | no | 0.00 |  |
| `line_total` | numeric(14,2) | no | 0.00 |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `unit_cost` | numeric(14,2) | yes |  |  |
| `vat_type` | text | yes |  |  |
| `made_to_order` | boolean | no | false |  |
| `pack_id` | uuid | yes |  | FK product_packs(id) |
| `pack_name` | text | yes |  |  |
| `pack_size` | numeric(14,1) | no | 1 |  |

Constraints:

- Check `transaction_items_discount_percentage_check`: `CHECK (((discount_percentage >= (0)::numeric) AND (discount_percentage <= (100)::numeric)))`
- Check `transaction_items_pack_size_check`: `CHECK ((pack_size >= (1)::numeric))`
- Check `transaction_items_quantity_check`: `CHECK ((quantity > (0)::numeric))`
- Check `transaction_items_unit_price_check`: `CHECK ((unit_price >= (0)::numeric))`
- Check `transaction_items_vat_type_check`: `CHECK (((vat_type IS NULL) OR (vat_type = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'E'::text]))))`

Policies:

- `pol_transaction_items_delete` (DELETE, public)
- `pol_transaction_items_insert` (INSERT, public)
- `pol_transaction_items_select` (SELECT, public)
- `pol_transaction_items_update` (UPDATE, public)

Triggers: `trg_00_line_pack`, `trg_0_guard_direct_write`, `trg_0_saved_sale_items_fixed`, `trg_acc_sale_items`, `trg_audit_sale_item_change`, `trg_kra_tax_sale_item`, `trg_line_vat_type`, `trg_process_transaction_item`, `trg_sale_line_flag_fixed`, `trg_set_sale_line_cost`

<a id="t-transactions"></a>
### transactions

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `total` | numeric(14,2) | no | 0.00 |  |
| `discount` | numeric(14,2) | no | 0.00 |  |
| `tax` | numeric(14,2) | no | 0.00 |  |
| `final_total` | numeric(14,2) | no | 0.00 |  |
| `amount_paid` | numeric(14,2) | no | 0.00 |  |
| `wallet_applied` | numeric(14,2) | no | 0.00 |  |
| `payment_method` | payment_method | no | 'Cash'::payment_method |  |
| `customer_id` | uuid | yes |  | FK customers(id) |
| `customer_name` | text | yes |  |  |
| `staff_id` | uuid | yes |  | FK employees(id) |
| `staff_name` | text | no |  |  |
| `status` | transaction_status | no | 'Synced'::transaction_status |  |
| `timestamp` | timestamp with time zone | no | now() |  |
| `note` | text | yes |  |  |
| `is_delivery` | boolean | no | false |  |
| `delivery_fee` | numeric(14,2) | no | 0.00 |  |
| `rider_name` | text | yes |  |  |
| `version` | integer | no | 1 |  |
| `sync_status` | sync_status | no | 'synced'::sync_status |  |
| `last_modified_by` | text | no | 'system'::text |  |
| `deleted_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `reference_id` | text | yes |  |  |
| `rider_id` | uuid | yes |  | FK employees(id) |
| `delivery_status` | text | yes |  |  |
| `delivered_at` | timestamp with time zone | yes |  |  |
| `original_method` | text | yes |  |  |
| `delivery_mode` | text | no | 'charged'::text |  |
| `rider_pay` | numeric(14,2) | no | 0 |  |
| `promotion_redemption_id` | uuid | yes |  | FK promotion_redemptions(id) |
| `promotion_code` | text | yes |  |  |
| `promotion_discount` | numeric(14,2) | no | 0 |  |
| `trip_id` | uuid | yes |  | FK delivery_trips(id) |
| `payment_ref` | text | yes |  |  |
| `paystack_amount` | numeric(14,2) | no | 0 |  |
| `code_proof` | text | yes |  |  |
| `code_approved_by` | text | yes |  |  |
| `fixes_credit_note_id` | uuid | yes |  | FK credit_notes(id) |
| `carried_amount` | numeric(14,2) | no | 0 |  |

Constraints:

- Check `transactions_amount_paid_check`: `CHECK ((amount_paid >= (0)::numeric))`
- Check `transactions_code_proof_check`: `CHECK ((code_proof = ANY (ARRAY['matched'::text, 'approved'::text, 'manager'::text, 'offline'::text, 'unverifiable'::text])))`
- Check `transactions_delivery_fee_check`: `CHECK ((delivery_fee >= (0)::numeric))`
- Check `transactions_delivery_mode_check`: `CHECK ((delivery_mode = ANY (ARRAY['charged'::text, 'rider_collects'::text, 'free'::text])))`
- Check `transactions_delivery_status_check`: `CHECK ((delivery_status = ANY (ARRAY['assigned'::text, 'out_for_delivery'::text, 'delivered'::text, 'failed'::text])))`
- Check `transactions_discount_check`: `CHECK ((discount >= (0)::numeric))`
- Check `transactions_payment_method_check`: `CHECK ((payment_method = ANY (ARRAY['Cash'::payment_method, 'M-Pesa'::payment_method, 'Airtel Money'::payment_method, 'Card'::payment_method, 'Bank'::payment_method, 'Credit_Debt'::payment_method, 'Cr`
- Check `transactions_paystack_amount_check`: `CHECK ((paystack_amount >= (0)::numeric))`
- Check `transactions_rider_pay_check`: `CHECK ((rider_pay >= (0)::numeric))`
- Check `transactions_tax_check`: `CHECK ((tax >= (0)::numeric))`
- Check `transactions_wallet_applied_check`: `CHECK ((wallet_applied >= (0)::numeric))`

Policies:

- `pol_transactions_insert` (INSERT, public)
- `pol_transactions_select` (SELECT, public)
- `pol_transactions_update` (UPDATE, public)

Triggers: `trg_0_sale_carry_in`, `trg_0_sale_promotion_stamp`, `trg_0_sale_vat_needs_etims`, `trg_0_sale_void_guard`, `trg_0_saved_sale_fixed`, `trg_a_redirect_merged_customer`, `trg_acc_rider_pay_sale_ins`, `trg_acc_rider_pay_sale_upd`, `trg_acc_sale`, `trg_announce_sale_request`, `trg_audit_sale_change`, `trg_capitalize_customer_name`, `trg_email_sale`, `trg_guard_maintenance`, `trg_kra_queue_sale`, `trg_kra_tax_sale`, `trg_link_sale_rider`, `trg_process_completed_transaction`, `trg_sale_carry_out`, `trg_sale_claim_airtel_prompt`, `trg_sale_claim_paystack_link`, `trg_sale_match_till_payment`, `trg_sale_needs_payment_ref`, `trg_sale_payment_proof`, `trg_sale_payment_ref_fixed`, `trg_sale_paystack_guard`, `trg_sale_paystack_money`, `trg_sale_points_logged`, `trg_sale_promotion_cancel`, `trg_sale_promotion_commit`, `trg_sale_promotion_delete`, `trg_sale_release_airtel_prompt`, `trg_sale_release_card_payment`, `trg_sale_release_till_payment`, `trg_sale_sync_issue_close`, `trg_sale_void_reverse`, `trg_transactions_updated_at`, `trg_zz_plan_read_only`

<a id="t-trial_claims"></a>
### trial_claims

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `auth_user_id` | uuid | no |  | PK |
| `email` | text | yes |  |  |
| `tenant_id` | uuid | yes |  | FK tenants(id) |
| `claimed_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_trial_claims_select` (SELECT, authenticated)

<a id="t-users"></a>
### users

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no |  | PK |
| `auth_user_id` | uuid | yes |  |  |
| `name` | text | no |  |  |
| `email` | text | yes |  |  |
| `phone` | text | yes |  |  |
| `avatar` | text | yes |  |  |
| `is_verified` | boolean | no | false |  |
| `phone_verified` | boolean | no | false |  |
| `pin` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `verified_email` | text | yes |  |  |
| `first_name` | text | yes |  |  |
| `last_name` | text | yes |  |  |

Constraints:

- Unique `users_auth_user_id_key`: `UNIQUE (auth_user_id)`
- Unique `users_email_key`: `UNIQUE (email)`
- Unique `users_phone_key`: `UNIQUE (phone)`

Policies:

- `pol_users_insert` (INSERT, public)
- `pol_users_select_own` (SELECT, public)
- `pol_users_select_team` (SELECT, public)
- `pol_users_update_own` (UPDATE, public)

Triggers: `trg_aa_person_names`, `trg_email_account_ready`, `trg_on_public_user_deleted`, `trg_perm_cache_bump`, `trg_user_sync_employees`, `trg_users_protect_verified`, `trg_users_updated_at`

<a id="t-wallet_transactions"></a>
### wallet_transactions

Row-level security: **on**. Table grants: authenticated: INSERT, SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `customer_id` | uuid | no |  | FK customers(id) |
| `amount` | numeric(14,2) | no |  |  |
| `balance_before` | numeric(14,2) | no |  |  |
| `balance_after` | numeric(14,2) | no |  |  |
| `reason` | text | no |  |  |
| `transaction_id` | uuid | yes |  | FK transactions(id) |
| `recorded_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Policies:

- `pol_wallet_transactions_insert` (INSERT, public)
- `pol_wallet_transactions_select` (SELECT, public)

Triggers: `trg_a_redirect_merged_customer`, `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_articles"></a>
### website_articles

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `slug` | text | no |  |  |
| `title` | text | no |  |  |
| `summary` | text | no | ''::text |  |
| `body` | text | no | ''::text |  |
| `category` | text | no | 'Guides'::text |  |
| `cover_image_url` | text | yes |  |  |
| `published` | boolean | no | false |  |
| `published_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `website_articles_slug_check`: `CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text))`
- Check `website_articles_title_check`: `CHECK ((length(TRIM(BOTH FROM title)) > 0))`
- Unique `website_articles_business_id_slug_key`: `UNIQUE (business_id, slug)`

Policies:

- `pol_website_articles_select` (SELECT, public)
- `pol_website_articles_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_website_articles_updated_at`, `trg_zz_plan_read_only`

<a id="t-website_brand"></a>
### website_brand

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `industry` | text | no | 'general_retail'::text |  |
| `personality` | text | yes |  |  |
| `tone` | text | no | 'warm'::text |  |
| `design_preset` | text | yes |  |  |
| `tagline` | text | yes |  |  |
| `story` | text | yes |  |  |
| `mission` | text | yes |  |  |
| `audience` | text | yes |  |  |
| `positioning` | text | yes |  |  |
| `guidelines` | text | yes |  |  |
| `accent_color` | text | yes |  |  |
| `background_color` | text | yes |  |  |
| `heading_font` | text | yes |  |  |
| `body_font` | text | yes |  |  |
| `heading_weight` | smallint | yes |  |  |
| `corner_style` | text | yes |  |  |
| `button_style` | text | yes |  |  |
| `density` | text | yes |  |  |
| `image_style` | text | yes |  |  |
| `image_ratio` | text | yes |  |  |
| `logo_light_url` | text | yes |  |  |
| `logo_mark_url` | text | yes |  |  |
| `favicon_url` | text | yes |  |  |
| `social_links` | jsonb | no | '{}'::jsonb |  |
| `opening_hours` | jsonb | no | '[]'::jsonb |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Constraints:

- Check `website_brand_accent_color_check`: `CHECK (((accent_color IS NULL) OR (accent_color ~* '^#[0-9a-f]{6}$'::text)))`
- Check `website_brand_audience_check`: `CHECK (((audience IS NULL) OR (length(audience) <= 500)))`
- Check `website_brand_background_color_check`: `CHECK (((background_color IS NULL) OR ((background_color ~* '^#[0-9a-f]{6}$'::text) AND (fn_hex_luminance(background_color) >= 0.75))))`
- Check `website_brand_body_font_check`: `CHECK (((body_font IS NULL) OR (body_font = ANY (fn_website_fonts()))))`
- Check `website_brand_button_style_check`: `CHECK (((button_style IS NULL) OR (button_style = ANY (ARRAY['solid'::text, 'outline'::text, 'pill'::text]))))`
- Check `website_brand_corner_style_check`: `CHECK (((corner_style IS NULL) OR (corner_style = ANY (ARRAY['square'::text, 'soft'::text, 'round'::text]))))`
- Check `website_brand_density_check`: `CHECK (((density IS NULL) OR (density = ANY (ARRAY['compact'::text, 'comfortable'::text, 'airy'::text]))))`
- Check `website_brand_design_preset_check`: `CHECK (((design_preset IS NULL) OR (design_preset = ANY (ARRAY['original'::text, 'premium'::text, 'friendly'::text, 'bold'::text, 'classic'::text, 'minimal'::text, 'natural'::text, 'technical'::text, `
- Check `website_brand_favicon_url_check`: `CHECK (((favicon_url IS NULL) OR ((favicon_url ~ '^https://[^\s<>"]+$'::text) AND (length(favicon_url) <= 1000))))`
- Check `website_brand_guidelines_check`: `CHECK (((guidelines IS NULL) OR (length(guidelines) <= 2000)))`
- Check `website_brand_heading_font_check`: `CHECK (((heading_font IS NULL) OR (heading_font = ANY (fn_website_fonts()))))`
- Check `website_brand_heading_weight_check`: `CHECK (((heading_weight IS NULL) OR (heading_weight = ANY (ARRAY[400, 500, 600, 700, 800]))))`
- Check `website_brand_image_ratio_check`: `CHECK (((image_ratio IS NULL) OR (image_ratio = ANY (ARRAY['square'::text, 'portrait'::text, 'landscape'::text]))))`
- Check `website_brand_image_style_check`: `CHECK (((image_style IS NULL) OR (image_style = ANY (ARRAY['cutout'::text, 'photo'::text]))))`
- Check `website_brand_industry_check`: `CHECK ((industry = ANY (ARRAY['food_grocery'::text, 'restaurant'::text, 'beauty'::text, 'fashion'::text, 'electronics'::text, 'pharmacy'::text, 'hardware'::text, 'professional_services'::text, 'logist`
- Check `website_brand_logo_light_url_check`: `CHECK (((logo_light_url IS NULL) OR ((logo_light_url ~ '^https://[^\s<>"]+$'::text) AND (length(logo_light_url) <= 1000))))`
- Check `website_brand_logo_mark_url_check`: `CHECK (((logo_mark_url IS NULL) OR ((logo_mark_url ~ '^https://[^\s<>"]+$'::text) AND (length(logo_mark_url) <= 1000))))`
- Check `website_brand_mission_check`: `CHECK (((mission IS NULL) OR (length(mission) <= 500)))`
- Check `website_brand_opening_hours_check`: `CHECK (fn_valid_opening_hours(opening_hours))`
- Check `website_brand_personality_check`: `CHECK (((personality IS NULL) OR (personality = ANY (ARRAY['premium'::text, 'friendly'::text, 'bold'::text, 'classic'::text, 'minimal'::text, 'natural'::text, 'technical'::text, 'playful'::text, 'fres`
- Check `website_brand_positioning_check`: `CHECK (((positioning IS NULL) OR (length(positioning) <= 500)))`
- Check `website_brand_social_links_check`: `CHECK (fn_valid_social_links(social_links))`
- Check `website_brand_story_check`: `CHECK (((story IS NULL) OR (length(story) <= 4000)))`
- Check `website_brand_tagline_check`: `CHECK (((tagline IS NULL) OR (length(tagline) <= 120)))`
- Check `website_brand_tone_check`: `CHECK ((tone = ANY (ARRAY['warm'::text, 'formal'::text, 'confident'::text, 'playful'::text, 'plain'::text])))`

Policies:

- `pol_website_brand_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_website_brand_updated_at`, `trg_zz_plan_read_only`

<a id="t-website_carts"></a>
### website_carts

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `account_id` | uuid | no |  | PK, FK customer_accounts(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `lines` | jsonb | no | '[]'::jsonb |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `reminded_at` | timestamp with time zone | yes |  |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_domains"></a>
### website_domains

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | FK businesses(id) |
| `hostname` | text | no |  |  |
| `status` | text | no | 'pending'::text |  |
| `cf_hostname_id` | text | yes |  |  |
| `dns_records` | jsonb | no | '[]'::jsonb |  |
| `last_error` | text | yes |  |  |
| `checked_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `created_by` | uuid | yes |  |  |
| `id` | uuid | no | gen_random_uuid() | PK |
| `is_primary` | boolean | no | false |  |
| `hostname_status` | text | yes |  |  |
| `ssl_status` | text | yes |  |  |
| `active_since` | timestamp with time zone | yes |  |  |

Constraints:

- Check `website_domains_hostname_check`: `CHECK ((fn_clean_hostname(hostname) = hostname))`
- Check `website_domains_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'failed'::text])))`
- Unique `website_domains_hostname_key`: `UNIQUE (hostname)`

Policies:

- `pol_website_domains_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_signin_domain`, `trg_website_domain_rules`, `trg_zz_plan_read_only`

<a id="t-website_drafts"></a>
### website_drafts

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `document` | jsonb | no |  |  |
| `revision` | integer | no | 1 |  |
| `updated_by` | uuid | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `website_drafts_document_check`: `CHECK (((jsonb_typeof(document) = 'object'::text) AND (pg_column_size(document) < 600000)))`

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_media"></a>
### website_media

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `kind` | text | no |  |  |
| `path` | text | no |  |  |
| `url` | text | no |  |  |
| `mime_type` | text | no |  |  |
| `bytes` | bigint | no |  |  |
| `width` | integer | yes |  |  |
| `height` | integer | yes |  |  |
| `duration_ms` | integer | yes |  |  |
| `title` | text | yes |  |  |
| `alt_text` | text | yes |  |  |
| `folder` | text | yes |  |  |
| `focal_x` | numeric(5,2) | no | 50 |  |
| `focal_y` | numeric(5,2) | no | 50 |  |
| `source` | text | no | 'upload'::text |  |
| `canva_design_id` | text | yes |  |  |
| `created_by` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `deleted_at` | timestamp with time zone | yes |  |  |

Constraints:

- Check `website_media_alt_text_check`: `CHECK ((length(alt_text) <= 250))`
- Check `website_media_bytes_check`: `CHECK ((bytes > 0))`
- Check `website_media_canva_design_id_check`: `CHECK ((length(canva_design_id) <= 64))`
- Check `website_media_check`: `CHECK (((kind <> 'image'::text) OR ((width IS NOT NULL) AND (height IS NOT NULL))))`
- Check `website_media_check1`: `CHECK (((kind <> 'video'::text) OR ((width IS NOT NULL) AND (height IS NOT NULL) AND (duration_ms IS NOT NULL))))`
- Check `website_media_duration_ms_check`: `CHECK (((duration_ms >= 0) AND (duration_ms <= 600000)))`
- Check `website_media_focal_x_check`: `CHECK (((focal_x >= (0)::numeric) AND (focal_x <= (100)::numeric)))`
- Check `website_media_focal_y_check`: `CHECK (((focal_y >= (0)::numeric) AND (focal_y <= (100)::numeric)))`
- Check `website_media_folder_check`: `CHECK ((length(folder) <= 60))`
- Check `website_media_height_check`: `CHECK (((height >= 1) AND (height <= 8000)))`
- Check `website_media_kind_check`: `CHECK ((kind = ANY (ARRAY['image'::text, 'video'::text, 'captions'::text])))`
- Check `website_media_path_check`: `CHECK ((length(path) <= 300))`
- Check `website_media_source_check`: `CHECK ((source = ANY (ARRAY['upload'::text, 'canva'::text])))`
- Check `website_media_title_check`: `CHECK ((length(title) <= 120))`
- Check `website_media_url_check`: `CHECK (((url ~ '^https?://'::text) AND (length(url) <= 600)))`
- Check `website_media_width_check`: `CHECK (((width >= 1) AND (width <= 8000)))`
- Unique `website_media_path_key`: `UNIQUE (path)`

Policies:

- `pol_website_media_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_preview_links"></a>
### website_preview_links

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `secret_hash` | bytea | no |  | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `created_by` | uuid | yes |  |  |
| `expires_at` | timestamp with time zone | no |  |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_product_idea_votes"></a>
### website_product_idea_votes

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `idea_id` | uuid | no |  | PK, FK website_product_ideas(id) |
| `account_id` | uuid | no |  | PK, FK customer_accounts(id) |
| `created_at` | timestamp with time zone | no | now() |  |
| `value` | smallint | no | 1 |  |

Constraints:

- Check `website_product_idea_votes_value_check`: `CHECK ((value = ANY (ARRAY['-1'::integer, 1])))`

Triggers: `trg_idea_votes_recount`

<a id="t-website_product_ideas"></a>
### website_product_ideas

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `kind` | text | no |  |  |
| `title` | text | no |  |  |
| `description` | text | yes |  |  |
| `image_url` | text | yes |  |  |
| `staff_note` | text | yes |  |  |
| `status` | text | no | 'open'::text |  |
| `product_id` | uuid | yes |  | FK products(id) |
| `suggested_by` | uuid | yes |  | FK customer_accounts(id) |
| `suggested_name` | text | yes |  |  |
| `vote_count` | integer | no | 0 |  |
| `sort_order` | integer | no | 0 |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `up_count` | integer | no | 0 |  |
| `down_count` | integer | no | 0 |  |

Constraints:

- Check `website_product_ideas_description_check`: `CHECK (((description IS NULL) OR (length(description) <= 500)))`
- Check `website_product_ideas_down_count_check`: `CHECK ((down_count >= 0))`
- Check `website_product_ideas_image_url_check`: `CHECK (((image_url IS NULL) OR ((image_url ~ '^https://'::text) AND (length(image_url) <= 1000))))`
- Check `website_product_ideas_kind_check`: `CHECK ((kind = ANY (ARRAY['upcoming'::text, 'suggestion'::text])))`
- Check `website_product_ideas_staff_note_check`: `CHECK (((staff_note IS NULL) OR (length(staff_note) <= 300)))`
- Check `website_product_ideas_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'open'::text, 'planned'::text, 'available'::text, 'hidden'::text])))`
- Check `website_product_ideas_suggested_name_check`: `CHECK (((suggested_name IS NULL) OR (length(suggested_name) <= 60)))`
- Check `website_product_ideas_title_check`: `CHECK (((length(TRIM(BOTH FROM title)) >= 3) AND (length(TRIM(BOTH FROM title)) <= 80)))`
- Check `website_product_ideas_up_count_check`: `CHECK ((up_count >= 0))`
- Check `website_product_ideas_vote_count_check`: `CHECK ((vote_count >= 0))`

Policies:

- `pol_product_ideas_staff_select` (SELECT, public)
- `pol_product_ideas_staff_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_product_ideas_guard`, `trg_zz_plan_read_only`

<a id="t-website_promo_codes"></a>
### website_promo_codes

All promotions (till and online shop). Name kept from when only the website had codes.

Row-level security: **on**. Table grants: authenticated: DELETE, INSERT, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `code` | text | no |  |  |
| `description` | text | yes |  |  |
| `kind` | text | no |  |  |
| `value` | numeric(14,2) | no |  |  |
| `min_order` | numeric(14,2) | no | 0 |  |
| `starts_at` | timestamp with time zone | yes |  |  |
| `ends_at` | timestamp with time zone | yes |  |  |
| `max_uses` | integer | yes |  |  |
| `once_per_customer` | boolean | no | true |  |
| `show_on_website` | boolean | no | false |  |
| `active` | boolean | no | true |  |
| `created_by` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `name` | text | yes |  |  |
| `promo_type` | text | no | 'percentage'::text |  |
| `max_discount` | numeric(14,2) | yes |  |  |
| `audience` | text | no | 'everyone'::text |  |
| `product_scope` | text | no | 'all'::text |  |
| `buy_qty` | numeric(14,1) | yes |  |  |
| `reward_product_id` | uuid | yes |  | FK products(id) |
| `reward_qty` | numeric(14,1) | yes |  |  |
| `stackable` | boolean | no | false |  |
| `use_pos` | boolean | no | true |  |
| `use_online` | boolean | no | true |  |
| `origin` | text | no | 'manual'::text |  |
| `archived_at` | timestamp with time zone | yes |  |  |
| `updated_by` | text | yes |  |  |

Constraints:

- Check `promo_archived_check`: `CHECK (((archived_at IS NULL) OR (NOT active)))`
- Check `promo_audience_check`: `CHECK ((audience = ANY (ARRAY['everyone'::text, 'selected'::text, 'first_purchase'::text, 'referral'::text])))`
- Check `promo_buy_qty_check`: `CHECK (((buy_qty IS NULL) OR (buy_qty > (0)::numeric)))`
- Check `promo_channel_check`: `CHECK ((use_pos OR use_online))`
- Check `promo_free_items_check`: `CHECK (((kind <> 'free_items'::text) OR ((reward_product_id IS NOT NULL) AND (reward_qty > (0)::numeric))))`
- Check `promo_max_discount_check`: `CHECK (((max_discount IS NULL) OR (max_discount > (0)::numeric)))`
- Check `promo_name_check`: `CHECK (((name IS NULL) OR ((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 80))))`
- Check `promo_none_check`: `CHECK (((kind <> 'none'::text) OR (audience = 'referral'::text)))`
- Check `promo_online_check`: `CHECK (((NOT use_online) OR ((kind = ANY (ARRAY['percent'::text, 'amount'::text])) AND (audience = 'everyone'::text) AND (product_scope = 'all'::text))))`
- Check `promo_origin_check`: `CHECK ((origin = ANY (ARRAY['manual'::text, 'referral_welcome'::text, 'referral_reward'::text])))`
- Check `promo_scope_check`: `CHECK ((product_scope = ANY (ARRAY['all'::text, 'products'::text, 'categories'::text])))`
- Check `promo_show_online_check`: `CHECK (((NOT show_on_website) OR use_online))`
- Check `promo_type_check`: `CHECK ((promo_type = ANY (ARRAY['percentage'::text, 'fixed'::text, 'buy_x_get_y'::text, 'free_product'::text, 'min_spend'::text, 'customer'::text, 'first_purchase'::text, 'referral'::text])))`
- Check `website_promo_codes_check`: `CHECK (((kind <> 'percent'::text) OR (value <= (90)::numeric)))`
- Check `website_promo_codes_check1`: `CHECK (((ends_at IS NULL) OR (starts_at IS NULL) OR (ends_at > starts_at)))`
- Check `website_promo_codes_code_check`: `CHECK ((code ~ '^[A-Z0-9][A-Z0-9-]{2,23}$'::text))`
- Check `website_promo_codes_description_check`: `CHECK (((description IS NULL) OR (length(description) <= 500)))`
- Check `website_promo_codes_kind_check`: `CHECK ((kind = ANY (ARRAY['percent'::text, 'amount'::text, 'free_items'::text, 'none'::text])))`
- Check `website_promo_codes_max_uses_check`: `CHECK (((max_uses IS NULL) OR (max_uses > 0)))`
- Check `website_promo_codes_min_order_check`: `CHECK ((min_order >= (0)::numeric))`
- Check `website_promo_codes_value_check`: `CHECK (((kind = ANY (ARRAY['free_items'::text, 'none'::text])) OR (value > (0)::numeric)))`
- Unique `website_promo_codes_business_id_code_key`: `UNIQUE (business_id, code)`

Policies:

- `pol_promo_codes_select` (SELECT, public)
- `pol_promo_codes_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_promo_code_not_taken`, `trg_zz_plan_read_only`

<a id="t-website_published"></a>
### website_published

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `version_id` | uuid | no |  | FK website_versions(id) |
| `published_at` | timestamp with time zone | no | now() |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_reviews"></a>
### website_reviews

Row-level security: **on**. Table grants: authenticated: DELETE, SELECT, UPDATE.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | uuid_generate_v4() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `account_id` | uuid | yes |  | FK customer_accounts(id) |
| `product_id` | uuid | yes |  | FK products(id) |
| `rating` | integer | no |  |  |
| `title` | text | yes |  |  |
| `body` | text | no |  |  |
| `display_name` | text | no |  |  |
| `verified` | boolean | no | false |  |
| `status` | text | no | 'pending'::text |  |
| `featured` | boolean | no | false |  |
| `staff_reply` | text | yes |  |  |
| `replied_by` | text | yes |  |  |
| `replied_at` | timestamp with time zone | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `website_reviews_body_check`: `CHECK (((length(TRIM(BOTH FROM body)) >= 3) AND (length(TRIM(BOTH FROM body)) <= 2000)))`
- Check `website_reviews_display_name_check`: `CHECK ((length(display_name) <= 60))`
- Check `website_reviews_rating_check`: `CHECK (((rating >= 1) AND (rating <= 5)))`
- Check `website_reviews_staff_reply_check`: `CHECK (((staff_reply IS NULL) OR (length(staff_reply) <= 1000)))`
- Check `website_reviews_status_check`: `CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'hidden'::text])))`
- Check `website_reviews_title_check`: `CHECK (((title IS NULL) OR (length(title) <= 120)))`

Policies:

- `pol_website_reviews_staff_delete` (DELETE, public)
- `pol_website_reviews_staff_select` (SELECT, public)
- `pol_website_reviews_staff_update` (UPDATE, public)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_saved_items"></a>
### website_saved_items

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `account_id` | uuid | no |  | PK, FK customer_accounts(id) |
| `business_id` | uuid | no |  | FK businesses(id) |
| `product_id` | uuid | no |  | PK, FK products(id) |
| `created_at` | timestamp with time zone | no | clock_timestamp() |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_search_status"></a>
### website_search_status

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `hostname` | text | no |  | PK |
| `engine` | text | no |  | PK |
| `status` | text | no | 'not_submitted'::text |  |
| `detail` | text | yes |  |  |
| `urls` | integer | yes |  |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `updated_by` | uuid | yes |  |  |

Constraints:

- Check `website_search_status_detail_check`: `CHECK ((length(detail) <= 500))`
- Check `website_search_status_engine_check`: `CHECK ((engine = ANY (ARRAY['google'::text, 'bing'::text, 'indexnow'::text])))`
- Check `website_search_status_status_check`: `CHECK ((status = ANY (ARRAY['not_submitted'::text, 'submitted'::text, 'discovered'::text, 'crawled'::text, 'indexed'::text, 'excluded'::text, 'error'::text])))`
- Check `website_search_status_urls_check`: `CHECK ((urls >= 0))`

Policies:

- `pol_website_search_status_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_settings"></a>
### website_settings

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `delivery_enabled` | boolean | no | true |  |
| `delivery_fee` | numeric(14,2) | no | 0.00 |  |
| `min_order` | numeric(14,2) | no | 0.00 |  |
| `assistant_enabled` | boolean | no | true |  |
| `created_at` | timestamp with time zone | no | now() |  |
| `updated_at` | timestamp with time zone | no | now() |  |
| `pages` | jsonb | no | '{}'::jsonb |  |
| `opening_hours` | text | yes |  |  |
| `whatsapp` | text | yes |  |  |
| `hero_slides` | jsonb | no | '[]'::jsonb |  |
| `ad_cards` | jsonb | no | '[]'::jsonb |  |
| `home` | jsonb | yes |  |  |
| `navigation` | jsonb | yes |  |  |
| `seo` | jsonb | yes |  |  |
| `look` | jsonb | yes |  |  |
| `map_url` | text | yes |  |  |

Constraints:

- Check `website_settings_ad_cards_check`: `CHECK ((fn_valid_ad_cards(ad_cards) AND (pg_column_size(ad_cards) < 20000)))`
- Check `website_settings_delivery_fee_check`: `CHECK ((delivery_fee >= (0)::numeric))`
- Check `website_settings_hero_slides_check`: `CHECK ((fn_valid_hero_slides(hero_slides) AND (pg_column_size(hero_slides) < 20000)))`
- Check `website_settings_home_check`: `CHECK (fn_valid_home(home))`
- Check `website_settings_hours_check`: `CHECK ((((opening_hours IS NULL) OR (length(opening_hours) <= 500)) AND ((whatsapp IS NULL) OR (whatsapp ~ '^\+?[0-9 ]{7,20}$'::text))))`
- Check `website_settings_look_check`: `CHECK ((fn_valid_site_look(look) AND (pg_column_size(look) < 20000)))`
- Check `website_settings_map_url_check`: `CHECK (fn_valid_map_url(map_url))`
- Check `website_settings_min_order_check`: `CHECK ((min_order >= (0)::numeric))`
- Check `website_settings_navigation_check`: `CHECK (fn_valid_navigation(navigation))`
- Check `website_settings_page_text_check`: `CHECK (fn_valid_pages(pages)) NOT VALID`
- Check `website_settings_pages_check`: `CHECK (((jsonb_typeof(pages) = 'object'::text) AND (pg_column_size(pages) < 200000)))`
- Check `website_settings_seo_check`: `CHECK (fn_valid_seo(seo))`

Policies:

- `pol_website_settings_select` (SELECT, public)
- `pol_website_settings_write` (ALL, public)

Triggers: `trg_guard_maintenance`, `trg_website_settings_updated_at`, `trg_zz_plan_read_only`

<a id="t-website_slug_history"></a>
### website_slug_history

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `old_slug` | text | no |  |  |
| `new_slug` | text | yes |  |  |
| `changed_at` | timestamp with time zone | no | now() |  |
| `redirect_until` | timestamp with time zone | no | (now() + '90 days'::interval) |  |
| `changed_by` | uuid | yes |  |  |

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_versions"></a>
### website_versions

Row-level security: **on**. Table grants: none to anon or authenticated.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | uuid | no | gen_random_uuid() | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `number` | integer | no |  |  |
| `kind` | text | no |  |  |
| `note` | text | yes |  |  |
| `document` | jsonb | no |  |  |
| `created_by` | uuid | yes |  |  |
| `created_by_name` | text | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `website_versions_document_check`: `CHECK ((jsonb_typeof(document) = 'object'::text))`
- Check `website_versions_kind_check`: `CHECK ((kind = ANY (ARRAY['start'::text, 'publish'::text, 'rollback'::text])))`
- Check `website_versions_note_check`: `CHECK (((note IS NULL) OR (length(note) <= 200)))`
- Unique `website_versions_business_id_number_key`: `UNIQUE (business_id, number)`

Policies:

- `pol_website_versions_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`, `trg_zz_plan_read_only`

<a id="t-website_visit_daily"></a>
### website_visit_daily

Pages opened on a shop's website per day, by page kind and where the visitor came from (inside = browsing within the website). Totals only: nothing about the visitor.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `business_id` | uuid | no |  | PK, FK businesses(id) |
| `day` | date | no |  | PK |
| `page` | text | no |  | PK |
| `source` | text | no |  | PK |
| `views` | integer | no | 0 |  |

Constraints:

- Check `website_visit_daily_page_check`: `CHECK ((page = ANY (ARRAY['home'::text, 'shop'::text, 'product'::text, 'search'::text, 'cart'::text, 'checkout'::text, 'order'::text, 'account'::text, 'articles'::text, 'contact'::text, 'info'::text, `
- Check `website_visit_daily_source_check`: `CHECK ((source = ANY (ARRAY['direct'::text, 'search'::text, 'social'::text, 'site'::text, 'inside'::text])))`
- Check `website_visit_daily_views_check`: `CHECK ((views >= 0))`

Policies:

- `pol_website_visit_daily_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`

<a id="t-website_visit_history"></a>
### website_visit_history

Pages opened by website visitors who accepted statistics cookies: random visitor and visit ids only, kept 13 months.

Row-level security: **on**. Table grants: authenticated: SELECT.

| Column | Type | Null | Default | Key |
|---|---|---|---|---|
| `id` | bigint | no |  | PK |
| `business_id` | uuid | no |  | FK businesses(id) |
| `visitor_id` | uuid | no |  |  |
| `session_id` | uuid | no |  |  |
| `page` | text | no |  |  |
| `path` | text | yes |  |  |
| `source` | text | no |  |  |
| `landing` | boolean | no | false |  |
| `customer_user` | uuid | yes |  |  |
| `created_at` | timestamp with time zone | no | now() |  |

Constraints:

- Check `website_visit_history_page_check`: `CHECK ((page = ANY (ARRAY['home'::text, 'shop'::text, 'product'::text, 'search'::text, 'cart'::text, 'checkout'::text, 'order'::text, 'account'::text, 'articles'::text, 'contact'::text, 'info'::text, `
- Check `website_visit_history_path_check`: `CHECK (((path IS NULL) OR (length(path) <= 200)))`
- Check `website_visit_history_source_check`: `CHECK ((source = ANY (ARRAY['direct'::text, 'search'::text, 'social'::text, 'site'::text, 'inside'::text])))`

Policies:

- `pol_website_visit_history_select` (SELECT, authenticated)

Triggers: `trg_guard_maintenance`
