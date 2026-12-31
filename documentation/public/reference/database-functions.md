# Database functions reference

Generated 2026-12-31 from a database built from `supabase/migrations/`. Do not edit by hand.

Functions are called from the apps as `rpc` calls, from edge functions, or by scheduled jobs.
Who may call a function is set by `GRANT EXECUTE`.

| Group | Count | Who can call it |
|---|---|---|
| Callable without signing in (`anon`) | 149 | Anyone, including signed-out visitors. These are the website and sign-in functions; each checks its own inputs |
| Callable when signed in | 516 | Any signed-in user; the function or row-level security then checks the permission |
| Internal | 425 | Not callable by users: used by triggers, scheduled jobs and edge functions with the service key |

`Definer` means the function runs with its owner's rights (`SECURITY DEFINER`) and so must check permissions itself.

## Callable without signing in

| Function | Arguments | Returns | Definer |
|---|---|---|---|
| `acc_key_method` | p_key text | text | no |
| `acc_l` | p_lines jsonb, p_account uuid, p_amount numeric, p_party_type text, p_party_id text, p_party_name text, p_memo text | jsonb | no |
| `acc_money_key` | p_method text | text | no |
| `accept_invitation_with_token` | p_token text, p_auth_user_id uuid, p_name text, p_phone text | boolean | yes |
| `app_maintenance` |  | boolean | yes |
| `assert_business_member` | p_business_id uuid | void | yes |
| `backup_pinned_names` | p_key text | text[] | yes |
| `calculate_customer_tier` | points integer | customer_tier | no |
| `check_code` | p_code text | jsonb | yes |
| `check_owner_exists` |  | boolean | yes |
| `check_promo_code` | p_slug text, p_code text, p_subtotal numeric | jsonb | yes |
| `check_request_session` |  | void | yes |
| `export_company_tables_excluded` |  | text[] | no |
| `export_secret_column_pattern` |  | text | no |
| `find_order_status` | p_slug text, p_number text, p_phone text | jsonb | yes |
| `fn_ai_provider_ok` | p_provider text | boolean | no |
| `fn_ai_today` |  | date | no |
| `fn_audit_actor_name` |  | text | yes |
| `fn_branch_display_name` | p_company text, p_place text, p_own text, p_addon boolean | text | no |
| `fn_can_write_storage_folder` | p_folder text | boolean | yes |
| `fn_capitalize_words` | p_text text | text | no |
| `fn_clean_name` | p text | text | no |
| `fn_company_delete_at` | p_at timestamp with time zone | timestamp with time zone | no |
| `fn_company_purging` |  | boolean | no |
| `fn_convert_qty` | p_qty numeric, p_from text, p_to text | numeric | no |
| `fn_email_key` | p_email text | text | no |
| `fn_is_top_role` | p_role text | boolean | no |
| `fn_kra_month` | p_at timestamp with time zone | date | no |
| `fn_kra_type_for_rate` | p_product_id uuid, p_rate numeric | text | no |
| `fn_ksh` | p numeric | text | no |
| `fn_level_rank` | p_level text | integer | no |
| `fn_line_pieces` | p_quantity numeric, p_pack_size numeric | numeric | no |
| `fn_look_choices_ok` | p_obj jsonb, p_allowed jsonb | boolean | no |
| `fn_maintenance_exempt_tables` |  | text[] | no |
| `fn_money_text` | p numeric | text | no |
| `fn_new_order_code` |  | text | no |
| `fn_notification_catalog` |  | TABLE(category text, types text[], permissions text[], locked boolean) | no |
| `fn_notification_default_level` | p_type text | text | no |
| `fn_notification_type_rings` | p_type text | boolean | no |
| `fn_phone_key` | p_phone text | text | no |
| `fn_plan_read_only_message` | p_status text | text | no |
| `fn_platform_attempt_window` | p_channel text | interval | no |
| `fn_platform_income_account` | p_kind text | text | no |
| `fn_platform_receipt_number` | p_id uuid | text | no |
| `fn_platform_today` |  | date | no |
| `fn_platform_what` | p platform_payments | text | no |
| `fn_promo_counts` | p_status text, p_expires timestamp with time zone | boolean | no |
| `fn_promo_fail` | p_reason text, p_hint text | jsonb | no |
| `fn_promo_norm_code` | p text | text | no |
| `fn_promo_when` | p timestamp with time zone | text | no |
| `fn_purchase_ref` | p purchases | text | no |
| `fn_qty` | p numeric | text | no |
| `fn_qty` | p numeric, p_unit text | text | no |
| `fn_qty_text` | p numeric | text | no |
| `fn_readable_ids` | p_text text | text | no |
| `fn_receipt_number` | p_id uuid | text | no |
| `fn_regular_order_week_ok` | p_starts_on date, p_every_weeks integer, p_day date | boolean | no |
| `fn_request_is_person` |  | boolean | no |
| `fn_restore_skipped` | p_column text | boolean | no |
| `fn_review_display_name` | p_name text | text | no |
| `fn_rider_key` | p_rider_id uuid, p_name text | text | no |
| `fn_ringing_alert_target` | p_type text, p_title text, p_direct boolean | text | no |
| `fn_sale_points` | p_final_total numeric, p_delivery_fee numeric, p_method payment_method, p_wallet_applied numeric | integer | no |
| `fn_sale_unit_price` | p_price numeric, p_type text, p_includes boolean, p_vat_on boolean | numeric | no |
| `fn_short_id` | p_id uuid | text | no |
| `fn_short_name` | p text | text | no |
| `fn_split_person_name` | p_name text, p_whole boolean | text[] | no |
| `fn_staff_limit_message` | r jsonb | text | no |
| `fn_still_on_due` | p_start timestamp with time zone, p_confirmed timestamp with time zone | timestamp with time zone | no |
| `fn_storage_folder_permission` | p_folder text, VARIADIC p_permissions text[] | boolean | yes |
| `fn_strip_company` | p_name text, p_company text | text | no |
| `fn_tidy_payment_ref` | p_ref text | text | no |
| `fn_undo_permissions` | p_table text | text[] | no |
| `fn_undo_protected` | p_column text | boolean | no |
| `fn_unit_info` | p_unit text, OUT unit_key text, OUT kind text, OUT factor numeric | record | no |
| `fn_unpaid_delete_on` | p_created timestamp with time zone | date | no |
| `fn_valid_ad_cards` | p_cards jsonb | boolean | no |
| `fn_valid_hero_slides` | p_slides jsonb | boolean | no |
| `fn_valid_home` | p jsonb | boolean | no |
| `fn_valid_link` | p text | boolean | no |
| `fn_valid_map_url` | p text | boolean | no |
| `fn_valid_navigation` | p jsonb | boolean | no |
| `fn_valid_pages` | p jsonb | boolean | no |
| `fn_valid_seo` | p jsonb | boolean | no |
| `fn_valid_site_look` | p jsonb | boolean | no |
| `fn_vat_rate` | p_type text | numeric | no |
| `fn_website_brand_shape` | p jsonb | jsonb | no |
| `fn_week_text` | p_qty numeric[], p_unit text | text | no |
| `gen_random_bytes` | how_many integer | bytea | yes |
| `get_platform_site` |  | jsonb | yes |
| `get_preview_campaigns` | p_slug text, p_secret text | jsonb | yes |
| `get_preview_storefront` | p_slug text, p_secret text | jsonb | yes |
| `get_product_availability` | p_slug text, p_ids uuid[] | jsonb | yes |
| `get_product_ideas` | p_slug text | jsonb | yes |
| `get_public_campaigns` | p_slug text | jsonb | yes |
| `get_public_directory` |  | jsonb | yes |
| `get_public_plans` |  | jsonb | yes |
| `get_public_storefront` | p_slug text | jsonb | yes |
| `get_user_business_ids` |  | uuid[] | yes |
| `gin_extract_query_trgm` | text, internal, smallint, internal, internal, internal, internal | internal | no |
| `gin_extract_value_trgm` | text, internal | internal | no |
| `gin_trgm_consistent` | internal, smallint, text, integer, internal, internal, internal, internal | boolean | no |
| `gin_trgm_triconsistent` | internal, smallint, text, integer, internal, internal, internal | "char" | no |
| `gtrgm_compress` | internal | internal | no |
| `gtrgm_consistent` | internal, text, smallint, oid, internal | boolean | no |
| `gtrgm_decompress` | internal | internal | no |
| `gtrgm_distance` | internal, text, smallint, oid, internal | double precision | no |
| `gtrgm_in` | cstring | gtrgm | no |
| `gtrgm_options` | internal | void | no |
| `gtrgm_out` | gtrgm | cstring | no |
| `gtrgm_penalty` | internal, internal, internal | internal | no |
| `gtrgm_picksplit` | internal, internal | internal | no |
| `gtrgm_same` | gtrgm, gtrgm, internal | internal | no |
| `gtrgm_union` | internal, internal | gtrgm | no |
| `is_owner_or_admin` | p_business_id uuid | boolean | yes |
| `maintenance_state` | p_business_id uuid | jsonb | yes |
| `order_status_by_token` | p_slug text, p_token text | jsonb | yes |
| `record_backup_run` | p_key text, p_run jsonb | void | yes |
| `record_website_view` | p_slug text, p_page text, p_source text, p_landing boolean | boolean | yes |
| `record_website_visit` | p_slug text, p_page text, p_source text, p_landing boolean, p_visitor uuid, p_session uuid, p_path text, p_consent boolean | boolean | yes |
| `report_crash` | p_fingerprint text, p_message text, p_stack text, p_screen text, p_platform text, p_app_version text | void | yes |
| `resolve_website_host` | p_host text | jsonb | yes |
| `sd_terms_days` | p_terms text | integer | no |
| `sd_today` |  | date | no |
| `session_is_live` |  | boolean | yes |
| `set_limit` | real | real | no |
| `shop_maintenance_state` | p_slug text | jsonb | yes |
| `show_limit` |  | real | no |
| `show_trgm` | text | text[] | no |
| `similarity` | text, text | real | no |
| `similarity_dist` | text, text | real | no |
| `similarity_op` | text, text | boolean | no |
| `strict_word_similarity` | text, text | real | no |
| `strict_word_similarity_commutator_op` | text, text | boolean | no |
| `strict_word_similarity_dist_commutator_op` | text, text | real | no |
| `strict_word_similarity_dist_op` | text, text | real | no |
| `strict_word_similarity_op` | text, text | boolean | no |
| `submit_website_feedback` | p_slug text, p_name text, p_contact text, p_rating integer, p_comment text, p_type text, p_product_id uuid | boolean | yes |
| `track_ad_events` | p_slug text, p_visit text, p_events jsonb | integer | yes |
| `uuid_generate_v4` |  | uuid | yes |
| `vat_allowed` | p_business_id uuid | boolean | yes |
| `website_accepts_airtel` | p_slug text | boolean | yes |
| `website_accepts_cards` | p_slug text | boolean | yes |
| `website_accepts_mpesa` | p_slug text | boolean | yes |
| `word_similarity` | text, text | real | no |
| `word_similarity_commutator_op` | text, text | boolean | no |
| `word_similarity_dist_commutator_op` | text, text | real | no |
| `word_similarity_dist_op` | text, text | real | no |
| `word_similarity_op` | text, text | boolean | no |

## Callable when signed in

| Function | Arguments | Returns | Definer |
|---|---|---|---|
| `acc_checks` | p_business_id uuid | jsonb | yes |
| `acc_delete_account` | p_id uuid | void | yes |
| `acc_delete_entry` | p_entry_id uuid | void | yes |
| `acc_errors` | p_business_id uuid | jsonb | yes |
| `acc_journal` | p_business_id uuid, p_start date, p_end date, p_search text, p_kind text, p_limit integer, p_offset integer | jsonb | yes |
| `acc_ledger` | p_account_id uuid, p_start date, p_end date, p_limit integer | jsonb | yes |
| `acc_match_stock` | p_business_id uuid, p_note text | jsonb | yes |
| `acc_payables` | p_business_id uuid | jsonb | yes |
| `acc_rebuild_chunk` | p_business_id uuid, p_type text, p_offset integer, p_limit integer | integer | yes |
| `acc_rebuild_start` | p_business_id uuid | jsonb | yes |
| `acc_receivables` | p_business_id uuid | jsonb | yes |
| `acc_reconcile_money` | p_business_id uuid, p_account_id uuid, p_actual numeric, p_note text | jsonb | yes |
| `acc_report` | p_business_id uuid, p_start date, p_end date | jsonb | yes |
| `acc_retry_errors` | p_business_id uuid | jsonb | yes |
| `acc_reverse_entry` | p_entry_id uuid, p_date date | uuid | yes |
| `acc_save_account` | p_business_id uuid, p_id uuid, p_code text, p_name text, p_type text, p_description text, p_active boolean | uuid | yes |
| `acc_save_entry` | p_business_id uuid, p_date date, p_memo text, p_lines jsonb, p_entry_id uuid | uuid | yes |
| `acc_set_lock_date` | p_business_id uuid, p_date date | void | yes |
| `acc_vat` | p_business_id uuid, p_start date, p_end date | jsonb | yes |
| `accept_alert` | p_notification_id uuid | jsonb | yes |
| `accept_my_invitation` | p_invite_id uuid | uuid | yes |
| `accept_schedule_occurrence` | p_schedule_id uuid, p_date date, p_time text | jsonb | yes |
| `accept_transfer_request` | p_transfer_id uuid, p_items jsonb | jsonb | yes |
| `account_email_verified` | p_auth_user_id uuid | boolean | yes |
| `addon_open_work` | p_business_id uuid, p_modules text[], p_company boolean | jsonb | yes |
| `adjust_customer_debt` | p_business_id uuid, p_customer_id uuid, p_amount numeric, p_operation text, p_recorded_by text, p_note text, p_reference_id text | jsonb | yes |
| `adjust_stock_bulk` | p_adjustments jsonb, p_employee_id uuid, p_staff_name text | void | yes |
| `adjust_stock_manually` | p_product_id uuid, p_employee_id uuid, p_staff_name text, p_adj_type inventory_adjustment_type, p_quantity numeric, p_reason text | void | yes |
| `allocate_till_payment` | p_till_payment_id uuid, p_sale_id uuid, p_amount numeric, p_handled_by text | jsonb | yes |
| `approve_purchase` | p_id uuid, p_note text | void | yes |
| `approve_stock_transfer` | p_transfer_id uuid | jsonb | yes |
| `approve_supplier_bill` | p_id uuid, p_note text | void | yes |
| `ask_supplier_for_stock` | p_product_id uuid, p_quantity numeric, p_needed_by date, p_note text, p_supplier_id uuid | jsonb | yes |
| `ask_supplier_prices` | p_purchase_id uuid, p_supplier_ids uuid[], p_via text | integer | yes |
| `assert_permission` | p_business_id uuid, VARIADIC p_permissions text[] | void | yes |
| `assert_supplier` | p_business_id uuid, p_code text | uuid | yes |
| `assign_payment_to_customer` | p_payment_id uuid, p_customer_id uuid, p_by text | uuid | yes |
| `attach_card_payment_to_sale` | p_card_payment_id uuid, p_transaction_id uuid | void | yes |
| `attach_sale_to_customer` | p_transaction_id uuid, p_customer_id uuid | jsonb | yes |
| `business_email_handle_available` | p_handle text | boolean | yes |
| `business_email_info` | p_business_id uuid | jsonb | yes |
| `business_email_receiving_start` | p_business_id uuid | text | yes |
| `business_email_set_handle` | p_business_id uuid, p_handle text | text | yes |
| `business_name_available` | p_name text | boolean | yes |
| `business_set_timezone` | p_business_id uuid, p_timezone text | void | yes |
| `buying_limit_roles` | p_business_id uuid | jsonb | yes |
| `buying_overview` | p_business_id uuid | jsonb | yes |
| `can_create_business` |  | boolean | yes |
| `can_download_test_app` |  | boolean | yes |
| `cancel_join_request` | p_request_id uuid | void | yes |
| `cancel_my_order` | p_order_id uuid | void | yes |
| `cancel_sale_code_approval` | p_id uuid | void | yes |
| `cancel_sales_delivery` | p_id uuid, p_reason text | void | yes |
| `cancel_sales_order` | p_id uuid, p_reason text | void | yes |
| `cancel_signup_request` | p_request_id uuid | void | yes |
| `cancel_stock_alert` | p_product_id uuid | void | yes |
| `cancel_stock_transfer` | p_transfer_id uuid, p_reason text | void | yes |
| `cancel_supplier_stock_request` | p_request_id uuid | void | yes |
| `change_product_unit` | p_product_id uuid, p_unit text | jsonb | yes |
| `choose_supplier_quote` | p_quote_id uuid | text | yes |
| `claim_guest_orders` | p_slug text, p_tokens text[] | integer | yes |
| `claim_platform_admin` | p_name text | boolean | yes |
| `close_branch` | p_id uuid | void | yes |
| `close_purchase` | p_id uuid, p_reason text | void | yes |
| `complete_refund` | p_credit_note_id uuid, p_method text, p_reference text, p_note text | jsonb | yes |
| `confirm_still_on_shift` | p_shift_id uuid | void | yes |
| `create_business_with_owner` | p_name text, p_type text, p_country text, p_currency text, p_logo_url text, p_description text, p_address text, p_plan_code text, p_new_company boolean, p_tenan | uuid | yes |
| `create_company_for_checkout` | p_plan_code text, p_billing_cycle text, p_addons text[], p_name text, p_type text, p_country text, p_currency text | jsonb | yes |
| `create_credit_note` | p_business_id uuid, p_doc jsonb | uuid | yes |
| `create_customer_account` | p_slug text, p_name text, p_phone text, p_first_name text, p_last_name text | uuid | yes |
| `create_invitation` | p_business_id uuid, p_name text, p_email text, p_phone text, p_role text, p_message text, p_first_name text, p_last_name text | jsonb | yes |
| `create_join_code` | p_business_id uuid, p_days integer | jsonb | yes |
| `create_suggested_purchases` | p_business_id uuid, p_lines jsonb | jsonb | yes |
| `create_supplier_bill` | p_business_id uuid, p_doc jsonb | jsonb | yes |
| `create_supplier_return` | p_business_id uuid, p_doc jsonb | jsonb | yes |
| `customer_data_export` | p_customer_id uuid | jsonb | yes |
| `customer_open_invoices` | p_customer_id uuid | jsonb | yes |
| `customer_purchase_stats` | p_business_id uuid | TABLE(customer_id uuid, last_purchase_at timestamp with time zone, purchases int | no |
| `customer_referral` | p_customer_id uuid | jsonb | yes |
| `decide_join_request` | p_request_id uuid, p_approve boolean, p_role text | void | yes |
| `decide_referral` | p_referral_id uuid, p_approve boolean, p_reason text | void | yes |
| `decide_regular_order` | p_business_id uuid, p_id uuid, p_approve boolean, p_note text | void | yes |
| `decide_sale_code_approval` | p_id uuid, p_approve boolean | text | yes |
| `decline_transfer_request` | p_transfer_id uuid, p_reason text | void | yes |
| `delete_impact` | p_kind text, p_id uuid, p_business_id uuid | jsonb | yes |
| `delete_invoice` | p_invoice_id uuid | void | yes |
| `delete_log_entries` | p_business_id uuid, p_log text, p_ids uuid[], p_before timestamp with time zone | integer | yes |
| `delete_my_notifications` | p_ids uuid[] | integer | yes |
| `delete_petty_cash_category` | p_business_id uuid, p_id uuid | void | yes |
| `delete_quote` | p_id uuid | void | yes |
| `deliver_regular_orders` | p_business_id uuid, p_customer_id uuid, p_day date, p_lines jsonb, p_payment_method text, p_rider_name text, p_rider_pay numeric, p_reference_id text, p_note te | uuid | yes |
| `deliver_sales_order` | p_order_id uuid, p_lines jsonb, p_note text | uuid | yes |
| `discard_sale_sync_issue` | p_business_id uuid, p_reference_id text, p_reason text | void | yes |
| `dish_shortages` | p_business_id uuid | jsonb | yes |
| `dismiss_duplicate_customers` | p_business_id uuid, p_customer_ids uuid[] | void | yes |
| `email_admin_discard_template_draft` | p_business_id uuid, p_kind text | void | yes |
| `email_admin_get_template_draft` | p_business_id uuid, p_kind text | jsonb | yes |
| `email_admin_logs` | p_business_id uuid, p_search text, p_status text, p_kind text, p_before timestamp with time zone, p_limit integer | jsonb | yes |
| `email_admin_overview` | p_business_id uuid | jsonb | yes |
| `email_admin_reset_template` | p_business_id uuid, p_kind text | void | yes |
| `email_admin_retry` | p_id uuid | void | yes |
| `email_admin_save_automation` | p_business_id uuid, p_kind text, p_enabled boolean, p_delay_minutes integer, p_cooldown_hours integer, p_roles text[] | void | yes |
| `email_admin_save_settings` | p_business_id uuid, p_settings jsonb | void | yes |
| `email_admin_save_template` | p_business_id uuid, p_kind text, p_fields jsonb | void | yes |
| `email_admin_save_template_draft` | p_business_id uuid, p_kind text, p_fields jsonb | void | yes |
| `email_admin_settings` | p_business_id uuid | jsonb | yes |
| `email_broadcast_cancel` | p_id uuid | void | yes |
| `email_broadcast_check` | p_id uuid, p_send_at timestamp with time zone | jsonb | yes |
| `email_broadcast_delete` | p_id uuid | void | yes |
| `email_broadcast_get` | p_id uuid | jsonb | yes |
| `email_broadcast_list` | p_business_id uuid | jsonb | yes |
| `email_broadcast_people` | p_business_id uuid, p_audience jsonb | jsonb | yes |
| `email_broadcast_save` | p_id uuid, p_business_id uuid, p_fields jsonb, p_status text | uuid | yes |
| `email_broadcast_send` | p_id uuid, p_send_at timestamp with time zone | jsonb | yes |
| `email_domain_remove` | p_business_id uuid | text | yes |
| `email_domain_start` | p_business_id uuid, p_domain text | jsonb | yes |
| `email_inbox_domains` |  | text[] | yes |
| `email_inbox_mark_unread` | p_thread_id uuid | void | yes |
| `email_inbox_overview` | p_business_id uuid | jsonb | yes |
| `email_inbox_reply` | p_thread_id uuid, p_body text | jsonb | yes |
| `email_inbox_save_mailbox` | p_business_id uuid, p_mailbox text, p_roles text[] | void | yes |
| `email_inbox_save_settings` | p_business_id uuid, p_inbox_replies boolean | void | yes |
| `email_inbox_set_domain` | p_domain text | void | yes |
| `email_inbox_set_domains` | p_domains text[] | void | yes |
| `email_inbox_set_status` | p_thread_id uuid, p_status text | void | yes |
| `email_inbox_thread` | p_thread_id uuid | jsonb | yes |
| `email_inbox_threads` | p_business_id uuid, p_mailbox text, p_filter text, p_search text, p_before timestamp with time zone, p_limit integer | jsonb | yes |
| `email_inbox_unfiled_list` |  | SETOF email_inbox_unfiled | yes |
| `email_inbox_unread_count` | p_business_id uuid | integer | yes |
| `end_referral_campaign` | p_id uuid | void | yes |
| `erase_customer` | p_customer_id uuid | jsonb | yes |
| `fail_refund` | p_credit_note_id uuid, p_reason text | void | yes |
| `find_duplicate_customers` | p_business_id uuid | jsonb | yes |
| `flag_till_payment` | p_till_payment_id uuid, p_status text, p_note text, p_handled_by text | void | yes |
| `fn_assert_product_removable` | p_product_id uuid | void | yes |
| `fn_branch_addon_active` | p_business_id uuid, p_addon text | boolean | yes |
| `fn_branch_name_facts` | p_tenant uuid, p_self uuid, p_place text | jsonb | yes |
| `fn_business_name_key` | p_name text | text | no |
| `fn_can_edit_role_permissions` | p_business_id uuid, p_role text | boolean | yes |
| `fn_can_see_notification` | p_business_id uuid, p_user_id uuid, p_role text, p_type text, p_created_at timestamp with time zone | boolean | yes |
| `fn_cancel_production_batch` | p_batch_id uuid, p_staff_name text, p_return_items jsonb | jsonb | yes |
| `fn_check_sale_totals` | p_total numeric, p_discount numeric, p_tax numeric, p_final numeric, p_fee numeric, p_items jsonb | void | no |
| `fn_complete_production_batch` | p_batch_id uuid, p_staff_name text | jsonb | yes |
| `fn_complete_production_batch` | p_batch_id uuid, p_staff_name text, p_actual numeric | jsonb | yes |
| `fn_create_production_batch` | p_business_id uuid, p_bom_id uuid, p_recipe_name text, p_quantity_produced numeric, p_unit text, p_status text, p_staff_name text, p_date timestamp with time zo | jsonb | yes |
| `fn_email_file_readable` | p_path text | boolean | yes |
| `fn_email_handle_valid` | p text | text | yes |
| `fn_email_mailbox_access` | p_business_id uuid, p_mailbox text, p_reply boolean | boolean | yes |
| `fn_email_my_mailboxes` | p_business_id uuid | text[] | yes |
| `fn_email_thread_for` | p_thread_id uuid, p_reply boolean | email_threads | yes |
| `fn_hex_luminance` | p_hex text | numeric | no |
| `fn_last_paid_day` | p_end timestamp with time zone | date | no |
| `fn_limit_roles` |  | text[] | no |
| `fn_maintenance_any` |  | boolean | yes |
| `fn_maintenance_mode` | p_tenant uuid | text | yes |
| `fn_maintenance_now` | p_tenant uuid | maintenance_windows | yes |
| `fn_make_ref` | p_prefix text, p_no bigint, p_at timestamp with time zone | text | no |
| `fn_my_role` | p_business_id uuid | text | yes |
| `fn_my_supplier_id` | p_business_id uuid | uuid | yes |
| `fn_normalize_ke_phone` | p_phone text | text | no |
| `fn_normalize_phone` | p_phone text | text | no |
| `fn_platform_fee` | p_channel text, p_price numeric | numeric | no |
| `fn_platform_is_owner` | p_tenant_id uuid | boolean | yes |
| `fn_platform_my_charge` | p_charge_id uuid | boolean | yes |
| `fn_point_value` | p_business_id uuid, p_tier customer_tier | numeric | yes |
| `fn_points_on` | p_business_id uuid | boolean | yes |
| `fn_pricing_check` | p_margin numeric | jsonb | no |
| `fn_role_is_full` | p_business_id uuid, p_role text | boolean | yes |
| `fn_sale_has_saved_lines` | p_transaction_id uuid | boolean | yes |
| `fn_staff_can_see_account` | p_account_id uuid | boolean | yes |
| `fn_storage_quota_ok` | p_folder text | boolean | yes |
| `fn_support_permissions` |  | text[] | no |
| `fn_valid_opening_hours` | p jsonb | boolean | no |
| `fn_valid_social_links` | p jsonb | boolean | no |
| `fn_website_fonts` |  | text[] | no |
| `fn_website_look_seed` | p_business_id uuid | integer | no |
| `get_ai_usage` | p_business_id uuid | jsonb | yes |
| `get_branch_naming` | p_business_id uuid | jsonb | yes |
| `get_business_dashboard_metrics` | p_business_id uuid, p_start_date timestamp with time zone, p_end_date timestamp with time zone | json | yes |
| `get_business_payments` | p_business_id uuid, p_limit integer, p_offset integer | TABLE(id uuid, reference_code text, amount numeric, method text, sender_name tex | yes |
| `get_delivery_board` | p_business_id uuid | jsonb | yes |
| `get_delivery_requests` | p_business_id uuid | jsonb | yes |
| `get_finance_report` | p_business_id uuid, p_start timestamp with time zone, p_end timestamp with time zone | jsonb | yes |
| `get_join_code` | p_business_id uuid | jsonb | yes |
| `get_member_branches` | p_business_id uuid, p_user_id uuid | jsonb | yes |
| `get_money_assets` | p_business_id uuid | TABLE(method text, balance numeric, last_payment_at timestamp with time zone) | yes |
| `get_my_alarms` |  | TABLE(id uuid, business_id uuid, title text, notes text, date date, start_time t | yes |
| `get_my_contact_preferences` |  | jsonb | yes |
| `get_my_deliveries` | p_business_id uuid | jsonb | yes |
| `get_my_notification_settings` | p_business_id uuid | jsonb | yes |
| `get_my_regular_orders` |  | jsonb | yes |
| `get_my_rewards` |  | jsonb | yes |
| `get_my_ringing_alerts` | p_business_id uuid | TABLE(id uuid, title text, message text, type text, action_target text, created_ | yes |
| `get_plan_page_settings` |  | jsonb | yes |
| `get_plan_usage` | p_business_id uuid | jsonb | yes |
| `get_problem_reports` | p_business_id uuid, p_status text | jsonb | yes |
| `get_regular_order_history` | p_business_id uuid, p_order_id uuid | jsonb | yes |
| `get_regular_orders` | p_business_id uuid, p_from date, p_to date, p_customer_id uuid | jsonb | yes |
| `get_stock_losses` | p_business_id uuid | jsonb | yes |
| `get_team` | p_business_id uuid | jsonb | yes |
| `global_search` | p_business_id uuid, p_query text, p_limit integer | jsonb | no |
| `group_deliveries` | p_business_id uuid, p_items jsonb, p_rider_pay numeric, p_label text | uuid | yes |
| `handle_till_payment` | p_till_payment_id uuid, p_action text, p_customer_id uuid, p_note text, p_handled_by text | uuid | yes |
| `has_permission` | p_business_id uuid, VARIADIC p_permissions text[] | boolean | yes |
| `invite_supplier_user` | p_supplier_id uuid, p_name text, p_email text, p_phone text, p_first_name text, p_last_name text | jsonb | yes |
| `invoice_ageing` | p_business_id uuid | jsonb | yes |
| `invoice_sales_order` | p_order_id uuid, p_lines jsonb, p_issue_date date, p_terms_days integer, p_notes text | uuid | yes |
| `is_my_employee` | p_employee_id uuid | boolean | yes |
| `is_platform_admin` | p_auth_user_id uuid | boolean | yes |
| `is_system_creator` | p_auth_user_id uuid | boolean | yes |
| `issue_invoice` | p_business_id uuid, p_customer_id uuid, p_prefix text, p_issued_at date, p_due_at date, p_balance_due numeric, p_document jsonb, p_created_by text | TABLE(id uuid, number integer, invoice_no text) | yes |
| `kra_month_totals` | p_business_id uuid, p_month date | jsonb | yes |
| `kra_reopen_month` | p_business_id uuid, p_month date, p_reason text | void | yes |
| `kra_save_tax_profile` | p_business_id uuid, p_vat_registered boolean, p_kra_pin text, p_tot_rate numeric | void | yes |
| `kra_submit_month` | p_business_id uuid, p_month date, p_file_path text | jsonb | yes |
| `leave_business` | p_business_id uuid | void | yes |
| `link_till_payment_to_sale` | p_till_payment_id uuid, p_sale_id uuid, p_handled_by text | void | yes |
| `link_till_points` | p_redemption_id uuid, p_transaction_id uuid | void | yes |
| `list_petty_cash` | p_business_id uuid, p_start timestamp with time zone, p_end timestamp with time zone | TABLE(id uuid, date timestamp with time zone, category text, description text, a | yes |
| `list_rider_pay` | p_business_id uuid, p_start timestamp with time zone | jsonb | yes |
| `list_rider_pay_owed` | p_business_id uuid, p_start timestamp with time zone | jsonb | yes |
| `list_stock_transfer_lines` | p_business_id uuid, p_from timestamp with time zone, p_to timestamp with time zone | jsonb | yes |
| `list_stock_transfers` | p_business_id uuid, p_limit integer | jsonb | yes |
| `list_transfer_branches` | p_business_id uuid | TABLE(id uuid, name text, address text) | yes |
| `log_sizes` | p_business_id uuid | TABLE(log text, row_count bigint, oldest timestamp with time zone) | yes |
| `mark_my_messages_read` |  | void | yes |
| `mark_quote_sold` | p_id uuid, p_transaction_id uuid | void | yes |
| `marketing_campaign_action` | p_campaign_id uuid, p_action text, p_note text | text | yes |
| `marketing_campaign_duplicate` | p_campaign_id uuid | uuid | yes |
| `marketing_campaign_report` | p_campaign_id uuid | jsonb | yes |
| `marketing_campaign_save` | p_business_id uuid, p_campaign jsonb, p_base_revision integer | uuid | yes |
| `marketing_creative_remove` | p_creative_id uuid | void | yes |
| `marketing_creative_save` | p_campaign_id uuid, p_creative jsonb | uuid | yes |
| `marketing_overview` | p_business_id uuid, p_days integer | jsonb | yes |
| `marketing_placement_save` | p_business_id uuid, p_placement text, p_settings jsonb | void | yes |
| `marketing_preview_link` | p_campaign_id uuid | jsonb | yes |
| `merge_customers` | p_keep_id uuid, p_merge_id uuid, p_name text, p_phone text, p_email text, p_first_name text, p_last_name text | jsonb | yes |
| `merge_saved_items` | p_product_ids uuid[] | uuid[] | yes |
| `money_reconciliation` | p_business_id uuid | jsonb | yes |
| `move_from_ingredients` | p_ingredient_id uuid, p_qty numeric | jsonb | yes |
| `move_to_ingredients` | p_product_id uuid, p_qty numeric | jsonb | yes |
| `my_cart` |  | jsonb | yes |
| `my_email_optouts` |  | text[] | yes |
| `my_permissions` | p_business_id uuid | TABLE(member_role text, full_access boolean, codes text[]) | yes |
| `my_plan_request` | p_business_id uuid | jsonb | yes |
| `my_platform_attempt` | p_reference text | jsonb | yes |
| `my_platform_charges` | p_tenant_id uuid | jsonb | yes |
| `my_referral` | p_slug text | jsonb | yes |
| `my_saved_items` |  | uuid[] | yes |
| `my_shop_access` | p_slug text | jsonb | yes |
| `my_shops` |  | jsonb | yes |
| `my_signup_state` |  | jsonb | yes |
| `my_stock_alerts` |  | uuid[] | yes |
| `my_storage_usage` | p_business_id uuid | jsonb | yes |
| `my_subscription` | p_tenant_id uuid | jsonb | yes |
| `my_workspaces` |  | jsonb | yes |
| `open_workspace` | p_business_id uuid | jsonb | yes |
| `owner_cancel_subscription` | p_tenant_id uuid, p_reason text | jsonb | yes |
| `owner_payment_receipt` | p_payment_id uuid | jsonb | yes |
| `owner_payments` | p_tenant_id uuid | jsonb | yes |
| `owner_quote_change` | p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] | jsonb | yes |
| `owner_quote_renewal` | p_tenant_id uuid, p_units integer, p_addons text[] | jsonb | yes |
| `owner_relink_card` | p_tenant_id uuid | void | yes |
| `owner_remove_card` | p_tenant_id uuid | text | yes |
| `owner_schedule_change` | p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] | jsonb | yes |
| `owner_set_auto_renew` | p_tenant_id uuid, p_on boolean | jsonb | yes |
| `owner_start_charge` | p_tenant_id uuid, p_kind text, p_units integer, p_module text, p_business_id uuid | uuid | yes |
| `owner_start_renewal` | p_tenant_id uuid, p_units integer, p_addons text[] | jsonb | yes |
| `owner_undo_change` | p_tenant_id uuid | jsonb | yes |
| `owner_unlink_card` | p_tenant_id uuid | void | yes |
| `pause_regular_orders` | p_business_id uuid, p_order_ids uuid[], p_mode text, p_from date, p_to date, p_dates date[], p_days integer, p_reason text, p_message text | jsonb | yes |
| `pay_rider` | p_business_id uuid, p_rider_key text, p_items jsonb, p_from text, p_method text, p_note text, p_reference_id text | jsonb | yes |
| `place_online_order` | p_items jsonb, p_fulfilment text, p_address text, p_notes text, p_zone_id uuid, p_points integer, p_promo_code text | uuid | yes |
| `place_online_order_at` | p_slug text, p_items jsonb, p_fulfilment text, p_address text, p_notes text, p_zone_id uuid, p_points integer, p_promo_code text | uuid | yes |
| `place_purchase_order` | p_id uuid | text | yes |
| `platform_admin_add` | p_email text | text | yes |
| `platform_admin_claim` |  | boolean | no |
| `platform_admin_claimable` |  | boolean | yes |
| `platform_admin_invite_cancel` | p_email text | void | yes |
| `platform_admin_invite_mine` |  | jsonb | yes |
| `platform_admin_invite_respond` | p_accept boolean | boolean | yes |
| `platform_admin_remove` | p_auth_user_id uuid | void | yes |
| `platform_admin_set_manage` | p_auth_user_id uuid, p_allow boolean | void | yes |
| `platform_admins_list` |  | jsonb | yes |
| `platform_ai_settings_get` |  | jsonb | yes |
| `platform_ai_usage_today` |  | jsonb | yes |
| `platform_approve_payment` | p_payment_id uuid, p_note text | jsonb | yes |
| `platform_archive_company` | p_tenant_id uuid, p_reason text, p_confirm_name text | jsonb | yes |
| `platform_backup_restore_cancel` | p_id uuid | void | yes |
| `platform_backup_restore_request` | p_name text, p_confirm text, p_preview boolean | jsonb | yes |
| `platform_backups_list` | p_limit integer | jsonb | yes |
| `platform_backups_overview` |  | jsonb | yes |
| `platform_billing` |  | jsonb | yes |
| `platform_cancel_action` | p_tenant_id uuid | void | yes |
| `platform_cancel_charge` | p_charge_id uuid | void | yes |
| `platform_change_plan` | p_tenant_id uuid, p_plan_code text, p_cycle text, p_agreed_price numeric, p_agreed_note text | jsonb | yes |
| `platform_company_ai` | p_tenant_id uuid | jsonb | yes |
| `platform_decide_module_request` | p_id uuid, p_approve boolean, p_payment_id uuid, p_note text | boolean | yes |
| `platform_decide_signup` | p_request_id uuid, p_approve boolean, p_note text | void | yes |
| `platform_email_unsuppress` | p_email text | void | yes |
| `platform_extend_trial` | p_tenant_id uuid, p_days integer | jsonb | yes |
| `platform_fee_rates_list` |  | jsonb | yes |
| `platform_home_stats` | p_months integer | jsonb | yes |
| `platform_ledger` |  | jsonb | yes |
| `platform_link_payment` | p_payment_id uuid, p_tenant_id uuid, p_kind text, p_charge_id uuid | void | yes |
| `platform_maintenance_cancel` | p_id uuid | void | yes |
| `platform_maintenance_end` | p_id uuid | void | yes |
| `platform_maintenance_extend` | p_id uuid, p_minutes integer | void | yes |
| `platform_maintenance_list` |  | jsonb | yes |
| `platform_maintenance_schedule` | p_scope text, p_tenant_id uuid, p_starts_at timestamp with time zone, p_minutes integer, p_reason text, p_emergency_reason text | uuid | yes |
| `platform_maintenance_start` | p_id uuid | void | yes |
| `platform_my_profile_save` | p_name text, p_phone text, p_avatar text, p_first_name text, p_last_name text | jsonb | yes |
| `platform_open_charges` | p_tenant_id uuid | jsonb | yes |
| `platform_overview` |  | jsonb | yes |
| `platform_pay_ways` |  | jsonb | yes |
| `platform_payment_preview` | p_tenant_id uuid, p_amount numeric, p_paid_on date, p_request_id uuid | jsonb | yes |
| `platform_payment_problems_list` |  | jsonb | yes |
| `platform_record_other_payment` | p_row jsonb | uuid | yes |
| `platform_record_payment` | p_row jsonb | jsonb | yes |
| `platform_renewals_overview` |  | jsonb | yes |
| `platform_requests` | p_include_decided boolean | jsonb | yes |
| `platform_restore_company` | p_tenant_id uuid | jsonb | yes |
| `platform_run_due_action` | p_tenant_id uuid | jsonb | yes |
| `platform_save_cost_estimate` | p_row jsonb | uuid | yes |
| `platform_save_fee_rate` | p_channel text, p_percent numeric, p_flat numeric | void | yes |
| `platform_save_running_cost` | p_row jsonb | uuid | yes |
| `platform_schedule_action` | p_tenant_id uuid, p_action text, p_reason text, p_confirm_name text | jsonb | yes |
| `platform_search_status_set` | p_engine text, p_status text, p_detail text | void | yes |
| `platform_set_addon_pct` | p_module text, p_pct numeric, p_override_reason text | jsonb | yes |
| `platform_set_addons` | p_tenant_id uuid, p_addons text[] | jsonb | yes |
| `platform_set_branch_addon` | p_business_id uuid, p_active_until timestamp with time zone | boolean | yes |
| `platform_set_company_ai` | p_tenant_id uuid, p_provider text, p_model text, p_api_key text, p_base_url text | jsonb | yes |
| `platform_set_custom_limits` | p_tenant_id uuid, p_limits jsonb | jsonb | yes |
| `platform_set_maintenance_due` | p_tenant_id uuid, p_amount numeric, p_note text | uuid | yes |
| `platform_set_pay_ways` | p_mpesa boolean, p_card boolean, p_wallet boolean | void | yes |
| `platform_set_suggested_plan` | p_plan_code text | void | yes |
| `platform_set_suspended` | p_tenant_id uuid, p_suspended boolean, p_reason text | jsonb | yes |
| `platform_signin_address_done` | p_id uuid | void | yes |
| `platform_status_incident_set` | p_message text | void | yes |
| `platform_support_list` |  | jsonb | yes |
| `platform_support_open` | p_business_id uuid | jsonb | yes |
| `platform_tenant_detail` | p_tenant_id uuid | jsonb | yes |
| `platform_tenants` |  | TABLE(tenant_id uuid, name text, owner_name text, owner_email text, plan text, p | yes |
| `platform_update_addon_prices` | p_module text, p_monthly numeric, p_annual numeric | void | yes |
| `platform_update_ai_settings` | p_settings jsonb | jsonb | yes |
| `platform_update_plan_prices` | p_plan_code text, p_monthly numeric, p_annual numeric, p_one_time numeric, p_setup_fee numeric | void | yes |
| `platform_update_settings` | p_settings jsonb | jsonb | yes |
| `platform_void_payment` | p_payment_id uuid, p_reason text | jsonb | yes |
| `platform_waiting` |  | jsonb | yes |
| `process_business_payment` | p_business_id uuid, p_reference_code text, p_amount numeric, p_method text, p_sender_name text, p_sender_phone text, p_status text, p_date timestamp with time z | uuid | yes |
| `process_customer_transaction` | p_business_id uuid, p_customer_id uuid, p_customer_name text, p_staff_id uuid, p_staff_name text, p_total numeric, p_discount numeric, p_tax numeric, p_final_to | uuid | yes |
| `process_debt_payment` | p_business_id uuid, p_customer_id uuid, p_amount numeric, p_method text, p_recorded_by text, p_note text, p_reference_id text | void | yes |
| `process_wallet_spend` | p_business_id uuid, p_customer_id uuid, p_amount numeric, p_recorded_by text, p_note text, p_reference_id text, p_method text | void | yes |
| `process_wallet_topup` | p_business_id uuid, p_customer_id uuid, p_amount numeric, p_recorded_by text, p_note text, p_reference_id text, p_method text | void | yes |
| `promo_check` | p_business_id uuid, p_code text, p_customer_id uuid, p_items jsonb, p_other_discount numeric | jsonb | yes |
| `promo_generate_code` | p_business_id uuid, p_prefix text | text | yes |
| `promo_release` | p_redemption_id uuid | void | yes |
| `promo_reserve` | p_business_id uuid, p_code text, p_customer_id uuid, p_items jsonb, p_other_discount numeric, p_reference_id text | jsonb | yes |
| `promotion_dashboard` | p_business_id uuid, p_from date, p_to date | jsonb | yes |
| `promotion_redemptions_list` | p_promotion_id uuid, p_limit integer | jsonb | yes |
| `promotions_list` | p_business_id uuid | jsonb | yes |
| `purchase_details` | p_purchase_id uuid | jsonb | yes |
| `quote_to_order` | p_quote_id uuid | uuid | yes |
| `receive_purchase` | p_purchase_id uuid, p_staff_name text, p_update_cost boolean | integer | yes |
| `receive_purchase_lines` | p_purchase_id uuid, p_lines jsonb, p_note text, p_update_cost boolean | jsonb | yes |
| `receive_stock_transfer` | p_transfer_id uuid, p_lines jsonb, p_note text | jsonb | yes |
| `record_bill_payment` | p_bill_id uuid, p_amount numeric, p_method text, p_reference text, p_note text, p_paid_at timestamp with time zone | uuid | yes |
| `record_invoice_payment` | p_invoice_id uuid, p_amount numeric, p_method text, p_reference text, p_paid_at timestamp with time zone, p_payment_id uuid | uuid | yes |
| `record_petty_cash` | p_business_id uuid, p_amount numeric, p_category text, p_description text, p_receipt_ref text, p_reference_id text | jsonb | yes |
| `record_supplier_payment` | p_business_id uuid, p_supplier_id uuid, p_supplier_name text, p_purchase_id uuid, p_amount numeric, p_method text, p_reference text, p_note text, p_paid_at time | uuid | yes |
| `record_till_sale` | p_sale jsonb, p_items jsonb | uuid | no |
| `redeem_customer_points` | p_customer_id uuid, p_points integer, p_recorded_by text | jsonb | yes |
| `redeem_join_code` | p_code text, p_name text, p_phone text | jsonb | yes |
| `redeem_my_points` | p_points integer | jsonb | yes |
| `referral_dashboard` | p_business_id uuid, p_from date, p_to date | jsonb | yes |
| `refund_till_points` | p_redemption_id uuid | void | yes |
| `register_device_token` | p_token text, p_platform text, p_sound text | void | yes |
| `reject_purchase` | p_id uuid, p_reason text | void | yes |
| `remove_petty_cash` | p_expense_id uuid, p_reason text | void | yes |
| `remove_regular_order` | p_business_id uuid, p_id uuid | void | yes |
| `remove_regular_order_pause` | p_business_id uuid, p_pause_id uuid, p_reason text | void | yes |
| `remove_rider_payment` | p_business_id uuid, p_expense_id uuid, p_reason text | void | yes |
| `remove_supplier_access` | p_account_id uuid, p_invitation_id uuid | void | yes |
| `rename_company` | p_business_id uuid, p_name text | jsonb | yes |
| `reorder_overview` | p_business_id uuid | jsonb | yes |
| `report_payment_problem` | p_message text, p_reference text, p_mpesa_text text | uuid | yes |
| `report_sale_sync_issue` | p_business_id uuid, p_reference_id text, p_sale jsonb, p_error text | text | yes |
| `request_business_signup` | p_plan_code text, p_billing_cycle text, p_business_name text, p_phone text, p_message text, p_addons text[], p_payment_reference text | uuid | yes |
| `request_company_export` | p_business_id uuid | uuid | yes |
| `request_module` | p_business_id uuid, p_module text, p_note text, p_payment_reference text | uuid | yes |
| `request_plan_change` | p_business_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[], p_payment_reference text, p_message text | uuid | yes |
| `request_regular_order` | p_id uuid, p_product_id uuid, p_day_qty numeric[], p_fulfilment text, p_address text, p_note text | uuid | yes |
| `request_sale_code_approval` | p_business_id uuid, p_method text, p_code text, p_amount numeric | uuid | yes |
| `request_stock_alert` | p_product_id uuid | void | yes |
| `request_stock_transfer` | p_to_business_id uuid, p_from_business_id uuid, p_items jsonb, p_note text | jsonb | yes |
| `resolve_stk_exception` | p_id uuid, p_note text, p_by text | void | yes |
| `restock_from_supplier` | p_product_id uuid, p_quantity numeric, p_unit_cost numeric, p_supplier_id uuid, p_supplier_name text, p_paid_method text, p_reference text, p_note text, p_updat | jsonb | yes |
| `restore_from_export` | p_business_id uuid, p_table text, p_rows jsonb, p_apply boolean | jsonb | yes |
| `resume_regular_orders` | p_business_id uuid, p_order_ids uuid[], p_from date, p_note text | jsonb | yes |
| `revoke_invitation` | p_invitation_id uuid | jsonb | yes |
| `revoke_join_code` | p_business_id uuid | void | yes |
| `rider_accept_delivery` | p_source text, p_id uuid | void | yes |
| `rider_release_delivery` | p_source text, p_id uuid | void | yes |
| `rider_update_delivery` | p_source text, p_id uuid, p_status text | void | yes |
| `sale_payment_status` | p_business_id uuid, p_sale_ids uuid[] | jsonb | yes |
| `sale_refund_lines` | p_transaction_id uuid | jsonb | yes |
| `sales_docs` | p_business_id uuid, p_since date | jsonb | yes |
| `save_buying_settings` | p_business_id uuid, p_tolerance_pct numeric, p_safety_days integer, p_limits jsonb | void | yes |
| `save_item` | p_product_id uuid | void | yes |
| `save_my_cart` | p_lines jsonb | void | yes |
| `save_petty_cash_category` | p_business_id uuid, p_id uuid, p_name text | uuid | yes |
| `save_promotion` | p_business_id uuid, p_id uuid, p_doc jsonb | uuid | yes |
| `save_quote` | p_business_id uuid, p_id uuid, p_doc jsonb | uuid | yes |
| `save_referral_campaign` | p_business_id uuid, p_id uuid, p_doc jsonb | uuid | yes |
| `save_regular_order` | p_business_id uuid, p_id uuid, p_customer_id uuid, p_product_id uuid, p_day_qty numeric[], p_fulfilment text, p_address text, p_note text, p_starts_on date, p_e | uuid | yes |
| `save_regular_order_settings` | p_business_id uuid, p_ring_at time without time zone | void | yes |
| `save_reorder_settings` | p_business_id uuid, p_rows jsonb | integer | yes |
| `save_sales_order` | p_business_id uuid, p_id uuid, p_doc jsonb | uuid | yes |
| `save_supplier_quote` | p_quote_id uuid, p_lines jsonb, p_delivery_days integer, p_note text | numeric | yes |
| `save_team_member` | p_business_id uuid, p_user_id uuid, p_profile jsonb | jsonb | yes |
| `send_customer_message` | p_body text | void | yes |
| `send_draft_transfer` | p_transfer_id uuid, p_items jsonb | jsonb | yes |
| `send_stock_transfer` | p_from_business_id uuid, p_to_business_id uuid, p_items jsonb, p_note text, p_reference_id text | jsonb | yes |
| `send_support_message` | p_business_id uuid, p_body text | uuid | yes |
| `set_business_notification_level` | p_business_id uuid, p_type text, p_level text | void | yes |
| `set_customer_payment_terms` | p_customer_id uuid, p_terms text | void | yes |
| `set_delivery_trip_pay` | p_trip_id uuid, p_rider_pay numeric | void | yes |
| `set_invoice_archived` | p_invoice_id uuid, p_archived boolean | void | yes |
| `set_member_branches` | p_business_id uuid, p_user_id uuid, p_branch_ids uuid[] | jsonb | yes |
| `set_my_email_optout` | p_kind text, p_off boolean | void | yes |
| `set_my_notification_level` | p_business_id uuid, p_category text, p_level text | void | yes |
| `set_my_notification_setting` | p_business_id uuid, p_category text, p_enabled boolean | void | yes |
| `set_payment_methods` | p_business_id uuid, p_methods text[] | text[] | yes |
| `set_problem_report_status` | p_id uuid, p_status text, p_note text | void | yes |
| `set_promotion_status` | p_id uuid, p_action text | void | yes |
| `set_quote_status` | p_id uuid, p_status text | void | yes |
| `set_referral_code_status` | p_code_id uuid, p_status text, p_reason text | void | yes |
| `set_regular_order_day` | p_business_id uuid, p_order_ids uuid[], p_day date, p_action text, p_qty numeric, p_message text | jsonb | yes |
| `settle_customer_debt_fifo` | p_business_id uuid, p_customer_id uuid, p_amount_paid numeric, p_recorded_by text | numeric | yes |
| `settle_transfer_shortage` | p_transfer_id uuid, p_lines jsonb, p_note text | jsonb | yes |
| `shop_status_host` | p_business_id uuid | text | yes |
| `spend_points_at_till` | p_customer_id uuid, p_points integer, p_recorded_by text | jsonb | yes |
| `staff_assign_rider` | p_order_id uuid, p_rider_id uuid | void | yes |
| `staff_campaign_email_info` | p_campaign_id uuid | jsonb | yes |
| `staff_clear_order_attention` | p_order_id uuid | void | yes |
| `staff_email_document` | p_type text, p_id uuid, p_to text, p_message text | jsonb | yes |
| `staff_mark_customer_messages_read` | p_account_id uuid | void | yes |
| `staff_queue_campaign_email` | p_campaign_id uuid | integer | yes |
| `staff_send_customer_message` | p_account_id uuid, p_body text, p_staff_name text | void | yes |
| `staff_update_online_order` | p_order_id uuid, p_status text | void | yes |
| `start_checkout` | p_plan_code text, p_billing_cycle text, p_addons text[] | jsonb | yes |
| `start_company_checkout` | p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] | jsonb | yes |
| `start_upgrade_checkout` | p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] | jsonb | yes |
| `stk_payment_exceptions` | p_business_id uuid | TABLE(id uuid, receipt_number text, amount numeric, phone text, paid_at timestam | yes |
| `stock_period_report` | p_business_id uuid, p_from timestamp with time zone, p_to timestamp with time zone | jsonb | yes |
| `stock_request_suppliers` | p_product_id uuid | jsonb | yes |
| `submit_my_review` | p_product_id uuid, p_rating integer, p_title text, p_body text | uuid | yes |
| `suggest_product_idea` | p_title text, p_description text | uuid | yes |
| `supplier_access_list` | p_supplier_id uuid | jsonb | yes |
| `supplier_can` | p_business_id uuid, p_code text | boolean | yes |
| `supplier_portal_accounts` |  | jsonb | yes |
| `supplier_portal_answer_stock_request` | p_request_id uuid, p_accept boolean, p_delivery_date date, p_note text | void | yes |
| `supplier_portal_confirm` | p_purchase_id uuid, p_expected_date date, p_note text | void | yes |
| `supplier_portal_data` | p_business_id uuid | jsonb | yes |
| `supplier_portal_price` | p_quote_id uuid, p_lines jsonb, p_delivery_days integer, p_note text | numeric | yes |
| `supplier_portal_stock_requests` | p_business_id uuid | jsonb | yes |
| `supplier_portal_update_details` | p_business_id uuid, p_details jsonb | void | yes |
| `supplier_stock_requests_list` | p_business_id uuid, p_product_id uuid | jsonb | yes |
| `support_allow` | p_business_id uuid, p_hours integer, p_reason text | jsonb | yes |
| `support_end` | p_business_id uuid | jsonb | yes |
| `support_status` | p_business_id uuid | jsonb | yes |
| `switch_my_store` | p_slug text | text | yes |
| `tenant_storage_usage` | p_tenant_id uuid, p_business_id uuid | jsonb | yes |
| `till_payment_sale_candidates` | p_till_payment_id uuid, p_search text, p_limit integer | TABLE(sale_id uuid, reference text, created_at timestamp with time zone, custome | yes |
| `touch_my_presence` | p_business_id uuid | void | yes |
| `touch_session` |  | void | yes |
| `track_ad_conversion` | p_slug text, p_visit text, p_order_id uuid | boolean | yes |
| `transfer_request_catalog` | p_to_business_id uuid, p_from_business_id uuid | jsonb | yes |
| `undo_audit_change` | p_audit_id uuid | jsonb | yes |
| `undo_audit_preview` | p_audit_id uuid | jsonb | yes |
| `ungroup_delivery_trip` | p_trip_id uuid | void | yes |
| `unmatched_payments` | p_business_id uuid | jsonb | yes |
| `unregister_device_token` | p_token text | void | yes |
| `unsave_item` | p_product_id uuid | void | yes |
| `update_bom` | p_bom_id uuid, p_name text, p_product_id uuid, p_yield_quantity numeric, p_yield_unit text, p_ingredients jsonb | void | yes |
| `update_my_account` | p_name text, p_phone text, p_address text, p_notes text, p_first_name text, p_last_name text | void | yes |
| `update_my_contact_preferences` | p_service boolean, p_promotions boolean | void | yes |
| `update_my_profile` | p_name text, p_phone text, p_address text, p_building text, p_landmark text, p_notes text, p_zone_id uuid, p_first_name text, p_last_name text | void | yes |
| `update_product_category_bulk` | p_business_id uuid, p_old_category text, p_new_category text | void | yes |
| `update_team_member` | p_business_id uuid, p_user_id uuid, p_name text, p_phone text, p_avatar text, p_role text | void | yes |
| `use_code` | p_code text | jsonb | yes |
| `void_business_payment` | p_payment_id uuid, p_reason text, p_voided_by text | void | yes |
| `void_invoice_payment` | p_id uuid, p_reason text | void | yes |
| `void_sales_invoice` | p_id uuid, p_reason text | void | yes |
| `void_supplier_bill` | p_id uuid, p_reason text | void | yes |
| `void_supplier_payment` | p_id uuid, p_reason text | void | yes |
| `vote_product_idea` | p_idea_id uuid, p_vote boolean | jsonb | yes |
| `vote_product_idea_value` | p_idea_id uuid, p_value integer | jsonb | yes |
| `website_address_info` | p_business_id uuid | jsonb | yes |
| `website_domain_remove` | p_business_id uuid, p_hostname text | text | yes |
| `website_domain_set_primary` | p_business_id uuid, p_hostname text | jsonb | yes |
| `website_domain_start` | p_business_id uuid, p_hostname text | jsonb | yes |
| `website_draft_discard` | p_business_id uuid | void | yes |
| `website_draft_get` | p_business_id uuid | jsonb | yes |
| `website_draft_save` | p_business_id uuid, p_document jsonb, p_base_revision integer | jsonb | yes |
| `website_media_register` | p_business_id uuid, p_path text, p_meta jsonb | uuid | yes |
| `website_media_remove` | p_media_id uuid | text | yes |
| `website_media_update` | p_media_id uuid, p_meta jsonb | void | yes |
| `website_preview_link` | p_business_id uuid | jsonb | yes |
| `website_publish` | p_business_id uuid, p_base_revision integer, p_note text | jsonb | yes |
| `website_rollback` | p_business_id uuid, p_version_id uuid | jsonb | yes |
| `website_search_status_set` | p_business_id uuid, p_hostname text, p_engine text, p_status text, p_detail text | void | yes |
| `website_signin_status` | p_business_id uuid | jsonb | yes |
| `website_stats` | p_business_id uuid, p_days integer | jsonb | yes |
| `website_visitor_stats` | p_business_id uuid, p_days integer | jsonb | yes |
| `withdraw_my_regular_order_request` | p_id uuid | void | yes |

## Internal

| Function | Arguments | Returns | Definer |
|---|---|---|---|
| `acc_account` | p_business_id uuid, p_key text | uuid | yes |
| `acc_apply` | p_business_id uuid, p_type text, p_id uuid, p_date date, p_memo text, p_lines jsonb, p_by text | void | yes |
| `acc_buying_lines` | p_type text, p_id uuid | TABLE(b uuid, d date, m text, l jsonb) | yes |
| `acc_ensure_accounts` | p_business_id uuid | void | yes |
| `acc_expense_account` | p_business_id uuid, p_category text | uuid | yes |
| `acc_post_source` | p_type text, p_id uuid | void | yes |
| `acc_referral_lines` | p_id uuid | TABLE(b uuid, d date, m text, l jsonb) | yes |
| `acc_refunds_due` | p_business_id uuid | uuid | yes |
| `acc_rider_pay_lines` | p_id uuid | TABLE(b uuid, d date, m text, l jsonb) | yes |
| `acc_rider_payable` | p_business_id uuid | uuid | yes |
| `acc_sales_doc_lines` | p_type text, p_id uuid | TABLE(b uuid, d date, m text, l jsonb) | yes |
| `acc_source_ids` | p_business_id uuid, p_type text, p_offset integer, p_limit integer | SETOF uuid | yes |
| `acc_sync_money` | p_entry_id uuid, p_sign integer, p_by text | void | yes |
| `acc_who` |  | text | yes |
| `auto_clock_out_long_shifts` |  | integer | yes |
| `backup_company_maintenance_set` | p_tenant_id uuid, p_on boolean, p_reason text | void | yes |
| `backup_maintenance_set` | p_on boolean | void | yes |
| `backup_pin` | p_name text, p_days integer | void | yes |
| `backup_restore_begin` | p_name text | uuid | yes |
| `backup_restore_company_merge` | p_table text, p_tenant_id uuid, p_apply boolean | jsonb | no |
| `backup_restore_finish` | p_id uuid, p_ok boolean, p_message text | void | yes |
| `begin_order_payment` | p_order_id uuid, p_user_id uuid | jsonb | yes |
| `business_email_receiving_set` | p_business_id uuid, p_status text, p_error text | void | yes |
| `buying_nightly` |  | integer | yes |
| `check_rate_limit` | p_key text, p_limit integer, p_window_seconds integer | boolean | yes |
| `check_sale_prompt` | p_business_id uuid, p_sale_id uuid, p_amount numeric | text | yes |
| `confirm_airtel_payment` | p_reference text, p_success boolean, p_airtel_money_id text, p_code text, p_message text, p_raw jsonb | text | yes |
| `confirm_online_order_payment` | p_checkout_request_id text, p_result_code integer, p_amount numeric, p_receipt text, p_raw jsonb | text | yes |
| `confirm_store_payment_request` | p_checkout_request_id text, p_result_code integer, p_amount numeric, p_receipt text, p_raw jsonb | text | yes |
| `consume_assistant_quota` | p_business_id uuid, p_visitor text | boolean | yes |
| `daraja_callback_process` | p_id uuid | text | yes |
| `daraja_callback_receive` | p_kind text, p_business_id uuid, p_payload jsonb | jsonb | yes |
| `daraja_callback_retry` | p_limit integer | jsonb | yes |
| `data_export_claim` |  | data_exports | yes |
| `data_export_expired` |  | TABLE(id uuid, path text) | yes |
| `data_export_finish` | p_id uuid, p_ok boolean, p_path text, p_size bigint, p_tables integer, p_rows bigint, p_files integer, p_files_skipped integer, p_url text, p_error text | void | yes |
| `escalate_unaccepted_alerts` |  | integer | yes |
| `export_company_files` | p_tenant_id uuid | TABLE(bucket text, name text, size_bytes bigint) | yes |
| `export_company_tables` |  | text[] | yes |
| `find_account_by_auth_phone` | p_phone text | uuid | yes |
| `find_auth_user_by_phone` | p_phone text | uuid | yes |
| `finish_invitation` | p_invite_id uuid, p_auth_user_id uuid, p_name text, p_phone text | void | yes |
| `flag_due_schedule_reminders` |  | void | yes |
| `flag_order_payment_unconfirmed` | p_order_id uuid, p_checkout_request_id text | void | yes |
| `fn_account_customer` | p_account_id uuid, p_business_id uuid | uuid | yes |
| `fn_addon_open_warnings` | p_tenant_id uuid, p_lost text[] | text[] | yes |
| `fn_addon_reprice` |  | void | no |
| `fn_ai_plan` | p_business_id uuid | jsonb | yes |
| `fn_ai_settings_business` | p_business_id uuid | uuid | yes |
| `fn_ai_use` | p_business_id uuid, p_count boolean | jsonb | yes |
| `fn_airtel_till_sweep` | p_minutes integer | integer | yes |
| `fn_apply_scheduled_change` | p_tenant_id uuid | boolean | yes |
| `fn_assert_sold` | p_product_id uuid | void | no |
| `fn_backup_email_admins` | p_payload jsonb, p_dedupe text | integer | yes |
| `fn_backup_tell` | p_text text | void | yes |
| `fn_bill_refresh` | p_bill_id uuid | void | yes |
| `fn_branches_share_owner` | p_a uuid, p_b uuid | boolean | yes |
| `fn_build_online_order` | p_account_id uuid, p_items jsonb, p_fulfilment text, p_address text, p_notes text, p_schedule_id uuid, p_zone_id uuid, p_points integer | uuid | yes |
| `fn_business_tenant` | p_business_id uuid | uuid | yes |
| `fn_buying_ctx` |  | void | no |
| `fn_buying_notify` | p_business_id uuid, p_user_id uuid, p_type text, p_title text, p_message text, p_target text, p_payload jsonb | void | yes |
| `fn_campaign_email_audience` | p_business_id uuid | TABLE(customer_id uuid, email text, name text) | yes |
| `fn_can_approve` | p_business_id uuid, p_amount numeric | boolean | yes |
| `fn_can_start_trial` | p_auth_user_id uuid | boolean | yes |
| `fn_casts_to` | p_table text, p_column text, p_value jsonb | boolean | no |
| `fn_change_quote` | p_tenant_id uuid, p_plan_code text, p_cycle text, p_addons text[] | jsonb | yes |
| `fn_checkout_price` | p_plan_code text, p_cycle text, p_addons text[], p_with_setup boolean | jsonb | no |
| `fn_clean_addons` | p_plan_code text, p_addons text[] | text[] | no |
| `fn_clean_hostname` | p_host text | text | no |
| `fn_code_clean` | p_code text | text | no |
| `fn_code_hash` | p_code text | text | no |
| `fn_company_main` | p_business_id uuid | uuid | yes |
| `fn_company_redirect` | p_business_id uuid | jsonb | yes |
| `fn_company_renames` | p_tenant uuid | jsonb | yes |
| `fn_company_shop_branch` | p_business_id uuid | uuid | yes |
| `fn_company_stores` | p_business_id uuid | jsonb | yes |
| `fn_contact_allowed` | p_business_id uuid, p_phone text, p_email text, p_purpose text | boolean | yes |
| `fn_create_customer_account` | p_uid uuid, p_slug text, p_name text, p_phone text, p_first_name text, p_last_name text | uuid | yes |
| `fn_credit_line_is_dish` | p_transaction_item_id uuid, p_invoice_line_id uuid | boolean | no |
| `fn_customer_message` | p_account_id uuid, p_order_id uuid, p_body text | void | yes |
| `fn_data_export_kick` |  | void | yes |
| `fn_delete_blockers` | p_kind text, p_id uuid, p_business_id uuid | text[] | yes |
| `fn_delivery_rows` | p_business_id uuid | TABLE(source text, id uuid, reference text, customer_name text, customer_phone t | yes |
| `fn_delivery_trip_of` | p_source text, p_id uuid | uuid | yes |
| `fn_dish_line_problem` | p_bom_id uuid, p_ingredient_id uuid, p_qty numeric, p_unit text, p_waste numeric, p_dish_unit text | text | no |
| `fn_email_admin_check` | p_business_id uuid, p_write boolean | void | yes |
| `fn_email_automation` | p_business_id uuid, p_kind text | TABLE(enabled boolean, delay_minutes integer, cooldown_hours integer, recipient_ | yes |
| `fn_email_broadcast_allowed` | p_business_id uuid | boolean | yes |
| `fn_email_broadcast_deliver` | b email_broadcasts | jsonb | yes |
| `fn_email_broadcast_for` | p_id uuid, p_lock boolean | email_broadcasts | yes |
| `fn_email_broadcast_open` | p_business_id uuid | boolean | yes |
| `fn_email_broadcast_people` | p_business_id uuid, p_audience jsonb, p_sender uuid | TABLE(person_id uuid, user_id uuid, name text, email text, detail text, vals jso | yes |
| `fn_email_broadcast_plan` | b email_broadcasts, p_from timestamp with time zone | jsonb | yes |
| `fn_email_broadcast_problem` | b email_broadcasts | text | yes |
| `fn_email_broadcast_recheck` | p_outbox uuid | jsonb | yes |
| `fn_email_broadcast_require` | p_business_id uuid | void | yes |
| `fn_email_broadcast_shape` | p_subject text, p_blocks jsonb | void | no |
| `fn_email_broadcast_slots` | p_n integer, p_from timestamp with time zone | timestamp with time zone[] | yes |
| `fn_email_broadcast_uses` | p_subject text, p_blocks jsonb | text[] | no |
| `fn_email_broadcast_words` | p_subject text, p_blocks jsonb | text | no |
| `fn_email_claim_batch` | p_limit integer, p_promo_cap integer | SETOF email_outbox | yes |
| `fn_email_common_vars` |  | text[] | no |
| `fn_email_company` | t tenants, p_kind text, p_tag text, p_at timestamp with time zone, p_extra jsonb | void | yes |
| `fn_email_doc` | p_type text, p_id uuid | jsonb | yes |
| `fn_email_domain_event` | p_resend_id text, p_status text, p_records jsonb | boolean | yes |
| `fn_email_enqueue` | p_business_id uuid, p_kind text, p_purpose text, p_to text, p_name text, p_customer_id uuid, p_account_id uuid, p_order_id uuid, p_campaign_id uuid, p_payload j | void | yes |
| `fn_email_event` | p_outbox uuid, p_event text, p_detail text | void | yes |
| `fn_email_finish` | p_id uuid, p_status text, p_provider_id text, p_error text, p_subject text, p_attachment jsonb, p_retry boolean | void | yes |
| `fn_email_inbox_file_done` | p_id uuid, p_stored boolean, p_reason text | void | yes |
| `fn_email_inbox_receive` | p jsonb | jsonb | yes |
| `fn_email_inbox_receive_core` | p jsonb | jsonb | yes |
| `fn_email_lines` | p_rows jsonb | jsonb | no |
| `fn_email_log_direct` | p_kind text, p_business_id uuid, p_to text, p_subject text, p_ok boolean, p_provider_id text, p_error text | void | yes |
| `fn_email_mailbox_roles` | p_business_id uuid, p_mailbox text | text[] | yes |
| `fn_email_mark` | p_id uuid, p_status text, p_provider_id text, p_error text | void | yes |
| `fn_email_order_payload` | p_order_id uuid | jsonb | yes |
| `fn_email_order_payload_core` | p_order_id uuid | jsonb | yes |
| `fn_email_platform` |  | jsonb | yes |
| `fn_email_provider_event` | p_provider_id text, p_event text, p_event_id text, p_at timestamp with time zone, p_detail text | text | yes |
| `fn_email_public_address` | p_business_id uuid, p_mailbox text | text | yes |
| `fn_email_queue` | p_kind text, p_business_id uuid, p_to text, p_name text, p_payload jsonb, p_dedupe text, p_user_id uuid, p_customer_id uuid, p_ref_type text, p_ref_id uuid, p_s | text | yes |
| `fn_email_queue_order` | p_order online_orders, p_kind text, p_send_after timestamp with time zone | void | yes |
| `fn_email_render_context` | p_id uuid | jsonb | yes |
| `fn_email_resolve_recipient` | p_address text | jsonb | yes |
| `fn_email_shop` | p_business_id uuid | jsonb | yes |
| `fn_email_shop_core` | p_business_id uuid | jsonb | yes |
| `fn_email_staff` | p_business_id uuid, p_kind text | TABLE(user_id uuid, email text, name text) | yes |
| `fn_email_subject_key` | p_subject text | text | no |
| `fn_email_tenant_owner` | p_tenant_id uuid | TABLE(user_id uuid, email text, name text, business_id uuid) | yes |
| `fn_email_unknown_vars` | p_kind text, p_text text | text[] | yes |
| `fn_email_unpaid_company` | p_tenant_id uuid, p_kind text, p_tag text | void | yes |
| `fn_email_user` | p_user_id uuid | TABLE(email text, name text, auth_user_id uuid) | yes |
| `fn_email_value` | p text | text | no |
| `fn_email_welcome` | p_account_id uuid | void | yes |
| `fn_employee_of` | p_business_id uuid, p_user_id uuid | uuid | yes |
| `fn_expire_order_holds` |  | integer | yes |
| `fn_field_error` | p_field text, p_message text, p_code text | void | no |
| `fn_find_rider` | p_business_id uuid, p_name text | uuid | yes |
| `fn_give_back_recipe` | p_business_id uuid, p_ref text, p_who text, p_reason text | void | no |
| `fn_guess_industry` | p_type text, p_name text | text | no |
| `fn_held_quantities` | p_business_id uuid, p_exclude_order uuid | TABLE(product_id uuid, held numeric) | yes |
| `fn_idea_recount` | p_idea_id uuid | void | yes |
| `fn_in_buying_ctx` |  | boolean | no |
| `fn_in_restock_ctx` |  | boolean | no |
| `fn_is_alert_recipient` | p_notification notifications, p_user_id uuid | boolean | yes |
| `fn_is_guest` | p_uid uuid | boolean | yes |
| `fn_is_paystack_code` | p_business_id uuid, p_code text | boolean | yes |
| `fn_is_platform_host` | p_host text | boolean | yes |
| `fn_is_support_in` | p_business_id uuid | boolean | yes |
| `fn_kitchen_row` | p_product_id uuid | uuid | yes |
| `fn_kra_claim_batch` | p_limit integer | TABLE(kind text, id uuid, business_id uuid) | yes |
| `fn_kra_claim_sales` | p_limit integer | TABLE(kind text, id uuid, business_id uuid) | yes |
| `fn_kra_queue_all_stock` | p_business_id uuid | integer | yes |
| `fn_kra_stock_target` | p_product_id uuid | TABLE(name text, unit text, price numeric, vat_type text, target numeric, busy b | yes |
| `fn_kra_tax_credit_note` | p_cn uuid | void | yes |
| `fn_kra_tax_invoice` | p_inv uuid, p_void boolean | void | yes |
| `fn_kra_tax_sale` | p_tx uuid | void | yes |
| `fn_link_recipe_ingredients` |  | integer | yes |
| `fn_maintenance_admin` |  | void | yes |
| `fn_maintenance_attach_guards` |  | integer | no |
| `fn_maintenance_begin` | p_id uuid | void | yes |
| `fn_maintenance_notify` | p_id uuid, p_step text | integer | yes |
| `fn_maintenance_push` | p_force boolean | void | yes |
| `fn_manual_adjust_one` | p_product_id uuid, p_adj_type inventory_adjustment_type, p_quantity numeric, p_reason text, p_staff_name text | void | yes |
| `fn_mask_email` | p_email text | text | no |
| `fn_method_enabled` | p_business_id uuid, p_method text | boolean | yes |
| `fn_mkt_campaign_problems` | p_campaign_id uuid | text[] | no |
| `fn_mkt_check_media` | p_business uuid, p_media uuid, p_format text, p_what text | void | no |
| `fn_mkt_format` | p_format text | jsonb | no |
| `fn_mkt_local_time` | p_business_id uuid, p_local text | timestamp with time zone | no |
| `fn_mkt_log` | p_campaign uuid, p_business uuid, p_event text, p_note text | void | no |
| `fn_mkt_placement` | p_placement text | jsonb | no |
| `fn_mkt_placements` | p_business_id uuid | jsonb | no |
| `fn_mkt_public_campaign` | p_campaign_id uuid | jsonb | no |
| `fn_mkt_status` | p_state text, p_starts timestamp with time zone, p_ends timestamp with time zone, p_now timestamp with time zone | text | no |
| `fn_mkt_valid_href` | p text | boolean | no |
| `fn_move_kitchen_stock` | p_product_id uuid, p_kitchen_id uuid, p_qty numeric, p_to_kitchen boolean | jsonb | yes |
| `fn_mpesa_business_by_token` | p_token text | uuid | yes |
| `fn_my_display_name` | p_business_id uuid | text | yes |
| `fn_my_employee` | p_business_id uuid | employees | yes |
| `fn_my_employee_id` | p_business_id uuid | uuid | yes |
| `fn_my_name` |  | text | yes |
| `fn_my_rider_user` | p_business_id uuid | uuid | yes |
| `fn_my_store_customer` | OUT business_id uuid, OUT customer_id uuid, OUT account_id uuid | record | yes |
| `fn_my_user_id` |  | uuid | yes |
| `fn_nairobi_today` |  | date | no |
| `fn_needs_approval` | p_business_id uuid, p_amount numeric | boolean | yes |
| `fn_new_join_code` |  | text | no |
| `fn_next_bill` | p_tenant_id uuid | jsonb | yes |
| `fn_next_schedule_date` | p_days integer[], p_from date | date | no |
| `fn_notification_level` | p_business_id uuid, p_user_id uuid, p_type text, p_title text, p_direct boolean | text | yes |
| `fn_notification_push_plan` | p_notification_id uuid | TABLE(user_id uuid, level text, recent_same_type integer) | yes |
| `fn_notification_recipients` | p_business_id uuid, p_user_id uuid, p_role text, p_type text | uuid[] | yes |
| `fn_notification_wanted` | p_business_id uuid, p_user_id uuid, p_type text, p_direct boolean | boolean | yes |
| `fn_notify_approvers` | p_business_id uuid, p_amount numeric, p_exclude_user uuid, p_title text, p_message text, p_target text, p_payload jsonb | integer | yes |
| `fn_notify_code_approvers` | p_business_id uuid, p_exclude_user uuid, p_title text, p_message text, p_payload jsonb | void | yes |
| `fn_notify_riders` | p_business_id uuid, p_title text, p_message text, p_payload jsonb, p_except_user uuid | void | yes |
| `fn_notify_sale_maker` | p_sale_id uuid, p_title text, p_message text, p_payload jsonb | void | yes |
| `fn_notify_staff` | p_business_id uuid, p_title text, p_message text, p_payload jsonb | void | yes |
| `fn_notify_supplier` | p_business_id uuid, p_supplier_id uuid, p_title text, p_message text, p_payload jsonb | void | yes |
| `fn_notify_user` | p_business_id uuid, p_user_id uuid, p_title text, p_message text, p_payload jsonb | void | yes |
| `fn_online_order_real_receipt` | p_checkout_request_id text, p_receipt text, p_raw jsonb | boolean | yes |
| `fn_open_module` |  | text | no |
| `fn_order_public` | p_order online_orders, p_with_token boolean | jsonb | yes |
| `fn_owner_renewal` | p_tenant_id uuid, p_units integer, p_addons text[] | jsonb | yes |
| `fn_paystack_extra_money` | p_business_id uuid, p_order_id uuid, p_reference text, p_amount numeric, p_method text, p_phone text | void | yes |
| `fn_paystack_move` | p_business_id uuid, p_method text, p_amount numeric, p_what text, p_payment_id uuid, p_by text | void | yes |
| `fn_paystack_till_sweep` | p_minutes integer | integer | yes |
| `fn_perm_cache_gen` |  | text | no |
| `fn_permission_module` | p_code text | text | yes |
| `fn_platform_activate_company` | c platform_charges | void | yes |
| `fn_platform_add_addons` | c platform_charges | void | yes |
| `fn_platform_admin_emails` |  | TABLE(user_id uuid, email text, name text) | yes |
| `fn_platform_apply_renewal` | c platform_charges | void | yes |
| `fn_platform_apply_upgrade` | c platform_charges | void | yes |
| `fn_platform_charge_owner_check` | p_charge_id uuid, p_user uuid | boolean | yes |
| `fn_platform_charge_view` | p_charge_id uuid | jsonb | yes |
| `fn_platform_days_for` | p_tenant_id uuid, p_amount numeric | jsonb | no |
| `fn_platform_log` | p_tenant_id uuid, p_action text, p_details jsonb | void | yes |
| `fn_platform_owner_check` | p_tenant_id uuid, p_user uuid | boolean | yes |
| `fn_platform_payment_admin_mail` | p platform_payments, p_kind text, p_hours numeric | void | yes |
| `fn_platform_payment_title` | p platform_payments | text | no |
| `fn_platform_post` | p_pay platform_payments, p_entry text, p_memo text | void | yes |
| `fn_platform_rate` | p_plan_code text, p_cycle text, p_addons text[], p_agreed numeric | jsonb | no |
| `fn_platform_receipt_doc` | p_id uuid | jsonb | yes |
| `fn_platform_rechain` | p_tenant_id uuid | void | yes |
| `fn_post_money_asset` | p_business_id uuid, p_method text, p_delta numeric, p_description text, p_payment_id uuid, p_expense_id uuid, p_recorded_by text | void | yes |
| `fn_previous_card` | p_tenant_id uuid | platform_saved_cards | yes |
| `fn_product_available` | p_product_id uuid, p_exclude_order uuid | numeric | yes |
| `fn_product_buyable` | p products | boolean | no |
| `fn_production_add_output` | p_batch_id uuid, p_staff_name text | void | no |
| `fn_promo_after_end` | p_redemption_id uuid | void | yes |
| `fn_promo_after_redeem` | p_redemption_id uuid | void | yes |
| `fn_promo_evaluate` | p website_promo_codes, p_business_id uuid, p_customer_id uuid, p_items jsonb, p_other_discount numeric, p_exclude uuid | jsonb | yes |
| `fn_promo_find` | p_business_id uuid, p_code text | website_promo_codes | yes |
| `fn_promo_new_code` | p_business_id uuid, p_prefix text | text | yes |
| `fn_promo_status` | p website_promo_codes | text | yes |
| `fn_promo_summary` | p website_promo_codes | text | yes |
| `fn_promo_value` | p_promo website_promo_codes, p_subtotal numeric, p_account_id uuid | numeric | yes |
| `fn_prompt_provider` | p_business_id uuid, p_method text | text | yes |
| `fn_public_storefront_data` | p_slug text | jsonb | yes |
| `fn_purge_company` | p_tenant_id uuid | jsonb | yes |
| `fn_queue_cart_reminders` |  | integer | yes |
| `fn_queue_till_prompt` | p_prompt_id uuid, p_receipt text | void | yes |
| `fn_receipt_paper` | p_tx uuid | jsonb | yes |
| `fn_record_paystack_fee` | p_business_id uuid, p_reference text, p_fee numeric | void | yes |
| `fn_redeem_points` | p_customer_id uuid, p_points integer, p_recorded_by text | jsonb | yes |
| `fn_referral_campaign` | p_business_id uuid | referral_campaigns | yes |
| `fn_referral_code_for` | p_customer_id uuid | referral_codes | yes |
| `fn_referral_evaluate` | p_code referral_codes, p_business_id uuid, p_customer_id uuid, p_items jsonb, p_other_discount numeric, p_exclude_redemption uuid, p_exclude_referral uuid | jsonb | yes |
| `fn_referral_find_code` | p_business_id uuid, p_code text | referral_codes | yes |
| `fn_referral_give` | f referrals, k referral_campaigns, p_side text, p_cust uuid, p_kind text, p_value numeric, p_prod uuid, p_qty numeric, p_by text | void | yes |
| `fn_referral_issue` | p_referral_id uuid, p_by text | void | yes |
| `fn_referral_reward_text` | p_kind text, p_value numeric, p_product uuid, p_qty numeric | text | yes |
| `fn_referral_summary` | c customers, r referral_codes, k referral_campaigns | jsonb | yes |
| `fn_referral_take_back` | p_reward_id uuid, p_reason text, p_by text | void | yes |
| `fn_refresh_branch_names` |  | integer | yes |
| `fn_regular_order_free_from` | p_order_id uuid, p_from date | date | yes |
| `fn_regular_order_lines` | p_business_id uuid, p_from date, p_to date | TABLE(order_id uuid, customer_id uuid, product_id uuid, day date, planned numeri | yes |
| `fn_regular_order_lines_for` | p_business_id uuid, p_from date, p_to date, p_order_id uuid | TABLE(order_id uuid, customer_id uuid, product_id uuid, day date, planned numeri | yes |
| `fn_regular_order_log` | p_business_id uuid, p_order_id uuid, p_action text, p_old_status text, p_new_status text, p_pause_from date, p_pause_to date, p_auto_resume boolean, p_reason te | void | yes |
| `fn_regular_order_next` | p_business_id uuid, p_order_id uuid, p_from date | jsonb | yes |
| `fn_regular_order_pause_on` | p_order_id uuid, p_day date | regular_order_pauses | yes |
| `fn_regular_order_stock` | p_business_id uuid | TABLE(product_id uuid, name text, unit text, price numeric, stock numeric, avg_o | yes |
| `fn_regular_order_tell` | p_business_id uuid, p_customer_id uuid, p_body text | boolean | yes |
| `fn_regular_orders_quiet` | p_business_id uuid | void | yes |
| `fn_remove_unused_login` | p_user_id uuid | boolean | yes |
| `fn_renewal_dispatch` | p_charge_id uuid | boolean | yes |
| `fn_renewal_opens_on` | p_tenant_id uuid | date | yes |
| `fn_renewal_quote` | p_plan_code text, p_cycle text, p_addons text[], p_agreed numeric, p_units integer | jsonb | no |
| `fn_renewal_starts_on` | p_end timestamp with time zone | date | no |
| `fn_replace_open_charges` | p_tenant_id uuid, p_request_id uuid, p_kind text | void | yes |
| `fn_request_network` |  | text | no |
| `fn_require_admin_manager` |  | void | yes |
| `fn_require_company_owner` | p_tenant_id uuid | void | yes |
| `fn_require_owner` | p_business_id uuid | void | yes |
| `fn_require_platform_admin` |  | void | yes |
| `fn_reserved_website_slug` | p_slug text | boolean | no |
| `fn_restore_merge` | p_table text, p_tenant_id uuid, p_apply boolean, p_cols text[], p_bypass boolean | jsonb | no |
| `fn_revoke_used_join_code` | p_request_id uuid | void | no |
| `fn_rider_accept_one` | p_source text, p_id uuid | void | yes |
| `fn_rider_owed` | p_business_id uuid, p_id uuid | TABLE(kind text, item_id uuid, rider_id uuid, rider_name text, rider_key text, r | yes |
| `fn_rider_pay_items` | p_business_id uuid | TABLE(kind text, item_id uuid, rider_key text, rider_id uuid, rider_name text, r | yes |
| `fn_rider_release_one` | p_source text, p_id uuid | void | yes |
| `fn_rider_update_one` | p_source text, p_id uuid, p_status text | void | yes |
| `fn_role_has_permission` | p_business_id uuid, p_role text, p_permission text | boolean | yes |
| `fn_role_limit` | p_business_id uuid, p_role text | numeric | yes |
| `fn_run_pending_action` | r platform_pending_actions | boolean | yes |
| `fn_sale_mpesa_proven` | p_sale_id uuid | numeric | yes |
| `fn_sale_paystack_recount` | p_sale_id uuid | void | yes |
| `fn_sale_till_linked` | p_sale_id uuid | numeric | yes |
| `fn_savable_product` | p_product_id uuid, p_business_id uuid | text | yes |
| `fn_saved_list` | p_account_id uuid, p_business_id uuid | uuid[] | yes |
| `fn_schedule_user` | p_employee_id uuid | uuid | yes |
| `fn_seed_expense_categories` | p_business_id uuid | void | yes |
| `fn_seed_petty_cash_categories` | p_business_id uuid | void | yes |
| `fn_set_branch_addon` | p_business_id uuid, p_addon text, p_active_until timestamp with time zone | void | yes |
| `fn_settle_online_order_airtel` | p_airtel_id uuid | text | yes |
| `fn_settle_online_order_card` | p_card_id uuid | text | yes |
| `fn_shift_report_text` | p_shift_id uuid, p_end timestamp with time zone, p_note text | text | yes |
| `fn_shop_tenant` | p_slug text | uuid | yes |
| `fn_shop_today` | p_business_id uuid | date | yes |
| `fn_shopper_account` | p_what text | customer_accounts | yes |
| `fn_signin_company_hosts` | p_company_key uuid | text[] | yes |
| `fn_signin_company_key` | p_business_id uuid | uuid | yes |
| `fn_signin_sync` | p_company_key uuid, p_reason text | void | yes |
| `fn_spending` | p_business_id uuid | SETOF expenses | yes |
| `fn_stamp_open_work` | p_rows jsonb, p_module text, p_business_id uuid, p_branch text | jsonb | no |
| `fn_stock_value_gap` | p_product_id uuid, p_old_stock numeric, p_old_cost numeric, p_booked numeric, p_reason text, p_ref text, p_who text | numeric | yes |
| `fn_subscription_mail` | p_tenant_id uuid, p_kind text, p_payload jsonb, p_dedupe text | void | yes |
| `fn_support_close` | p_business_id uuid, p_by text | boolean | yes |
| `fn_support_grant_open` | p_business_id uuid | support_grants | yes |
| `fn_support_label` |  | text | yes |
| `fn_support_log` | p_business_id uuid, p_action text, p_details jsonb | void | yes |
| `fn_sync_employee` | p_business_id uuid, p_user_id uuid | uuid | yes |
| `fn_take_recipe` | p_business_id uuid, p_product_id uuid, p_qty numeric, p_ref text, p_who text | numeric | no |
| `fn_team_member_json` | p_employee_id uuid | jsonb | yes |
| `fn_tenant_plan` | p_tenant_id uuid | jsonb | yes |
| `fn_tenant_staff_pending` | p_tenant_id uuid, p_exclude_invitation uuid | integer | yes |
| `fn_tenant_staff_used` | p_tenant_id uuid, p_exclude_user uuid | integer | yes |
| `fn_tenant_storage_used` | p_tenant uuid | bigint | yes |
| `fn_transfer_dispatch` | p_transfer_id uuid | jsonb | yes |
| `fn_transfer_go` | p_transfer_id uuid | jsonb | yes |
| `fn_transfer_value` | p_transfer_id uuid | numeric | yes |
| `fn_try_jsonb` | p_text text, p_fallback jsonb | jsonb | no |
| `fn_unsubscribe_promotions` | p_customer_id uuid | boolean | yes |
| `fn_user_has_permission` | p_business_id uuid, p_user_id uuid, p_permissions text[] | boolean | yes |
| `fn_valid_timezone` | p text | boolean | no |
| `fn_wallet_pays_debt` | p_customer_id uuid, p_recorded_by text | numeric | yes |
| `fn_website_apply` | p_business_id uuid, p_doc jsonb | void | yes |
| `fn_website_brand_public` | p_business_id uuid | jsonb | yes |
| `fn_website_check_document` | p_business_id uuid, p_doc jsonb | text | yes |
| `fn_website_clean_document` | p_business_id uuid, p_doc jsonb, p_onto_draft boolean | jsonb | yes |
| `fn_website_home_host` | p_business_id uuid | text | yes |
| `fn_website_live_document` | p_business_id uuid | jsonb | yes |
| `fn_website_published_info` | p_business_id uuid | jsonb | yes |
| `fn_website_record_version` | p_business_id uuid, p_kind text, p_note text | integer | yes |
| `fn_website_shop` | p_business_id uuid | jsonb | yes |
| `get_finance_report_till` | p_business_id uuid, p_start timestamp with time zone, p_end timestamp with time zone | jsonb | yes |
| `has_module` | p_business_id uuid, p_module text | boolean | yes |
| `invite_guess_key` |  | text | no |
| `invite_guesses_left` |  | boolean | yes |
| `kra_next_invoice_no` | p_business_id uuid | integer | yes |
| `log_mpesa_payment` | p_checkout_request_id text, p_merchant_request_id text, p_phone text, p_amount numeric, p_status text, p_receipt_number text, p_business_id uuid, p_raw_callback | void | yes |
| `log_security_event` | p_kind text, p_source text, p_ip text | void | yes |
| `maintenance_status_json` |  | jsonb | yes |
| `ops_watchdog_abuse_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_core_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_heartbeat` |  | jsonb | yes |
| `ops_watchdog_pre_backup_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_pre_backup_email_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_pre_kra_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_pre_kra_stock_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_pre_maintenance_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_pre_signin_checks` |  | TABLE(check_key text, problem text) | yes |
| `ops_watchdog_storage_checks` |  | TABLE(check_key text, problem text) | yes |
| `otp_after_password_reset` | p_auth_user_id uuid | void | yes |
| `otp_check` | p_email text, p_type text, p_code text, p_consume boolean | boolean | yes |
| `otp_confirm_signup` | p_email text | void | yes |
| `otp_issue` | p_email text, p_type text, p_code text | boolean | yes |
| `otp_issue_wait` | p_email text, p_type text, p_code text | integer | yes |
| `otp_lookup_user` | p_email text | TABLE(auth_user_id uuid, user_name text) | yes |
| `otp_release` | p_email text, p_type text, p_code text | void | yes |
| `platform_attempt_failed` | p_reference text, p_reason text | void | yes |
| `platform_attempt_url` | p_reference text, p_url text | void | yes |
| `platform_remind_waiting` |  | integer | yes |
| `platform_renewal_card` | p_charge_id uuid | jsonb | yes |
| `platform_save_card` | p_reference text, p_authorization jsonb, p_email text | text | yes |
| `platform_set_plan` | p_tenant_id uuid, p_plan_code text, p_status text, p_billing_cycle text, p_period_end timestamp with time zone, p_note text | jsonb | yes |
| `platform_settle_paystack` | p_reference text, p_amount numeric, p_provider_fee numeric, p_channel text, p_currency text, p_paystack_id text | jsonb | yes |
| `platform_start_attempt` | p_charge_id uuid, p_channel text, p_phone text, p_reference text, p_user uuid, p_auto boolean, p_save_card boolean | jsonb | yes |
| `purge_security_data` |  | integer | yes |
| `rate_limit_bump` | p_key text, p_window_seconds integer | integer | yes |
| `rate_limit_clear` | p_key text | void | yes |
| `rate_limit_peek` | p_key text, p_limit integer, p_window_seconds integer | boolean | yes |
| `rate_limit_wait` | p_key text, p_limit integer, p_window_seconds integer | integer | yes |
| `record_order_checkout` | p_order_id uuid, p_checkout_request_id text, p_merchant_request_id text, p_phone text | void | yes |
| `record_paystack_payout` | p_business_id uuid, p_settlement_id text, p_settled_on date, p_references text[] | numeric | yes |
| `record_till_payment` | p_raw jsonb, p_business_id uuid | text | yes |
| `refresh_dashboard_snapshot` | p_business_id uuid, p_date date, p_timeframe text | void | yes |
| `request_ip` |  | text | no |
| `ring_regular_orders` |  | integer | yes |
| `run_company_purges` |  | integer | yes |
| `run_customer_portal_daily` |  | integer | yes |
| `run_data_exports` |  | void | yes |
| `run_data_retention` |  | jsonb | yes |
| `run_email_broadcasts` |  | void | yes |
| `run_email_drain` |  | void | yes |
| `run_email_schedules` | p_now timestamp with time zone | integer | yes |
| `run_guest_login_cleanup` | p_older_than interval | integer | yes |
| `run_kra_drain` |  | void | yes |
| `run_maintenance_jobs` |  | void | yes |
| `run_marketing_jobs` |  | jsonb | yes |
| `run_ops_watchdog` | p_send_all boolean | integer | yes |
| `run_payment_sweep` |  | void | yes |
| `run_paystack_payouts` |  | void | yes |
| `run_platform_pending_actions` |  | integer | yes |
| `run_referral_jobs` |  | integer | yes |
| `run_subscription_renewals` |  | jsonb | yes |
| `run_support_cleanup` |  | integer | yes |
| `run_unpaid_company_cleanup` |  | integer | yes |
| `run_unverified_signup_cleanup` | p_older_than interval | integer | yes |
| `run_website_visit_cleanup` |  | integer | yes |
| `sd_customer` | p_business_id uuid, p_customer_id uuid | customers | yes |
| `sd_invoice_refresh` | p_invoice_id uuid | void | yes |
| `sd_lines_json` | p_table text, p_fk text, p_id uuid | jsonb | yes |
| `sd_next_no` | p_business_id uuid, p_kind text, p_date date | text | yes |
| `sd_norm_lines` | p_business_id uuid, p_lines jsonb | jsonb | yes |
| `sd_order_refresh` | p_order_id uuid | void | yes |
| `sd_order_totals` | p_order_id uuid | void | yes |
| `set_backup_status_key` | p_key text | void | yes |
| `settle_card_payment` | p_reference text, p_success boolean, p_amount_paid numeric, p_provider_reference text, p_card_brand text, p_card_last4 text, p_failure_reason text, p_raw jsonb | text | yes |
| `settle_paystack_card` | p_reference text, p_success boolean, p_amount_paid numeric, p_fee numeric, p_provider_reference text, p_card_brand text, p_card_last4 text, p_paid_method text,  | text | yes |
| `settle_paystack_prompt` | p_reference text, p_success boolean, p_amount numeric, p_fee numeric, p_raw jsonb | text | yes |
| `shopper_login_add` | p_slug text, p_email text, p_auth_user uuid, p_google_sub text | void | yes |
| `shopper_login_find` | p_slug text, p_email text | uuid | yes |
| `shopper_login_find_google` | p_slug text, p_sub text | uuid | yes |
| `staff_google_find` | p_email text | jsonb | yes |
| `staff_google_finish` | p_auth_user_id uuid, p_sub text, p_scrub boolean | void | yes |
| `staff_phone_taken` | p_phone text | boolean | yes |
| `stock_period_report_core` | p_business_id uuid, p_from timestamp with time zone, p_to timestamp with time zone | jsonb | yes |
| `verify_signup_otp` | p_email text, p_code text | boolean | yes |
| `website_brand_save` | p_business_id uuid, p_brand jsonb | jsonb | yes |
| `website_domains_recheck` |  | void | yes |
