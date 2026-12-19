// Pushes follow notification levels (design 2026-12-19 quieter notifications): ringing is never
// touched, quiet/off send nothing, and repeats or close sounds arrive silently.
import { planPush, groupedTitle } from "../../supabase/functions/send-fcm/pushPlan";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string): void => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const now = Date.parse("2026-12-19T10:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();

export function runPushPlanTests(runTest: Run): void {
  runTest("Push plan: levels decide what is sent", () => {
    eq(planPush({ level: "ring", recentSameType: 5, lastSoundAt: ago(1000), now }), "ring", "ring is never silenced");
    eq(planPush({ level: "quiet", recentSameType: 0, lastSoundAt: null, now }), "skip", "quiet sends nothing");
    eq(planPush({ level: "off", recentSameType: 0, lastSoundAt: null, now }), "skip", "off sends nothing");
    eq(planPush({ level: "sound", recentSameType: 0, lastSoundAt: null, now }), "sound", "first one sounds");
  });

  runTest("Push plan: repeats and close sounds are silent", () => {
    eq(planPush({ level: "sound", recentSameType: 1, lastSoundAt: null, now }), "silent", "repeat within 2 minutes");
    eq(planPush({ level: "sound", recentSameType: 0, lastSoundAt: ago(10_000), now }), "silent", "sound 10 s ago");
    eq(planPush({ level: "sound", recentSameType: 0, lastSoundAt: ago(31_000), now }), "sound", "sound 31 s ago");
  });

  runTest("Push plan: grouped title", () => {
    eq(groupedTitle("Out of stock", 0), "Out of stock", "alone");
    eq(groupedTitle("Out of stock", 4), "Out of stock (+4 more)", "grouped");
  });
}
