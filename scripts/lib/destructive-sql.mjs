// SQL patterns that can lose data or break older installed apps. Used by
// scripts/check-migrations.mjs (CI, allows "-- destructive-ok: <why>") and
// scripts/ship-db-guard.mjs (npm run ship, allows nothing).

// SQL without comments, so a comment mentioning DROP doesn't count.
export const code = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

export const DESTRUCTIVE = [
  [/\bDROP\s+TABLE\s+(IF\s+EXISTS\s+)?(?!["]?_|pg_temp\.)/i, 'drops a table'],
  [/\bDROP\s+COLUMN\b/i, 'drops a column'],
  [/\bALTER\s+TABLE\b[^;]*?\bRENAME\b/i, 'renames a table or column'],
  [/\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/i, "changes a column's type"],
  // Temp tables in function bodies are named _like_this or pg_temp.name; GRANT lists also say TRUNCATE.
  [/(^|;)\s*TRUNCATE\s+(TABLE\s+)?(?!["]?_|pg_temp\.)/im, 'empties a table'],
  [/\bDROP\s+(SCHEMA|TYPE|VIEW|MATERIALIZED\s+VIEW)\b/i, 'drops a schema, type or view'],
];

// Stricter extras for the ship command only.
export const SHIP_ONLY = [
  [/\bDROP\s+(DATABASE|OWNED)\b/i, 'drops a database or everything a role owns'],
  [(body) => body.split(';').some((s) => /^\s*DELETE\s+FROM\s+(ONLY\s+)?(?!["]?_|pg_temp\.)/i.test(s) && !/\bWHERE\b/i.test(s)),
    'deletes rows without a WHERE'],
];

/** What `sql` does that is destructive, as short phrases. */
export function findDestructive(sql, patterns = DESTRUCTIVE) {
  const body = code(sql);
  return patterns.filter(([test]) => (typeof test === 'function' ? test(body) : test.test(body))).map(([, what]) => what);
}
