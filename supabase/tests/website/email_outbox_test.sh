#!/bin/bash
# Automatic customer emails (20261218003): every order step queues one email, opt-outs are kept,
# the welcome goes once after confirmation, campaign adverts only to opted-in customers, and the
# sender's claim/retry rules. Local test build only .
#   C=supabase_db_isms-seedtest bash supabase/tests/website/email_outbox_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[ann]=a5100000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
P=d5100000-0000-0000-0000-000000000000
CA=c5100000-0000-0000-0000-000000000000
W=a6900000-0000-0000-0000-000000000000
order(){ as ann "select place_online_order('[{\"productId\":\"$P\",\"quantity\":$1}]'::jsonb, 'pickup', null, null)"; }
mail(){ sql "select $2 from email_outbox where order_id='$1' and kind='$3'"; }
pay(){ sql "insert into mpesa_transactions (business_id, amount, phone, status, online_order_id, checkout_request_id, merchant_request_id) values ('$B1', $2, '254712510000', 'Pending', '$1', 'ck_$1', 'mr_$1') on conflict do nothing;
select confirm_online_order_payment('ck_$1', 0, $2, 'RCP$3', '{}'::jsonb)" | tail -1; }

sql "update businesses set website_slug='mainshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('${UID_OF[ann]}','ann@t.test','authenticated','authenticated') on conflict do nothing;
insert into customers (id, business_id, name, phone) values ('$CA','$B1','Ann Web','0712510000') on conflict do nothing;
insert into customer_accounts (id, business_id, customer_id, name, phone) values ('${UID_OF[ann]}','$B1','$CA','Ann Web','0712510000') on conflict do nothing;
insert into products (id, business_id, name, category, price, cost, stock, show_on_website) values ('$P','$B1','Eggs tray','Eggs',400,300,100,true)
  on conflict (id) do update set stock = 100, show_on_website = true, deleted_at = null;
update customers set notify_service = true, notify_promotions = false, email = 'ann@t.test' where id='$CA';
update customer_accounts set email = 'ann@t.test' where id='${UID_OF[ann]}';
delete from online_orders where account_id='${UID_OF[ann]}'; delete from email_outbox;
update customers set notify_promotions = false where business_id='$B1' and id <> '$CA';
delete from customers where email in ('nooffers@t.test','yes@t.test');" >/dev/null

echo "--- order placed"
O=$(order 2); ok "Ann orders 2 trays" "$O"
eq "one 'order placed' email to Ann" "$(sql "select count(*)||' '||to_email||' '||status||' '||purpose from email_outbox where order_id='$O' group by to_email, status, purpose")" "1 ann@t.test queued service"
eq "it carries the real total, not the placeholder" "$(mail $O "payload->>'total'" order_placed)" "800.00"
eq "and the items" "$(mail $O "payload->'items'->0->>'name'||' x'||(payload->'items'->0->>'quantity')" order_placed)" "Eggs tray x2"
eq "and the shop" "$(mail $O "payload->'shop'->>'name'" order_placed)" "Main"

echo "--- payment and progress"
eq "M-Pesa pays it" "$(pay $O 800 1)" "paid"
eq "a 'payment received' email with the receipt number" "$(mail $O "(payload->>'paymentReference')||' '||(payload->>'receiptNumber' is not null)" payment_received)" "RCP1 true"
eq "a replayed callback sends nothing more" "$(pay $O 800 1 >/dev/null; sql "select count(*) from email_outbox where order_id='$O'")" "2"
as owner "select staff_update_online_order('$O','preparing')" >/dev/null
eq "being prepared" "$(mail $O "count(*)" order_preparing)" "1"
as owner "select staff_update_online_order('$O','ready_for_pickup')" >/dev/null
eq "ready for pickup" "$(mail $O "count(*)" ready_for_pickup)" "1"
as owner "select staff_update_online_order('$O','completed')" >/dev/null
eq "completed" "$(mail $O "count(*)" order_completed)" "1"
eq "and 'rate us' a day later" "$(mail $O "send_after > now() + interval '23 hours'" review_request)" "t"

echo "--- cancelled and failed"
O2=$(order 1)
sql "update online_orders set hold_expires_at = now() - interval '1 minute' where id='$O2'; select fn_expire_order_holds()" >/dev/null
eq "an ended hold emails why" "$(mail $O2 "payload->>'cancelReason'" order_cancelled)" "hold_expired"
O3=$(order 1)
sql "insert into mpesa_transactions (business_id, amount, phone, status, online_order_id, checkout_request_id, merchant_request_id) values ('$B1', 400, '254712510000', 'Pending', '$O3', 'ck_$O3', 'mr_$O3'); select confirm_online_order_payment('ck_$O3', 1032, null, null, '{}'::jsonb)" >/dev/null
eq "a failed payment emails 'try again'" "$(mail $O3 "count(*)" payment_failed)" "1"

echo "--- the customer's choices"
sql "update customers set notify_service = false where id='$CA'" >/dev/null
O4=$(order 1)
eq "order emails turned off: kept as skipped, never sent" "$(mail $O4 "status" order_placed)" "skipped"
sql "update customers set notify_service = true where id='$CA'" >/dev/null

echo "--- welcome"
sql "delete from customer_accounts where id='$W'; delete from public.users where auth_user_id='$W'; delete from auth.users where id='$W'; delete from customers where email='wel@signup.test';
insert into auth.users (id, email, aud, role, raw_user_meta_data) values ('$W','wel@signup.test','authenticated','authenticated','{\"account_type\":\"customer\",\"shop_slug\":\"mainshop\",\"name\":\"Wel Come\",\"customer_phone\":\"0712690000\"}'::jsonb)" >/dev/null
eq "no welcome before the email is confirmed" "$(sql "select count(*) from email_outbox where account_id='$W'")" "0"
sql "update auth.users set email_confirmed_at = now() where id='$W'" >/dev/null
eq "one welcome after confirming" "$(sql "select count(*)||' '||kind||' '||status from email_outbox where account_id='$W' group by kind, status")" "1 welcome queued"
sql "update auth.users set email_confirmed_at = null where id='$W'; update auth.users set email_confirmed_at = now() where id='$W'" >/dev/null
eq "never twice" "$(sql "select count(*) from email_outbox where account_id='$W'")" "1"

echo "--- advert emails"
sql "update customers set notify_promotions = true where id='$CA';
insert into customers (business_id, name, phone, email, notify_promotions) values ('$B1','No Offers','0712690001','nooffers@t.test', false), ('$B1','Yes Offers','0712690002','YES@t.test ', true);
insert into marketing_campaigns (id, business_id, name, starts_at, state, discount_label, cta_kind, landing_slug)
values ('f1000000-0000-0000-0000-000000000000','$B1','December deals', now() - interval '1 day','live','20% off','landing','december') on conflict (id) do update set state='live';" >/dev/null
CMP=f1000000-0000-0000-0000-000000000000
eq "the audience is the opted-in customers with an email" "$(as owner "select staff_campaign_email_info('$CMP')->>'audience'")" "2"
eq "queueing emails them" "$(as owner "select staff_queue_campaign_email('$CMP')")" "2"
eq "again adds nobody" "$(as owner "select staff_queue_campaign_email('$CMP')")" "0"
eq "addresses are cleaned" "$(sql "select string_agg(to_email, ',' order by to_email) from email_outbox where campaign_id='$CMP'")" "ann@t.test,yes@t.test"
has "a cashier can't" "$(as cash "select staff_queue_campaign_email('$CMP')")" "permission"
sql "update marketing_campaigns set state='draft' where id='$CMP'" >/dev/null
has "a draft can't be emailed" "$(as owner "select staff_queue_campaign_email('$CMP')")" "Only a live campaign"
eq "unsubscribing drops adverts not yet sent" "$(sql "select fn_unsubscribe_promotions('$CA'); select status from email_outbox where campaign_id='$CMP' and customer_id='$CA'" | tail -1)" "skipped"
eq "and turns offers off" "$(sql "select notify_promotions from customers where id='$CA'")" "f"

echo "--- sending"
sql "update email_outbox set send_after = now() where kind='review_request'" >/dev/null
eq "with the advert cap used up, only order and account emails are claimed" "$(sql "select string_agg(distinct purpose, ',' order by purpose) from fn_email_claim_batch(50, 0)")" "account,service"
eq "claimed rows are 'sending'" "$(sql "select count(*) from email_outbox where status='sending'")" "$(sql "select count(*) from email_outbox where status='sending' and attempts=1")"
eq "a second sender gets nothing more of them" "$(sql "select count(*) from fn_email_claim_batch(50, 0)")" "0"
ID=$(sql "select id from email_outbox where order_id='$O' and kind='order_placed'")
sql "select fn_email_mark('$ID','failed',null,'Resend 500')" >/dev/null
eq "a failure waits and tries again" "$(sql "select status||' '||(next_attempt_at > now() + interval '1 minute') from email_outbox where id='$ID'")" "queued true"
sql "update email_outbox set attempts = 5, status = 'sending' where id='$ID'; select fn_email_mark('$ID','failed',null,'Resend 500')" >/dev/null
eq "after 5 tries it gives up" "$(sql "select status from email_outbox where id='$ID'")" "failed"
eq "the watchdog reports it" "$(sql "select problem is not null from ops_watchdog_checks() where check_key='email:delivery'")" "t"
ID2=$(sql "select id from email_outbox where order_id='$O' and kind='payment_received'")
sql "select fn_email_mark('$ID2','sent','re_123',null)" >/dev/null
eq "a sent email records the provider id" "$(sql "select status||' '||provider_id||' '||(sent_at is not null) from email_outbox where id='$ID2'")" "sent re_123 true"
sql "update email_outbox set locked_until = now() - interval '1 minute' where status='sending'" >/dev/null
eq "a row stuck in sending is taken again" "$(sql "select count(*) > 0 from fn_email_claim_batch(50, 0)")" "t"
eq "the adverts go once there is room under the cap" "$(sql "select string_agg(distinct purpose, ',') from fn_email_claim_batch(50, 80)")" "promotion"

echo "--- access"
has "staff can't read the outbox" "$(as owner "select count(*) from email_outbox")" "permission denied"
has "nor anyone signed out" "$(sql "SET role anon; select count(*) from email_outbox")" "permission denied"
has "the app can't claim emails" "$(as owner "select * from fn_email_claim_batch(1, 1)")" "permission denied"
has "or unsubscribe someone" "$(as owner "select fn_unsubscribe_promotions('$CA')")" "permission denied"

echo "--- the migration runs twice"
out=$(docker exec -i $C psql -U postgres -q -d $DB -v ON_ERROR_STOP=1 -1 < "$HERE/../../migrations/20261218003_email_outbox.sql" 2>&1 | grep ERROR || true)
eq "second run" "$out" ""
eq "the watchdog still runs its older checks" "$(sql "select count(*) > 3 from ops_watchdog_checks()")" "t"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
