#!/usr/bin/env python3
"""Builds the reference tables in documentation/current/generated/ from the source code.

Reads:
  src/utils/permissions.ts   permission codes, categories, role defaults
  src/utils/screens.ts       screens, groups, permissions, plan modules
  supabase/config.toml       which edge functions skip the JWT check
  supabase/functions/*/index.ts   the first comment block of each function (its purpose)
  supabase/migrations/*.sql  scheduled jobs (cron.schedule)

Run from the repository root:
  python3 documentation/tools/generate_reference.py

Nothing here is typed by hand, so the tables follow the code. Re-run after any change to these
files and commit the output with the change.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "documentation" / "current" / "generated"


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def md_cell(text: str) -> str:
    return text.replace("|", "\\|").replace("\n", " ").strip()


# ---------- permissions ----------

def parse_permissions():
    src = read("src/utils/permissions.ts")
    block = re.search(r"ALL_PERMISSIONS: PermissionDetails\[\] = \[(.*?)\n\];", src, re.S).group(1)
    perms = []
    for m in re.finditer(
        r"\{\s*code:\s*'([^']+)',\s*category:\s*'([^']+)',\s*description:\s*(?:'((?:[^'\\]|\\.)*)'|\"([^\"]*)\")\s*\}",
        block,
    ):
        perms.append((m.group(1), m.group(2), (m.group(3) or m.group(4) or "").replace("\\'", "'")))
    return perms


def parse_roles(all_codes):
    src = read("src/utils/permissions.ts")
    block = re.search(r"SYSTEM_ROLES: Record<string, RoleConfig> = \{(.*?)\n\};", src, re.S).group(1)
    # Each role starts with a line like:  'Cashier': {   and ends before the next one.
    parts = re.split(r"\n  '(\w+)': \{", "\n" + block)
    roles = {}
    for i in range(1, len(parts), 2):
        name, body = parts[i], parts[i + 1]
        desc = re.search(r"description: '([^']*)'", body).group(1)
        if "ALL_PERMISSIONS" in body:
            codes = list(all_codes)
        else:
            codes = re.findall(r"'([^']+)'", body.split("permissions:", 1)[1])
        roles[name] = (desc, codes)
    return roles


def write_permissions():
    perms = parse_permissions()
    codes = [p[0] for p in perms]
    roles = parse_roles(codes)
    order = ["Owner", "Admin", "Manager", "Cashier", "Rider", "Supplier"]
    role_names = [r for r in order if r in roles] + [r for r in roles if r not in order]
    lines = [
        "# Permission reference (generated)",
        "",
        "Generated from `src/utils/permissions.ts` by `documentation/tools/generate_reference.py`.",
        "Do not edit by hand. The database enforces the same codes through `has_permission`.",
        "",
        "## Roles and what they start with",
        "",
        "| Role | Description | Permissions at default |",
        "|---|---|---|",
    ]
    for r in role_names:
        desc, rc = roles[r]
        lines.append(f"| {r} | {md_cell(desc)} | {len(rc)} of {len(codes)} |")
    lines += ["", "## Every permission", "", "| Code | Category | What it allows | Roles with it by default |", "|---|---|---|---|"]
    for code, cat, desc in perms:
        held = [r for r in role_names if code in roles[r][1]]
        lines.append(f"| `{code}` | {md_cell(cat)} | {md_cell(desc)} | {', '.join(held) if held else 'none (granted in Roles)'} |")
    (OUT / "permissions.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(perms), len(role_names)


# ---------- screens ----------

def settings_permissions():
    """Every permission a Settings section checks, in order, once each."""
    src = read("src/features/settings/sections.ts")
    seen = []
    for group in re.findall(r"permissions: \[([^\]]*)\]", src):
        for code in re.findall(r"'([^']+)'", group):
            if code not in seen:
                seen.append(code)
    return seen


def parse_screens():
    src = read("src/utils/screens.ts")
    body = re.search(r"export const SCREENS: AppScreen\[\] = \[(.*?)\n\];", src, re.S).group(1)
    screens = []
    for line in body.splitlines():
        m = re.search(r'\{ id: "([^"]+)", group: "([^"]+)", title: "([^"]+)", description: (?:"([^"]*)"|\'([^\']*)\')', line)
        if not m:
            continue
        perms = re.search(r"permissions: \[([^\]]*)\]", line)
        mod = re.search(r'module: "([^"]+)"', line)
        codes = re.findall(r'"([^"]+)"', perms.group(1)) if perms else []
        # Settings: any permission of any of its sections (src/features/settings/sections.ts).
        if "permissions: SETTINGS_PERMISSIONS" in line:
            codes = settings_permissions()
        screens.append({
            "id": m.group(1), "group": m.group(2), "title": m.group(3), "description": m.group(4) or m.group(5) or "",
            "permissions": codes,
            "module": mod.group(1) if mod else "",
        })
    return screens


def write_screens():
    screens = parse_screens()
    groups = ["Selling", "Customers", "Stock", "Buying & deliveries", "Money", "Reports", "Team", "Admin", "You & the app"]
    lines = [
        "# Screen reference (generated)",
        "",
        "Generated from `src/utils/screens.ts`. Do not edit by hand.",
        "A permission listed as a constant (for example `MONEY_PERMISSIONS`) is shown by its screen id here.",
        "",
        "| Group | Screen | Id | What it is for | Opens for anyone holding | Plan module |",
        "|---|---|---|---|---|---|",
    ]
    for g in groups:
        for s in screens:
            if s["group"] != g:
                continue
            need = " or ".join(f"`{p}`" for p in s["permissions"]) if s["permissions"] else "everyone signed in"
            lines.append(f"| {g} | {md_cell(s['title'])} | `{s['id']}` | {md_cell(s['description'])} | {need} | {s['module'] or '-'} |")
    (OUT / "screens.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(screens)


# ---------- edge functions ----------

def function_purpose(name: str) -> str:
    """First sentence of the opening comment paragraph of the function's index.ts."""
    path = ROOT / "supabase" / "functions" / name / "index.ts"
    if not path.exists():
        return ""
    para = []
    started = False
    for raw in path.read_text(encoding="utf-8").splitlines():
        if not raw.startswith("//"):
            break
        text = raw[2:].strip()
        if text.startswith("supabase/") or not text:
            if started:
                break
            continue
        if text.startswith("Deploy") or text.startswith("Called") or text.startswith("Actions"):
            if started:
                break
        started = True
        para.append(text)
    joined = " ".join(para)
    m = re.match(r"(.+?[.!?])(\s|$)", joined)
    return (m.group(1) if m else joined)


def write_functions():
    cfg = read("supabase/config.toml")
    no_jwt = set(re.findall(r"\[functions\.([\w-]+)\]\s*\nverify_jwt = false", cfg))
    names = sorted(p.name for p in (ROOT / "supabase" / "functions").iterdir() if p.is_dir() and not p.name.startswith("_") and p.name != "shared")
    cron = {}
    for sql in sorted((ROOT / "supabase" / "migrations").glob("*.sql")):
        for m in re.finditer(r"cron\.schedule\(\s*'([\w-]+)'\s*,\s*'([^']+)'", sql.read_text(encoding="utf-8")):
            cron[m.group(1)] = m.group(2)
    lines = [
        "# Edge function reference (generated)",
        "",
        "Generated from `supabase/config.toml`, each function's opening comment and the cron jobs in",
        "`supabase/migrations/`. Do not edit by hand.",
        "",
        "**JWT check** means Supabase checks the caller's signed-in session before the function runs.",
        "Functions marked *no* are called by outside services (payment providers, email and phone",
        "gateways, the scheduler) or by signed-out shoppers. Each of those checks its own secret or token.",
        "",
        "| Function | JWT check | Purpose |",
        "|---|---|---|",
    ]
    for n in names:
        purpose = function_purpose(n) or "(no description in the source)"
        lines.append(f"| `{n}` | {'no' if n in no_jwt else 'yes'} | {md_cell(purpose)} |")
    lines += ["", "## Scheduled jobs (pg_cron)", "", "| Job | Schedule (cron) |", "|---|---|"]
    for job in sorted(cron):
        lines.append(f"| `{job}` | `{cron[job]}` |")
    (OUT / "edge-functions.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(names), len(cron)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    p, r = write_permissions()
    s = write_screens()
    f, j = write_functions()
    print(f"permissions: {p} codes, {r} roles | screens: {s} | edge functions: {f} | scheduled jobs: {j}")
    # The public manual carries the same tables under documentation/public/reference/.
    import shutil
    pub = ROOT / "documentation" / "public" / "reference"
    pub.mkdir(parents=True, exist_ok=True)
    for name in ("permissions.md", "screens.md", "edge-functions.md"):
        shutil.copyfile(OUT / name, pub / name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
