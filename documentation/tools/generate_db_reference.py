#!/usr/bin/env python3
"""Builds the database reference from a database that was built from the migrations.

Output (documentation/public/reference/):
  database-tables.md      every table: columns, keys, checks, policies, triggers
  database-functions.md   every function the app or website can call, with its arguments and result

Nothing is typed by hand. The database is built by supabase/tests/promotions/rebuild.sh from
supabase/migrations/, so the reference is exactly what the migrations create.

  C=supabase_db_isms-seedtest DB=promo_test bash supabase/tests/promotions/rebuild.sh
  C=supabase_db_isms-seedtest DB=promo_test python3 documentation/tools/generate_db_reference.py
"""
import datetime
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "documentation" / "public" / "reference"
C = os.environ.get("C", "supabase_db_isms-seedtest")
DB = os.environ.get("DB", "promo_test")
SEP = "\x1f"


def q(sql: str):
    r = subprocess.run(
        ["docker", "exec", "-i", C, "psql", "-U", "supabase_admin", "-d", DB, "-At", "-F", SEP, "-c", sql],
        capture_output=True, text=True,
    )
    if r.returncode != 0:
        sys.exit(r.stderr)
    return [line.split(SEP) for line in r.stdout.split("\n") if line != ""]


def cell(s: str) -> str:
    return s.replace("|", "\\|").replace("\n", " ").strip()


def tables():
    cols = {}
    for t, n, ty, nn, d, ident, gen in q("""
        select c.table_name, c.column_name, format_type(a.atttypid, a.atttypmod),
               c.is_nullable, coalesce(c.column_default,''), c.is_identity, c.is_generated
        from information_schema.columns c
        join pg_class k on k.relname=c.table_name
        join pg_namespace s on s.oid=k.relnamespace and s.nspname=c.table_schema
        join pg_attribute a on a.attrelid=k.oid and a.attname=c.column_name
        where c.table_schema='public' and k.relkind='r'
        order by c.table_name, c.ordinal_position"""):
        cols.setdefault(t, []).append((n, ty, nn == "YES", d))
    cons = {}
    for t, kind, name, defn in q("""
        select cl.relname, c.contype, c.conname, pg_get_constraintdef(c.oid)
        from pg_constraint c join pg_class cl on cl.oid=c.conrelid
        join pg_namespace n on n.oid=cl.relnamespace
        where n.nspname='public' and cl.relkind='r' and c.contype in ('p','f','u','c')
        order by cl.relname, c.contype, c.conname"""):
        cons.setdefault(t, []).append((kind, name, defn))
    pols = {}
    for t, name, cmd, roles in q("""
        select tablename, policyname, cmd, array_to_string(roles, ', ')
        from pg_policies where schemaname='public' order by tablename, policyname"""):
        pols.setdefault(t, []).append((name, cmd, roles))
    trig = {}
    for t, name in q("""
        select c.relname, t.tgname from pg_trigger t join pg_class c on c.oid=t.tgrelid
        join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and not t.tgisinternal order by 1,2"""):
        trig.setdefault(t, []).append(name)
    grants = {}
    for t, who, privs in q("""
        select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type)
        from information_schema.role_table_grants
        where table_schema='public' and grantee in ('anon','authenticated')
        group by 1,2 order by 1,2"""):
        grants.setdefault(t, []).append(f"{who}: {privs}")
    rls = {t: on == "t" for t, on in q("""
        select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind='r'""")}
    comments = {t: d for t, d in q("""
        select c.relname, obj_description(c.oid) from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind='r' and obj_description(c.oid) is not null""")}
    views = [r[0] for r in q("select table_name from information_schema.views where table_schema='public' order by 1")]
    return cols, cons, pols, trig, grants, rls, comments, views


def write_tables():
    cols, cons, pols, trig, grants, rls, comments, views = tables()
    names = sorted(cols)
    today = datetime.date.today().isoformat()
    out = [
        "# Database tables reference",
        "",
        f"Generated {today} from a database built from `supabase/migrations/`. Do not edit by hand.",
        "Regenerate with `documentation/tools/generate_db_reference.py`.",
        "",
        f"The schema has **{len(names)} tables** in the `public` schema. Row-level security is on for "
        f"**{sum(1 for t in names if rls.get(t))} of {len(names)}**. There are also {len(views)} views.",
        "Money columns are `numeric(14,2)`. Quantity columns have one decimal place.",
        "",
        "## Index",
        "",
        "| Table | Columns | Policies |",
        "|---|---|---|",
    ]
    for t in names:
        out.append(f"| [{t}](#t-{t}) | {len(cols[t])} | {len(pols.get(t, []))} |")
    out += ["", "## Views", ""] + [f"- `{v}`" for v in views] + [""]
    out.append("## Tables")
    out.append("")
    for t in names:
        out.append(f'<a id="t-{t}"></a>')
        out.append(f"### {t}")
        out.append("")
        if t in comments:
            out += [comments[t], ""]
        out.append(f"Row-level security: **{'on' if rls.get(t) else 'OFF'}**. "
                   f"Table grants: {'; '.join(grants.get(t, [])) or 'none to anon or authenticated'}.")
        out.append("")
        pk = set()
        fk = {}
        for kind, name, defn in cons.get(t, []):
            if kind == "p":
                pk = {c.strip() for c in defn[defn.index("(") + 1:defn.rindex(")")].split(",")}
            elif kind == "f" and defn.startswith("FOREIGN KEY ("):
                col = defn[len("FOREIGN KEY ("):defn.index(")")].strip()
                ref = defn[defn.index("REFERENCES ") + 11:]
                fk[col] = ref.split(" ON ")[0]
        out += ["| Column | Type | Null | Default | Key |", "|---|---|---|---|---|"]
        for n, ty, nullable, d in cols[t]:
            key = []
            if n in pk:
                key.append("PK")
            if n in fk:
                key.append("FK " + fk[n])
            out.append(f"| `{n}` | {cell(ty)} | {'yes' if nullable else 'no'} | {cell(d)[:70]} | {cell(', '.join(key))} |")
        extra = [(k, nm, df) for k, nm, df in cons.get(t, []) if k in ("u", "c")]
        if extra:
            out += ["", "Constraints:", ""]
            for k, nm, df in extra:
                out.append(f"- {'Unique' if k == 'u' else 'Check'} `{nm}`: `{cell(df)[:200]}`")
        if pols.get(t):
            out += ["", "Policies:", ""]
            for name, cmd, roles in pols[t]:
                out.append(f"- `{name}` ({cmd}, {roles or 'public'})")
        if trig.get(t):
            out += ["", "Triggers: " + ", ".join(f"`{x}`" for x in trig[t])]
        out.append("")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "database-tables.md").write_text("\n".join(out), encoding="utf-8")
    print(f"tables: {len(names)}")


def write_functions():
    rows = q("""
        select p.proname, pg_get_function_identity_arguments(p.oid), pg_get_function_result(p.oid),
               has_function_privilege('anon', p.oid, 'execute'),
               has_function_privilege('authenticated', p.oid, 'execute'),
               p.prosecdef
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public' and p.prokind='f' and p.prorettype <> 'trigger'::regtype
        order by 1, 2""")
    anon = [r for r in rows if r[3] == "t"]
    auth = [r for r in rows if r[4] == "t" and r[3] != "t"]
    internal = [r for r in rows if r[3] != "t" and r[4] != "t"]
    today = datetime.date.today().isoformat()
    out = [
        "# Database functions reference",
        "",
        f"Generated {today} from a database built from `supabase/migrations/`. Do not edit by hand.",
        "",
        "Functions are called from the apps as `rpc` calls, from edge functions, or by scheduled jobs.",
        "Who may call a function is set by `GRANT EXECUTE`.",
        "",
        "| Group | Count | Who can call it |",
        "|---|---|---|",
        f"| Callable without signing in (`anon`) | {len(anon)} | Anyone, including signed-out visitors. These are the website and sign-in functions; each checks its own inputs |",
        f"| Callable when signed in | {len(auth)} | Any signed-in user; the function or row-level security then checks the permission |",
        f"| Internal | {len(internal)} | Not callable by users: used by triggers, scheduled jobs and edge functions with the service key |",
        "",
        "`Definer` means the function runs with its owner's rights (`SECURITY DEFINER`) and so must check "
        "permissions itself.",
        "",
    ]
    for title, group in (("Callable without signing in", anon), ("Callable when signed in", auth), ("Internal", internal)):
        out += [f"## {title}", "", "| Function | Arguments | Returns | Definer |", "|---|---|---|---|"]
        for name, args, ret, a, u, d in group:
            out.append(f"| `{name}` | {cell(args)[:160]} | {cell(ret)[:80]} | {'yes' if d == 't' else 'no'} |")
        out.append("")
    (OUT / "database-functions.md").write_text("\n".join(out), encoding="utf-8")
    print(f"functions: anon {len(anon)}, signed in {len(auth)}, internal {len(internal)}")


if __name__ == "__main__":
    write_tables()
    write_functions()
