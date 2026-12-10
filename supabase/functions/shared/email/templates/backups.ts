// "Backup failed" (20261231029), platform look, to every platform admin: a scheduled backup, files
// copy, cleanup or restore test failed, or the watchdog found no backup for 2 hours. At most one
// every 6 hours per admin (the kind's cooldown); Telegram still rings on every failure.
import { dateTime, str } from "../format.ts";
import type { Ctx, Template } from "../types.ts";

const WHAT: Readonly<Record<string, string>> = {
  backup: "The database backup",
  files: "The daily copy of uploaded files",
  cleanup: "The backup cleanup",
  restore_test: "The weekly restore test",
  stale: "The hourly backup",
};
const environment = (c: Ctx): string =>
  str(c.p.environment) === "test" ? "Test" : str(c.p.environment) === "live" ? "Live" : "Your";

export const BACKUPS: Readonly<Record<string, Template>> = {
  backup_failed: {
    text: {
      subject: "{{environment}} database: {{what}} failed",
      preheader: "Last good backup: {{last_good}}.",
      heading: "A backup failed",
      intro: "Hello {{first_name}},\n\n**{{what}}** of the **{{environment}}** database failed at {{when_failed}} (step: {{step}}).\n\n{{reason}}\n\nLast good backup: **{{last_good}}**. Nothing older is deleted while backups are failing.\n\nOpen Console > Backups, or the run, to see what went wrong. The steps to fix and re-run are in the backup runbook.",
      button: "See what happened",
      note: "You get at most one of these emails every 6 hours. Telegram shows every failure.",
    },
    vars: (c) => ({
      environment: environment(c),
      what: WHAT[str(c.p.what)] ?? "A backup job",
      when_failed: dateTime(c.p.failedAt),
      step: str(c.p.step) || "unknown",
      reason: str(c.p.reason) || "The run gave no details; the run's log has them.",
      last_good: c.p.lastGoodAt ? dateTime(c.p.lastGoodAt) : "none yet",
    }),
    link: (c) => str(c.p.runUrl) || c.links.app,
    why: "You're getting this because you are a platform admin.",
  },
};
