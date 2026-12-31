// Saved items (20261231089): the device keeps one list per shop, the old single list moves to the
// current shop, and a device merges into an account once; after that the account's list wins.
import { forgetAccountLists, listFor, migrateOldList, needsMerge, toggleId, toggleInShop, withList } from "../../website/src/savedLists";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

export function runSavedListTests(run: (name: string, fn: () => void) => void) {
  run("Saved: each shop keeps its own list on the device", () => {
    const lists = withList(withList({}, "a", ["x"]), "b", ["y"]);
    eq(listFor(lists, "a"), ["x"], "shop a kept");
    eq(listFor(lists, "b"), ["y"], "shop b");
    eq(listFor(lists, "c"), [], "unknown shop");
  });
  run("Saved: the old single list moves to the current shop", () => {
    eq(migrateOldList({ ids: ["x", "y"] }, "a"), { a: ["x", "y"] }, "old list");
    eq(migrateOldList({ ids: [1, "y"] }, "a"), { a: ["y"] }, "bad ids dropped");
    eq(migrateOldList(null, "a"), {}, "nothing");
    eq(migrateOldList("junk", "a"), {}, "junk");
  });
  run("Saved: toggle puts new ones first and keeps at most 100", () => {
    eq(toggleId(["a"], "b"), ["b", "a"], "new first");
    eq(toggleId(["b", "a"], "b"), ["a"], "removed");
    const full = Array.from({ length: 100 }, (_, i) => `p${i}`);
    eq(toggleId(full, "new").length, 100, "capped");
    eq(toggleId(full, "new")[0], "new", "newest kept");
  });
  run("Saved: a device merges into an account once per shop", () => {
    eq(needsMerge({}, "a", "acc1"), true, "first time");
    eq(needsMerge({ a: "acc1" }, "a", "acc1"), false, "already merged");
    eq(needsMerge({ a: "acc1" }, "a", "acc2"), true, "another account");
    eq(needsMerge({ a: "acc1" }, "b", "acc1"), true, "another shop");
  });
  run("Saved: a save goes into the current shop's own list, never another's", () => {
    const lists = withList(withList({}, "a", ["x"]), "b", ["y"]);
    const after = toggleInShop(lists, "b", "z");
    eq(listFor(after, "b"), ["z", "y"], "b keeps y");
    eq(listFor(after, "a"), ["x"], "a untouched");
  });
  run("Saved: signing out forgets lists that came from an account, keeps guest lists", () => {
    const lists = withList(withList({}, "a", ["x"]), "b", ["y"]);
    eq(forgetAccountLists(lists, { a: "acc1" }), { lists: { b: ["y"] }, syncedFor: {} }, "account list dropped");
  });
}
