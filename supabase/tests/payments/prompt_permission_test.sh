#!/bin/bash
# Who may prompt for money that isn't a sale, and who may approve a typed code (20261231050).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/prompt_permission_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
declare -A U=([owner]=a0 [mgr]=a1 [cash]=a2)
q(){ sql "select public.fn_user_has_permission('b1000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000${U[$1]}',ARRAY['$2'])"; }
eq "owner prompts for debts"     "$(q owner payments.prompt_debt)"  "t"
eq "manager prompts for debts"   "$(q mgr payments.prompt_debt)"    "t"
eq "manager approves codes"      "$(q mgr payments.approve_code)"   "t"
eq "cashier can't prompt a debt" "$(q cash payments.prompt_debt)"   "f"
eq "cashier can't approve"       "$(q cash payments.approve_code)"  "f"
echo "$PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
