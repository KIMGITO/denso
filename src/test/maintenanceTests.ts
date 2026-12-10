// 20261231026: maintenance notices, refusals and the Cloudflare status copy.
import { fromCloudStatus, fromDbState, noticeFor, parseMaintenanceError, refusalText } from "../utils/maintenance";
import { toUserMessage } from "../utils/userError";
import { statusResponse } from "../../website/worker/index";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const yes = (cond: boolean, what: string) => { if (!cond) throw new Error(what); };

export function runMaintenanceTests(run: (name: string, fn: () => void) => void, runAsync: (name: string, fn: () => Promise<void>) => void) {
  const now = new Date("2026-12-14T19:00:00Z");

  run("Maintenance: a refused save says until when and why, never the raw text", () => {
    eq(parseMaintenanceError("MAINTENANCE|2026-12-14T20:30:00Z|Database upgrade"), { until: "2026-12-14T20:30:00Z", reason: "Database upgrade" }, "parsed");
    eq(parseMaintenanceError("duplicate key"), null, "other errors untouched");
    const msg = toUserMessage({ code: "55000", message: "MAINTENANCE|2026-12-14T20:30:00Z|Database upgrade" });
    yes(msg.startsWith("Read-only until ") && msg.includes("Database upgrade") && !msg.includes("MAINTENANCE"), `user text: ${msg}`);
    yes((refusalText("MAINTENANCE||Fix") ?? "").startsWith("Read-only for maintenance"), "no time given");
  });

  run("Maintenance: notices for planned, read-only, overrun, closed, admin and back", () => {
    const planned = fromDbState({ mode: "open", upcoming: { starts_at: "2026-12-16T19:00:00Z", ends_at: "2026-12-16T20:30:00Z", reason: "Upgrade", mode: "read_only" } });
    eq(noticeFor(planned, false, now)?.tone, "upcoming", "planned shows");
    eq(noticeFor(planned, false, now, "2026-12-16T19:00:00Z"), null, "hidden until the last hour");
    eq(noticeFor(planned, false, new Date("2026-12-16T18:30:00Z"), "2026-12-16T19:00:00Z")?.tone, "upcoming", "comes back 1 h before");
    const ro = fromDbState({ mode: "read_only", reason: "Upgrade", until: "2026-12-14T20:30:00Z" });
    const n = noticeFor(ro, false, now);
    eq(n?.tone, "read_only", "read-only"); yes(!!n?.text.includes("nothing can be saved"), "says nothing saves");
    yes(!!noticeFor(ro, false, new Date("2026-12-14T21:00:00Z"))?.text.includes("taking longer"), "overrun");
    eq(noticeFor(fromDbState({ mode: "closed", reason: "Restoring" }), false, now)?.tone, "closed", "closed covers the app");
    eq(noticeFor(fromDbState({ mode: "closed" }), true, now)?.tone, "admin", "admins are never blocked");
    eq(noticeFor(fromDbState({ mode: "open", ended_at: "2026-12-14T18:30:00Z" }), false, now)?.tone, "back", "we're back");
    eq(noticeFor(fromDbState({ mode: "open", ended_at: "2026-12-14T17:00:00Z" }), false, now), null, "only for an hour");
    eq(noticeFor(fromDbState({ mode: "open", incident: "Payments are slow" }), false, now)?.text, "Payments are slow", "incident");
  });

  run("Maintenance: the Cloudflare copy applies the stricter of platform and company", () => {
    const copy = { platform: { mode: "read_only", until: "2026-12-14T20:30:00Z", reason: "Upgrade" },
      companies: { t1: { mode: "closed", until: "2026-12-14T20:00:00Z", reason: "Restore" } },
      upcoming: [{ scope: "company", tenant_id: "t2", starts_at: "2026-12-15T19:00:00Z", ends_at: "2026-12-15T20:00:00Z", reason: "Move", mode: "read_only" }],
      ended: [], incident: null };
    eq(fromCloudStatus(copy, "t1")?.mode, "closed", "company restore wins");
    eq(fromCloudStatus(copy, "t9")?.mode, "read_only", "others get the platform window");
    eq(fromCloudStatus({ ...copy, platform: { mode: "open" } }, "t2")?.upcoming?.reason, "Move", "own company's upcoming window");
    eq(fromCloudStatus({ ...copy, platform: { mode: "open" } }, "t3")?.upcoming, null, "not another company's");
  });

  runAsync("Maintenance: /status.json on the website Worker", async () => {
    const store = new Map<string, string>();
    const env = { STATUS: { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => { store.set(k, v); } },
      STATUS_PUSH_KEY: "k".repeat(40) };
    const get = () => statusResponse(new Request("https://denso.co.ke/status.json"), env);
    eq(JSON.parse(await (await get()).text()).platform.mode, "open", "default is open");
    eq((await get()).headers.get("Access-Control-Allow-Origin"), "*", "the app can read it");
    const post = (key: string, body: string) => statusResponse(new Request("https://denso.co.ke/status.json", { method: "POST", headers: { "x-status-key": key }, body }), env);
    eq((await post("wrong", '{"platform":{"mode":"closed"}}')).status, 403, "wrong key refused");
    eq((await post("k".repeat(40), "not json")).status, 400, "bad body refused");
    eq((await post("k".repeat(40), '{"platform":{"mode":"read_only"}}')).status, 200, "right key stores");
    const saved = JSON.parse(await (await get()).text());
    eq(saved.platform.mode, "read_only", "served back"); yes(!!saved.sent_at, "stamped");
    eq((await statusResponse(new Request("https://x/status.json", { method: "POST", headers: { "x-status-key": "k".repeat(40) }, body: "{}" }), { STATUS_PUSH_KEY: "k".repeat(40) })).status, 503, "no store yet");
    eq(JSON.parse(await (await statusResponse(new Request("https://x/status.json"), {})).text()).platform.mode, "open", "no store: open");
  });
}
