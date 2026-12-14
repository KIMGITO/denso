// Emails written in Compose: the values offered, what stops an email, and moving its pieces.
import { OWNER_VALUES, WORKER_VALUES, forPeople, moveBlock, problemsIn, waits, type BroadcastBlock } from "../services/emailBroadcasts";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const known = WORKER_VALUES.map((v) => v.key);
const text = (t: string): BroadcastBlock[] => [{ t: "text", text: t }];

export function runComposeEmailTests(runTest: Run) {
  runTest("Compose: the values for workers and for company owners", () => {
    eq(known, ["first_name", "last_name", "full_name", "role", "branch", "company", "phone", "sender_name"], "workers");
    eq(OWNER_VALUES.map((v) => v.key), ["first_name", "last_name", "full_name", "company", "plan", "renewal_date", "amount_due", "days_left"], "owners");
  });
  runTest("Compose: a finished email has nothing to fix", () => {
    eq(problemsIn("Hi {{first_name}}", [...text("Dear {{ last_name }}"), { t: "button", label: "Go", url: "https://x.test/a" }, { t: "image", url: "https://x.test/a.png", alt: "" }], known), [], "ready");
  });
  runTest("Compose: each mistake is named", () => {
    eq(problemsIn(" ", text("x"), known), ["Write a subject."], "subject");
    eq(problemsIn("Hi", [], known), ["Write something first."], "nothing");
    eq(problemsIn("Hi", text(" \n "), known), ["A text is empty. Write in it or remove it."], "empty");
    eq(problemsIn("Hi", [{ t: "button", label: "", url: "https://x.test" }], known), ["A button needs words."], "button words");
    eq(problemsIn("Hi", [{ t: "button", label: "Go", url: "javascript:alert(1)" }], known), ["A button's link must start with https://."], "link");
    eq(problemsIn("Hi", [{ t: "image", url: "", alt: "" }], known), ["Choose a picture or remove it."], "picture");
    eq(problemsIn("Hi", text("{{first_nmae}}"), known), ["We don't know {{first_nmae}}. Pick a value from the list."], "unknown");
    eq(problemsIn("Hi", text("Dear {{{first_name}}"), known), ["A {{value}} is unfinished. Remove it and pick it again."], "three braces");
    eq(problemsIn("Hi", [{ t: "button", label: "Go", url: "https://x.test/?n={{first_name}}" }], known), ["A link can't hold a {{value}}."], "value in a link");
    eq(problemsIn("Hi {{first_name", text("x"), known), ["A {{value}} is unfinished. Remove it and pick it again."], "unfinished");
  });
  runTest("Compose: pieces move up and down, never off the ends", () => {
    const b: BroadcastBlock[] = [{ t: "heading", text: "1" }, { t: "text", text: "2" }, { t: "notice", text: "3" }];
    const order = (x: BroadcastBlock[]) => x.map((i) => ("text" in i ? i.text : "")).join("");
    eq(order(moveBlock(b, 0, 1)), "213", "down");
    eq(order(moveBlock(b, 2, 0)), "312", "to the top");
    eq(order(moveBlock(b, 0, -1)), "123", "above the top");
    eq(order(moveBlock(b, 2, 3)), "123", "below the end");
    eq(order(b), "123", "the original is untouched");
  });
  runTest("Compose: the sender is told when an email has to wait for a later day", () => {
    const from = new Date("2026-12-13T10:00:00+03:00");
    const t = (first: string, last = first) => waits({ willGet: 5, first, last }, from);
    eq(t("2026-12-13T10:00:00+03:00"), null, "today");
    eq(t("2026-12-14T08:00:00+03:00"), "No more emails can go out that day. These go on 14 Dec.", "tomorrow");
    eq(t("2026-12-13T10:00:00+03:00", "2026-12-15T08:00:00+03:00"), "Only so many emails can go out in a day. The last ones go on 15 Dec.", "spread");
    eq(t("2026-12-14T08:00:00+03:00", "2026-12-15T08:00:00+03:00"), "No more emails can go out that day. These go from 14 Dec to 15 Dec.", "late and spread");
    eq(waits({ willGet: 0, first: null, last: null }, from), null, "nobody");
  });
  runTest("Compose: the number of people reads naturally", () => {
    eq([forPeople(0), forPeople(1), forPeople(1200)], ["Nobody", "1 person", "1,200 people"], "words");
  });
}
