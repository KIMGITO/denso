// Navigation grouping helpers (docs/superpowers/specs/2026-12-05-navigation-groups-design.md):
// which groups the More page shows, which group is open, what "Recent" holds.
import { groupsFor, parseStored, pickGroup, pushRecent, screensInGroup } from "../utils/navGroups";
import { SCREENS } from "../utils/screens";
import { MOBILE_TABS } from "../app/navConfig";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const RECENT_MAX = 4;

export function runNavGroupTests(runTest: Run) {
  runTest("Nav groups: groupsFor lists only groups that hold a screen, in menu order", () => {
    eq(groupsFor(["customers", "inventory"]), ["Customers", "Stock"], "two groups, menu order");
    eq(groupsFor(["inventory", "customers"]), ["Customers", "Stock"], "input order does not matter");
    eq(groupsFor([]), [], "no screens, no groups");
    eq(groupsFor(["customers", "feedback"]), ["Customers"], "one group once");
    eq(groupsFor(["not-a-screen"]), ["You & the app"], "unknown ids go to the last group");
  });

  runTest("Nav groups: pickGroup keeps the chosen group, else falls back to the first", () => {
    eq(pickGroup("Money", ["Selling", "Money"]), "Money", "chosen and available");
    eq(pickGroup("Money", ["Selling"]), "Selling", "chosen group gone, first remaining");
    eq(pickGroup(null, ["Stock", "Admin"]), "Stock", "nothing chosen, first");
    eq(pickGroup(null, []), null, "no groups, none");
  });

  runTest("Nav groups: pushRecent puts the newest first, no duplicates, never Home, at most 4", () => {
    eq(pushRecent(["a", "b"], "b"), ["b", "a"], "moves an old one to the front");
    eq(pushRecent(["a"], "home"), ["a"], "Home is never stored");
    eq(pushRecent(["1", "2", "3", "4"], "5"), ["5", "1", "2", "3"], "oldest drops off");
    eq(pushRecent([], "x").length <= RECENT_MAX, true, "within the cap");
  });

  runTest("Nav groups: parseStored survives empty, junk and wrong-shaped storage", () => {
    eq(parseStored("{bad", []), [], "junk JSON gives the fallback");
    eq(parseStored(null, ["x"]), ["x"], "missing gives the fallback");
    eq(parseStored('["a","b"]', []), ["a", "b"], "good JSON is read");
    eq(parseStored('{"a":1}', []), [], "an object where a list is expected gives the fallback");
  });

  runTest("Nav groups: screensInGroup keeps only that group's screens, in the order given", () => {
    eq(screensInGroup(["customers", "inventory", "pos"], "Stock"), ["inventory"], "one Stock screen");
    eq(screensInGroup(["feedback", "customers"], "Customers"), ["feedback", "customers"], "keeps the order given");
    eq(screensInGroup(["customers"], "Admin"), [], "a group with none of them");
    eq(screensInGroup([], "Stock"), [], "no screens");
  });

  runTest("Nav groups: every screen can be opened from the phone and tablet menu", () => {
    // The 2026-12-31 bug: Ingredients was in the computer sidebar only, so the phone's Stock tab
    // never showed it. Notifications opens from the bell, not from a menu.
    const inMenu = new Set<string>(MOBILE_TABS.map((t) => t.id));
    eq(SCREENS.map((s) => s.id).filter((id) => id !== "notifications" && !inMenu.has(id)), [], "screens missing from the phone menu");
  });
}
