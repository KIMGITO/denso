// How-to video scripts -> documentation/videos/catalogue.json
// (docs/superpowers/specs/2026-12-29-howto-videos-design.md). Each script is
// documentation/videos/NN-<slug>.md; the video tool in ~/Projects/denso-ads/howto reads the catalogue.
// Run: npm run videos:catalogue
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface VideoStep { id: string; shown: string; say: string; chapter: string | null }
export interface VideoEntry {
  number: number; slug: string; title: string; description: string;
  section: string; youtube: string | null; steps: VideoStep[];
}

/** YouTube's own limit for a video title. */
const MAX_TITLE = 100;
const MAX_ID = 60;
const JSON_INDENT = 2;
const REQUIRED = ["title", "description", "section"] as const;

// Lower-case words joined by single dashes. Matches "make-a-sale"; rejects "Make_a_sale" and "a--b".
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%2B(-%5Ba-z0-9%5D%2B)*%24&testString=make-a-sale
const ID_RULE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Two digits, a dash, the slug, ".md". Matches "03-make-a-sale.md" (03, make-a-sale); rejects "make-a-sale.md".
// https://regex101.com/?regex=%5E(%5Cd%7B2%7D)-(.%2B)%5C.md%24&testString=03-make-a-sale.md
const FILE_RULE = /^(\d{2})-(.+)\.md$/;
// A YouTube video link. Matches "https://youtu.be/abc123" and "https://www.youtube.com/watch?v=abc"; rejects "https://evil.example/x".
// https://regex101.com/?regex=%5Ehttps%3A%5C%2F%5C%2F(youtu%5C.be%5C%2F%7Cwww%5C.youtube%5C.com%5C%2Fwatch%5C%3Fv%3D)%5B%5Cw-%5D%2B&testString=https%3A%2F%2Fyoutu.be%2Fabc123
const YOUTUBE_RULE = /^https:\/\/(youtu\.be\/|www\.youtube\.com\/watch\?v=)[\w-]+/;
// The front matter block at the very top, between two "---" lines. Matches "---\ntitle: x\n---\n".
// https://regex101.com/?regex=%5E---%5Cn(%5B%5Cs%5CS%5D*%3F)%5Cn---%5Cn&testString=---%0Atitle%3A%20x%0A---%0A
const FRONT_RULE = /^---\n([\s\S]*?)\n---\n/;
// One "key: value" line. Matches "title: Make a sale" (title, Make a sale); rejects "## Step: x".
// https://regex101.com/?regex=%5E(%5Cw%2B)%3A%5Cs*(.*)%24&testString=title%3A%20Make%20a%20sale
const META_LINE = /^(\w+):\s*(.*)$/;
// The heading that starts a step, at the start of a line. Matches "## Step: open-till"; rejects "### Step: x".
// https://regex101.com/?regex=%5E%23%23%20Step%3A%5Cs*&flags=m&testString=%23%23%20Step%3A%20open-till
const STEP_HEAD = /^## Step:\s*/m;

const validId = (id: string) => ID_RULE.test(id) && id.length <= MAX_ID;

/** One script file. Throws an Error naming the file and the problem. */
export function parseVideoScript(fileName: string, raw: string): VideoEntry {
  // Windows checkouts have \r\n line ends (the Windows CI build); every rule below reads \n.
  const markdown = raw.replace(/\r\n/g, "\n");
  const fail = (why: string): never => { throw new Error(`${fileName}: ${why}`); };
  const file = FILE_RULE.exec(fileName) ?? fail("name must be NN-<slug>.md");
  const slug = file[2];
  if (!validId(slug)) fail(`slug "${slug}" must be lower-case words joined by -`);
  const front = FRONT_RULE.exec(markdown) ?? fail("no front matter between --- lines");
  const meta: Record<string, string> = Object.fromEntries(front[1].split("\n")
    .map((line) => META_LINE.exec(line)).filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1], m[2].trim()]));
  REQUIRED.filter((key) => !meta[key]).forEach((key) => fail(`${key} is missing`));
  if (meta.title.length > MAX_TITLE) fail(`title is over ${MAX_TITLE} characters`);
  const youtube = meta.youtube || null;
  if (youtube && !YOUTUBE_RULE.test(youtube)) fail("youtube must be a youtu.be or youtube.com/watch link");

  const steps = markdown.slice(front[0].length).split(STEP_HEAD).slice(1).map((block): VideoStep => {
    const [head, ...lines] = block.split("\n");
    const id = head.trim();
    if (!validId(id)) fail(`step id "${id}" must be lower-case words joined by -`);
    const field = (name: string) => lines.find((l) => l.startsWith(`${name}:`))?.slice(name.length + 1).trim() || null;
    const say = field("Say") ?? fail(`step "${id}" has no Say: line`);
    return { id, shown: field("Shown") ?? "", say, chapter: field("Chapter") };
  });
  if (!steps.length) fail("no ## Step: blocks");
  const ids = steps.map((s) => s.id);
  ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => fail(`step "${id}" appears twice`));
  return { number: Number(file[1]), slug, title: meta.title, description: meta.description, section: meta.section, youtube, steps };
}

/** Every script in the folder, in video order. */
export function buildCatalogue(dir: string): VideoEntry[] {
  return readdirSync(dir).filter((f) => FILE_RULE.test(f)).sort()
    .map((f) => parseVideoScript(f, readFileSync(join(dir, f), "utf8")));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = "documentation/videos";
  const entries = buildCatalogue(dir);
  writeFileSync(join(dir, "catalogue.json"), JSON.stringify(entries, null, JSON_INDENT) + "\n");
  console.log(`catalogue.json: ${entries.length} videos`);
}
