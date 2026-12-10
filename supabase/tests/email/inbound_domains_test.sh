#!/bin/bash
# Receiving for several domains (20261231025): mail to any receiving domain is filed like the main
# one, and mail that can't be filed is kept in email_inbox_unfiled, never dropped silently.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/inbound_domains_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
receive(){ sql "select fn_email_inbox_receive('$1'::jsonb)"; }
sql "delete from email_threads; delete from email_inbox_unfiled;
set session_replication_role = replica; insert into platform_admins (auth_user_id) values ('a0000000-0000-0000-0000-000000000000') on conflict do nothing; set session_replication_role = origin;" >/dev/null

echo "--- receiving off"
sql "update platform_settings set email_inbound_domain = null, email_inbound_extra_domains = '{}'" >/dev/null
receive '{"providerId":"u0","from":"a@x.test","to":["support@denso.co.ke"],"subject":"Off"}' >/dev/null
eq "kept as not filed while receiving is off" "$(sql "select count(*) from email_inbox_unfiled where provider_id='u0'")" "1"

echo "--- two domains"
ok "a platform admin sets the domains" "$(as owner "select email_inbox_set_domains(array['mail.denso.co.ke',' Denso.co.ke ','mail.denso.co.ke'])")"
eq "main domain is the first" "$(sql "select email_inbound_domain from platform_settings")" "mail.denso.co.ke"
eq "extra domains hold the rest, no duplicates" "$(sql "select email_inbound_extra_domains::text from platform_settings")" "{denso.co.ke}"
eq "admin reads both, main first" "$(as owner "select array_to_string(email_inbox_domains(), ',')")" "mail.denso.co.ke,denso.co.ke"
has "a manager can't set them" "$(as mgr "select email_inbox_set_domains(array['x.test'])")" "Only platform admins"
has "a bad domain is refused" "$(as owner "select email_inbox_set_domains(array['not a domain'])")" "Enter a domain"

R=$(receive '{"providerId":"u1","from":"Bob@x.test","to":["support@denso.co.ke"],"subject":"Help","text":"hi"}')
eq "mail to the extra domain is filed" "$(jq -r '.stored|length' <<<"$R")" "1"
eq "it lands in Support" "$(sql "select mailbox from email_threads where subject='Help'")" "support"
R=$(receive '{"providerId":"u2","from":"Bob@x.test","to":["hello@mail.denso.co.ke"],"subject":"Hello","text":"hi"}')
eq "an unknown name on the main domain goes to Support" "$(sql "select mailbox from email_threads where subject='Hello'")" "support"
receive '{"providerId":"u1","from":"Bob@x.test","to":["support@denso.co.ke"],"subject":"Help","text":"hi"}' >/dev/null
eq "the same email twice is stored once" "$(sql "select count(*) from email_messages where provider_id='u1' and direction='in'")" "1"
eq "a duplicate is not listed as not filed" "$(sql "select count(*) from email_inbox_unfiled where provider_id='u1'")" "0"

echo "--- not filed"
receive '{"providerId":"u3","from":"Bob@x.test","to":["x@other.test"],"subject":"Lost"}' >/dev/null
has "another domain is kept with its reason" "$(sql "select reason from email_inbox_unfiled where provider_id='u3'")" "not a receiving domain"
receive '{"providerId":"u4","from":"Bob@x.test","to":["orders+zzzzzzzzzz@denso.co.ke"],"subject":"Lost2"}' >/dev/null
has "an unknown business key is kept" "$(sql "select reason from email_inbox_unfiled where provider_id='u4'")" "unknown business"
has "the owner (platform admin) lists them" "$(as owner "select count(*)||' rows' from email_inbox_unfiled_list()")" "3 rows"
eq "a manager sees none" "$(as mgr "select count(*) from email_inbox_unfiled_list()")" "0"
echo "--- template drafts"
B1=b1000000-0000-0000-0000-000000000000
K=$(sql "select kind from email_kinds where identity='business' limit 1")
ok "a draft saves" "$(as owner "select email_admin_save_template_draft('$B1','$K','{\"subject\":\"Draft words\"}'::jsonb)")"
eq "the draft reads back" "$(as owner "select email_admin_get_template_draft('$B1','$K')->'fields'->>'subject'")" "Draft words"
eq "a draft changes nothing that is sent" "$(sql "select count(*) from email_template_overrides where business_id='$B1' and kind='$K'")" "0"
has "a cashier can't save one" "$(as cash "select email_admin_save_template_draft('$B1','$K','{}'::jsonb)")" "ERROR"
ok "using the words" "$(as owner "select email_admin_save_template('$B1','$K','{\"subject\":\"Live words\"}'::jsonb)")"
eq "using the words clears the draft" "$(sql "select count(*) from email_template_drafts where business_id='$B1' and kind='$K'")" "0"
echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
