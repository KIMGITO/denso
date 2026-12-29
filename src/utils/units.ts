// Units of measure: one list for the app and the database (fn_unit_info, migration 20261231074).
// A unit is picked from this list or typed in. Units of the same kind convert by themselves:
// kg <-> g, L <-> ml, dozen <-> piece. Any other unit (plate, packet, a typed one) is its own kind
// and only matches itself. The spellings people type ("Kgs", "Litres", "ltr", "pcs") are read as
// the listed unit. A test (src/test/unitsTests.ts) checks the database knows the same list.

export interface UnitDef {
  /** Stored and shown, e.g. "kg". */
  key: string;
  /** What converts with it: mass, volume, piece; other units are their own kind. */
  kind: string;
  /** How many of the kind's smallest unit one of these is (1 kg = 1000 g). */
  factor: number;
  /** Other ways people write it, lower case. */
  aliases: string[];
  /** Shown under the unit in the list. */
  hint: string;
}

/** The list, as text so it reads like the table it is: key|kind|factor|hint|aliases. */
const UNITS_TEXT = `kg|mass|1000|Kilograms|kgs,kilo,kilos,kilogram,kilograms
g|mass|1|Grams|gm,gms,gram,grams,gramme,grammes,gr
L|volume|1000|Litres|l,litre,litres,liter,liters,ltr,ltrs,lt,lts
ml|volume|1|Millilitres|mls,millilitre,millilitres,milliliter,milliliters
piece|piece|1|Single items|pieces,pc,pcs,unit,units,item,items,each,no,nos
dozen|piece|12|12 pieces|dozens,doz,dz
plate|plate|1|Plates of food|plates
packet|packet|1|Packets|packets,pkt,pkts,pack,packs
bottle|bottle|1|Bottles|bottles,btl
can|can|1|Cans or tins|cans,tin,tins
cup|cup|1|Cups|cups
glass|glass|1|Glasses|glasses
bowl|bowl|1|Bowls|bowls
bag|bag|1|Bags or sacks|bags,sack,sacks
box|box|1|Boxes or cartons|boxes,carton,cartons
tray|tray|1|Trays|trays
bunch|bunch|1|Bunches|bunches
loaf|loaf|1|Loaves|loaves
jar|jar|1|Jars|jars
tub|tub|1|Tubs|tubs
block|block|1|Blocks|blocks
roll|roll|1|Rolls|rolls
pair|pair|1|Pairs|pairs
set|set|1|Sets|sets
metre|length|100|Metres|m,metres,meter,meters,mtr
cm|length|1|Centimetres|centimetre,centimetres,centimeter,centimeters`;

export const UNITS: UnitDef[] = UNITS_TEXT.split('\n').map((line) => {
  const [key, kind, factor, hint, aliases] = line.split('|');
  return { key, kind, factor: Number(factor), hint, aliases: aliases ? aliases.split(',') : [] };
});

/** Every name a unit goes by (its key and its aliases), lower case, to the unit. */
const BY_NAME = new Map<string, UnitDef>(
  UNITS.flatMap((u) => [u.key.toLowerCase(), ...u.aliases].map((name) => [name, u] as [string, UnitDef])),
);

// Runs of spaces, tabs or newlines: "fresh  milk" matches, "fresh milk" has none to squash.
// https://regex101.com/?regex=%5Cs%2B&testString=fresh%20%20milk
const SPACES = /\s+/g;
// One full stop at the very end: "Kgs." matches, "Kgs" does not.
// https://regex101.com/?regex=%5C.%24&testString=Kgs.
const END_STOP = /\.$/;

/** Lower case, single spaces, no full stop at the end: how the list is looked up. */
export const unitText = (unit: string | null | undefined): string =>
  (unit ?? '').trim().replace(SPACES, ' ').replace(END_STOP, '').toLowerCase();

/** The listed unit for what was typed, or null for a unit not on the list. An empty unit is "piece". */
export function findUnit(unit: string | null | undefined): UnitDef | null {
  const t = unitText(unit);
  return BY_NAME.get(t || 'piece') ?? null;
}

/** What a unit converts with: "mass", "volume", "piece", or the unit itself when it is not listed. */
export function unitKind(unit: string | null | undefined): string {
  return findUnit(unit)?.kind ?? `unit:${unitText(unit)}`;
}

/** The unit as it is shown: the listed spelling ("Kgs" shows as "kg"), or what was typed. */
export function unitLabel(unit: string | null | undefined): string {
  return findUnit(unit)?.key ?? (unit ?? '').trim();
}

/** True when an amount in one unit can be turned into the other (kg and g, not kg and pieces). */
export const unitsConvert = (from: string | null | undefined, to: string | null | undefined): boolean =>
  unitKind(from) === unitKind(to);

/** An amount in another unit of the same kind (500 g -> 0.5 kg), or null when they don't convert. */
export function convertQty(qty: number, from: string | null | undefined, to: string | null | undefined): number | null {
  if (!unitsConvert(from, to)) return null;
  const f = findUnit(from)?.factor ?? 1;
  const t = findUnit(to)?.factor ?? 1;
  return (qty * f) / t;
}

/** The units that convert with this one, for a list of choices (the unit itself first). */
export function unitsLike(unit: string | null | undefined): string[] {
  const kind = unitKind(unit);
  const same = UNITS.filter((u) => u.kind === kind).map((u) => u.key);
  return same.length ? same : [(unit ?? '').trim()];
}
