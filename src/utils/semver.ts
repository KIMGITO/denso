// src/utils/semver.ts

/** major.minor.patch */
const PARTS = 3;

interface Parsed {
  nums: number[];
  /** The build number of a Denso POS Test version ("1.2.3-154" -> 154), null for a release. */
  pre: number | null;
}

function parse(v: string): Parsed {
  const plain = (v.startsWith('v') ? v.slice(1) : v).split('+')[0];
  const [core, pre] = plain.split('-');
  const nums = core.split('.').slice(0, PARTS).map((n) => parseInt(n, 10) || 0);
  return { nums, pre: pre === undefined ? null : parseInt(pre, 10) || 0 };
}

/**
 * Compares "1.2.3" style versions. Returns 1 if a is newer, -1 if older, 0 if the same.
 * Denso POS Test builds are "1.2.3-N" (build N of the coming 1.2.3): a higher N is newer, and
 * 1.2.3 itself (the live release) is newer than any 1.2.3-N.
 */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parse(a), parse(b)];
  const diff = Array.from({ length: PARTS }, (_, i) => (x.nums[i] ?? 0) - (y.nums[i] ?? 0)).find((d) => d !== 0);
  if (diff !== undefined) return diff > 0 ? 1 : -1;
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return x.pre > y.pre ? 1 : -1;
}
