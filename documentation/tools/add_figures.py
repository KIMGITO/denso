#!/usr/bin/env python3
"""Puts the screenshots of documentation/images/screens/ under their headings.

Idempotent: figures it already added (marked <!-- fig -->) are removed and put back, so re-running
after new screenshots keeps the numbering right. Screenshots are retaken with the demo shop on the
test project (see documentation/images/README.md).
"""
import re
from pathlib import Path

D = Path(__file__).resolve().parents[1]
CAP = {
 "sign-in": "Signing in to Denso POS", "home": "Home", "phone-home": "Home on a phone", "quick-sale": "Quick Sale", "pos": "POS with items in the cart",
 "sales-log": "Sales Log", "online-orders": "Online orders", "website": "Website workspace", "payment-prompts": "Payment Prompts",
 "customers": "A customer's page", "marketing": "Marketing", "promotions": "Promotions & Points", "regular-orders": "Regular Orders",
 "feedback": "Feedback", "inventory": "Inventory", "stock-history": "Stock History", "stock-transfers": "Stock Transfers",
 "production": "Production & BOM", "buying": "Buying", "deliveries": "Deliveries", "payments-expenses": "Payments & Expenses",
 "unclaimed-payments": "Unclaimed Payments", "petty-cash": "Petty Cash", "finance": "Finance & Accounting", "stock-report": "Stock Report",
 "shift": "Shift", "workers": "Workers", "roles": "Roles", "email": "Email", "audit-log": "Audit Log",
 "business-management": "Business Management", "settings": "Settings", "assistant": "Assistant", "notifications": "Notifications",
 "my-profile": "My Profile", "about": "About this app", "phone-quick-sale": "Quick Sale on a phone", "phone-inventory": "Inventory on a phone",
 "phone-sales-log": "Sales Log on a phone",
}
# file -> {heading start: [images]}
PLAN = {
 "current/01-getting-started.md": {"## 3. Create your account": ["sign-in"]},
 "current/02-user-guide.md": {
  "### 1.1 ": ["home", "phone-home"], "### 2.1 ": ["quick-sale", "pos", "phone-quick-sale"], "### 2.2 ": ["sales-log"], "### 2.3 ": ["online-orders"],
  "### 2.4 ": ["website"], "### 2.5 ": ["payment-prompts"], "### 3.1 ": ["customers"], "### 3.2 ": ["marketing"], "### 3.3 ": ["promotions"],
  "### 3.4 ": ["regular-orders"], "### 3.5 ": ["feedback"], "### 4.1 ": ["inventory", "phone-inventory"], "### 4.2 ": ["stock-history"],
  "### 4.3 ": ["stock-transfers"], "### 4.4 ": ["production"], "### 5.1 ": ["buying"], "### 5.2 ": ["deliveries"],
  "### 6.1 ": ["payments-expenses"], "### 6.2 ": ["unclaimed-payments"], "### 6.3 ": ["petty-cash"], "### 6.4 ": ["finance"],
  "### 7.1 ": [], "### 7.2 ": ["stock-report"], "### 8.1 ": ["shift"], "### 8.2 ": ["workers"], "### 9.1 ": ["roles"], "### 9.2 ": ["email"],
  "### 9.3 ": ["audit-log"], "### 9.4 ": ["business-management"], "### 9.5 ": ["settings"], "### 10.1 ": ["assistant"],
  "### 10.2 ": ["notifications"], "### 10.3 ": ["my-profile"], "### 10.4 ": ["about"]},
 "current/03-administration-guide.md": {"## Part I: ": ["roles"], "## Part II: ": ["business-management"], "## Part III: ": ["payments-expenses"],
  "## Part IV: ": ["website", "email"], "## Part VI: ": ["audit-log"], "## Part VII: ": ["settings"]},
 "public/06-user-guide.md": {"## Selling": ["quick-sale", "pos"], "## Customers": ["customers"], "## Stock": ["inventory"],
  "## Money": ["payments-expenses"]},
}
FIG = re.compile(r"\n?<!-- fig -->\n!\[[^\n]*\n\n[^\n]*\n(?=\n)")

for rel, plan in PLAN.items():
    f = D / rel
    text = FIG.sub("", f.read_text(encoding="utf-8"))
    lines, out, n = text.split("\n"), [], 0
    for ln in lines:
        out.append(ln)
        for head, imgs in plan.items():
            if ln.startswith(head) and imgs:
                for img in imgs:
                    n += 1
                    out += ["", "<!-- fig -->", f"![{CAP[img]}](../images/screens/{img}.jpg)", "", f"*Figure {n}: {CAP[img]} (demo shop).*"]
                break
    f.write_text("\n".join(out), encoding="utf-8")
    print(rel, n, "figures")
