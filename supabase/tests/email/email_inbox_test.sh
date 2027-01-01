#!/bin/bash
# Email inbox (20261223002): mail sent to a business's addresses lands in the right mailbox and
# conversation, only the roles given a mailbox read it, replies go out through the outbox with an
# address that comes back, and spam stops a sender. Runs on the throwaway test database:
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/email_inbox_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
SUP=5e900000-0000-0000-0000-000000000000
D=in.test
receive(){ sql "select fn_email_inbox_receive('$1'::jsonb)"; }

sql "delete from email_inbox_blocks; delete from email_mailbox_settings; delete from email_threads;
delete from email_outbox where kind in ('inbox_reply','platform_inbox_reply');
set session_replication_role = replica; delete from platform_admins where auth_user_id = 'a0000000-0000-0000-0000-000000000000'; set session_replication_role = origin;
update platform_settings set email_inbound_domain = null;
-- Its own customer and supplier: each test file gets a fresh database in run-db-tests.sh.
insert into customers (id, business_id, name, phone, email)
values ('c1e00000-0000-0000-0000-000000000000', '$B1', 'Alice Buyer', '+254700000123', 'alice@t.test') on conflict (id) do nothing;
insert into suppliers (id, business_id, name, phone, product_supplied, email)
values ('$SUP', '$B1', 'Dairy Supplies', '+254700000456', 'Milk', 'orders@dairy.test') on conflict (id) do nothing;" >/dev/null
KEY=$(sql "select email_inbox_key from businesses where id='$B1'")
KEY2=$(sql "select email_inbox_key from businesses where id='$B2'")
eq "every business has a 10-character inbox key" "${#KEY}" "10"

echo "--- receiving needs a domain"
has "nothing is kept while receiving is off" "$(receive "{\"from\":\"alice@t.test\",\"to\":[\"orders+$KEY@$D\"],\"subject\":\"Hi\"}")" "Receiving is off"
has "a manager can't set the domain" "$(as mgr "select email_inbox_set_domain('$D')")" "Only platform admins"
sql "set session_replication_role = replica; insert into platform_admins (auth_user_id) values ('a0000000-0000-0000-0000-000000000000') on conflict do nothing" >/dev/null
has "a bad domain is refused" "$(as owner "select email_inbox_set_domain('not a domain')")" "Enter a domain"
ok "a platform admin sets it" "$(as owner "select email_inbox_set_domain('IN.test ')")"
eq "stored lower-case" "$(sql "select email_inbound_domain from platform_settings")" "$D"
eq "business emails now carry the inbox key" "$(sql "select fn_email_shop('$B1')->>'inboxKey'")" "$KEY"
eq "the platform knows its inbound domain" "$(sql "select fn_email_platform()->>'inboundDomain'")" "$D"

echo "--- routing"
R=$(receive "{\"providerId\":\"p1\",\"from\":\"Alice@T.test\",\"fromName\":\"Alice\",\"to\":[\"orders+$KEY@$D\",\"someone@else.test\"],\"subject\":\"Where is my order?\",\"text\":\"It has not come.\",\"messageId\":\"<m1@t.test>\",\"attachments\":[{\"filename\":\"photo of box.jpg\",\"contentType\":\"image/jpeg\",\"bytes\":1200}]}")
eq "stored once (the other domain is ignored)" "$(jq -r '.stored|length' <<<"$R")" "1"
T1=$(jq -r '.stored[0].threadId' <<<"$R")
eq "in B1's Orders mailbox" "$(sql "select business_id||' '||mailbox from email_threads where id='$T1'")" "$B1 orders"
eq "linked to the customer with that email" "$(sql "select customer_id is not null from email_threads where id='$T1'")" "t"
eq "the file path is safe" "$(jq -r '.stored[0].files[0].path' <<<"$R" | sed 's#.*/##')" "1-photo_of_box.jpg"
has "the same email again is not stored twice" "$(receive "{\"providerId\":\"p1\",\"from\":\"alice@t.test\",\"to\":[\"orders+$KEY@$D\"],\"subject\":\"Where is my order?\"}")" "already stored"
R=$(receive "{\"providerId\":\"p2\",\"from\":\"alice@t.test\",\"to\":[\"orders+$KEY@$D\"],\"subject\":\"Re: where is my order?\",\"text\":\"Still waiting.\"}")
eq "a Re: with the same subject joins the conversation" "$(jq -r '.stored[0].threadId' <<<"$R")" "$T1"
R=$(receive "{\"providerId\":\"p3\",\"from\":\"bob@t.test\",\"to\":[\"orders+$KEY@$D\"],\"subject\":\"Other subject\",\"inReplyTo\":\"<m1@t.test>\"}")
eq "an answer to a stored message joins its conversation" "$(jq -r '.stored[0].threadId' <<<"$R")" "$T1"
R=$(receive "{\"providerId\":\"p4\",\"from\":\"carol@t.test\",\"to\":[\"nonsense+$KEY@$D\"],\"subject\":\"Hello\"}")
T2=$(jq -r '.stored[0].threadId' <<<"$R")
eq "an unknown mailbox goes to Support" "$(sql "select mailbox from email_threads where id='$T2'")" "support"
has "an unknown business key is refused" "$(receive "{\"providerId\":\"p5\",\"from\":\"x@t.test\",\"to\":[\"support+0000000000@$D\"],\"subject\":\"x\"}")" "unknown business"
R=$(receive "{\"providerId\":\"p6\",\"from\":\"d@t.test\",\"to\":[\"support@$D\"],\"subject\":\"Platform question\"}")
TP=$(jq -r '.stored[0].threadId' <<<"$R")
eq "a plain address is the platform's inbox" "$(sql "select coalesce(business_id::text,'platform') from email_threads where id='$TP'")" "platform"
R=$(receive "{\"providerId\":\"p7\",\"from\":\"orders@dairy.test\",\"to\":[\"purchasing+$KEY@$D\"],\"subject\":\"PO 12\"}")
eq "a supplier's email is linked to the supplier" "$(sql "select supplier_id from email_threads where id='$(jq -r '.stored[0].threadId' <<<"$R")'")" "$SUP"
R=$(receive "{\"providerId\":\"p8\",\"from\":\"e@t.test\",\"to\":[\"info+$KEY2@$D\"],\"subject\":\"Branch two\"}")
TB2=$(jq -r '.stored[0].threadId' <<<"$R")

echo "--- who reads what"
# A Cashier gets no business inbox by default (owner's decision, 20261231107); the owner gives
# B1's Cashier role the inbox on the Roles screen, so the mailbox rules below can be checked.
eq "a default Cashier reads no mailbox" "$(as cash "select coalesce(cardinality(fn_email_my_mailboxes('$B1')), 0)")" "0"
sql "insert into role_permissions (business_id, role, permission, granted)
values ('$B1', 'Cashier', 'email.inbox', true), ('$B1', 'Cashier', 'email.reply', true)
on conflict (business_id, role, permission) do update set granted = true" >/dev/null
eq "the cashier reads Orders only (B1)" "$(as cash "select string_agg(m, ',') from unnest(fn_email_my_mailboxes('$B1')) m")" "orders"
eq "the cashier sees the Orders conversation" "$(as cash "select count(*) from jsonb_array_elements(email_inbox_threads('$B1', null, 'all'))")" "1"
has "the cashier can't open a Support conversation" "$(as cash "select email_inbox_thread('$T2')")" "not found"
eq "row security shows the cashier only Orders" "$(as cash "select string_agg(distinct mailbox, ',') from email_threads")" "orders"
has "a rider has no mailbox" "$(as rider "select email_inbox_overview('$B1')")" "access to any mailbox"
eq "the rider's table read is empty" "$(as rider "select count(*) from email_threads")" "0"
eq "the manager reads Support and Purchasing" "$(as mgr "select count(*) from jsonb_array_elements(email_inbox_threads('$B1', null, 'all'))")" "3"
eq "the manager doesn't see Team (owners only)" "$(as mgr "select 'team' = any(fn_email_my_mailboxes('$B1'))")" "f"
eq "the owner sees every mailbox" "$(as owner "select jsonb_array_length(email_inbox_overview('$B1')->'mailboxes')")" "11"
eq "the owner's address for Orders" "$(as owner "select x->>'address' from jsonb_array_elements(email_inbox_overview('$B1')->'mailboxes') x where x->>'mailbox'='orders'")" "orders+$KEY@$D"
eq "another branch's mail stays there" "$(as mgr "select count(*) from jsonb_array_elements(email_inbox_threads('$B2', null, 'all'))")" "0"
has "B1's manager can't open B2's conversation" "$(as mgr "select email_inbox_thread('$TB2')")" "not found"
eq "the platform inbox is for platform admins" "$(as mgr "select count(*) from email_threads where business_id is null")" "0"
eq "a platform admin reads it" "$(as owner "select count(*) from jsonb_array_elements(email_inbox_threads(null, null, 'all'))")" "1"
has "anon can't read the inbox" "$(sql "set role anon; select email_inbox_threads('$B1')")" "permission denied"

echo "--- unread counter"
eq "the cashier has 1 unread" "$(as cash "select email_inbox_unread_count('$B1')")" "1"
ok "the cashier opens it" "$(as cash "select email_inbox_thread('$T1')->>'subject'")"
eq "now 0 unread" "$(as cash "select email_inbox_unread_count('$B1')")" "0"
eq "still unread for the manager" "$(as mgr "select (select count(*) from jsonb_array_elements(email_inbox_threads('$B1', 'orders', 'unread')))")" "1"
ok "mark as unread" "$(as cash "select email_inbox_mark_unread('$T1')")"
eq "1 unread again" "$(as cash "select email_inbox_unread_count('$B1')")" "1"

echo "--- replying"
has "a rider can't reply" "$(as rider "select email_inbox_reply('$T1', 'hi')")" "can't answer"
has "an empty reply is refused" "$(as cash "select email_inbox_reply('$T1', '  ')")" "Write a reply"
R=$(as cash "select email_inbox_reply('$T1', 'It leaves at 3pm.')" | tail -1)
eq "the reply is queued" "$(jq -r '.status' <<<"$R")" "queued"
TOKEN=$(sql "select token from email_threads where id='$T1'")
eq "it comes back to this conversation" "$(sql "select payload->'inbox'->>'replyTo' from email_outbox where kind='inbox_reply' order by created_at desc limit 1")" "orders+$KEY.$TOKEN@$D"
eq "no In-Reply-To when the last email had no id" "$(sql "select coalesce(payload->'inbox'->>'inReplyTo','none') from email_outbox where kind='inbox_reply' order by created_at desc limit 1")" "none"
eq "subject starts with Re:" "$(sql "select payload->>'subject' from email_outbox where kind='inbox_reply' order by created_at desc limit 1")" "Re: Where is my order?"
eq "to the person who wrote" "$(sql "select to_email from email_outbox where kind='inbox_reply' order by created_at desc limit 1")" "alice@t.test"
eq "the reply is in the conversation, linked to the outbox" "$(sql "select count(*) from email_messages where thread_id='$T1' and direction='out' and outbox_id is not null")" "1"
eq "the reply shows its sending status" "$(as cash "select m->>'status' from jsonb_array_elements(email_inbox_thread('$T1')->'messages') m where m->>'direction'='out'")" "queued"
R=$(receive "{\"providerId\":\"p9\",\"from\":\"alice@t.test\",\"to\":[\"orders+$KEY.$TOKEN@$D\"],\"subject\":\"Totally new words\",\"text\":\"Thanks\"}")
eq "the customer's answer to the reply joins by token" "$(jq -r '.stored[0].threadId' <<<"$R")" "$T1"
R=$(as owner "select email_inbox_reply('$TP', 'We will call you.')" | tail -1)
eq "a platform reply uses the platform kind" "$(sql "select kind||' '||coalesce(payload->'inbox'->>'replyTo','') from email_outbox where kind='platform_inbox_reply' order by created_at desc limit 1")" "platform_inbox_reply support+$(sql "select token from email_threads where id='$TP'")@$D"

echo "--- done, spam"
ok "the cashier marks it done" "$(as cash "select email_inbox_set_status('$T1', 'closed')")"
eq "done conversations leave the badge" "$(as cash "select email_inbox_unread_count('$B1')")" "0"
receive "{\"providerId\":\"p10\",\"from\":\"alice@t.test\",\"to\":[\"orders+$KEY@$D\"],\"subject\":\"Where is my order?\",\"text\":\"One more thing\"}" >/dev/null
eq "new mail reopens it" "$(sql "select status from email_threads where id='$T1'")" "open"
ok "the manager marks Carol as spam" "$(as mgr "select email_inbox_set_status('$T2', 'spam')")"
has "Carol's next email isn't kept" "$(receive "{\"providerId\":\"p11\",\"from\":\"carol@t.test\",\"to\":[\"support+$KEY@$D\"],\"subject\":\"again\"}")" "marked as spam"
has "can't reply to spam" "$(as mgr "select email_inbox_reply('$T2', 'hi')")" "marked as spam"
ok "moving it back lets her write again" "$(as mgr "select email_inbox_set_status('$T2', 'open')")"
eq "the block is gone" "$(sql "select count(*) from email_inbox_blocks where email='carol@t.test'")" "0"

echo "--- mailbox roles"
has "a manager can't change who reads a mailbox" "$(as mgr "select email_inbox_save_mailbox('$B1', 'orders', '{Manager}')")" "ERROR"
ok "the owner takes Orders away from cashiers" "$(as owner "select email_inbox_save_mailbox('$B1', 'orders', '{Manager,Owner,Nonsense}')")"
eq "only real staff roles are kept" "$(sql "select roles::text from email_mailbox_settings where business_id='$B1' and mailbox='orders'")" "{Manager}"
has "the cashier lost the Orders mailbox" "$(as cash "select email_inbox_overview('$B1')")" "access to any mailbox"
eq "and the table read is empty" "$(as cash "select count(*) from email_threads")" "0"
ok "the owner gives it back" "$(as owner "select email_inbox_save_mailbox('$B1', 'orders', '{Manager,Cashier}')")"
ok "the owner sends replies to their own address" "$(as owner "select email_inbox_save_settings('$B1', false)")"
eq "then business emails carry no inbox key" "$(sql "select coalesce(fn_email_shop('$B1')->>'inboxKey', 'none')")" "none"
as owner "select email_inbox_save_settings('$B1', true)" >/dev/null

echo "--- files"
FILE=$(sql "select path from email_message_files limit 1")
eq "a file not yet stored can't be opened" "$(as owner "select fn_email_file_readable('$FILE')")" "f"
sql "update email_message_files set stored = true where path = '$FILE'" >/dev/null
eq "stored, the owner can open it" "$(as owner "select fn_email_file_readable('$FILE')")" "t"
eq "a rider can't" "$(as rider "select fn_email_file_readable('$FILE')")" "f"

echo "--- flood"
for i in $(seq 1 30); do receive "{\"providerId\":\"f$i\",\"from\":\"flood@t.test\",\"to\":[\"info+$KEY@$D\"],\"subject\":\"spam $i\"}" >/dev/null; done
has "the 31st email in an hour from one sender is dropped" "$(receive "{\"providerId\":\"f31\",\"from\":\"flood@t.test\",\"to\":[\"info+$KEY@$D\"],\"subject\":\"spam 31\"}")" "too many"

sql "update platform_settings set email_inbound_domain = null; set session_replication_role = replica; delete from platform_admins where auth_user_id = 'a0000000-0000-0000-0000-000000000000'" >/dev/null
echo "passed $PASS, failed $FAIL"
[ "$FAIL" -eq 0 ]
