// Packs and pieces (20261231090, docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md).
// Stock is always counted in pieces; a pack (Tray of 30, Box of 100) is sold at its own price and
// moves quantity x size pieces. Shared by the app, the website and the eTIMS function, so it uses
// no browser-only or Deno-only APIs and imports nothing.

export interface Pack {
  id: string;
  name: string;
  /** Units in one pack: 2 or more (Tray of 30), or less than one (Half, 0.5 of a litre; 20261231109). Never 1. */
  size: number;
  /** The pack's own price (2 decimals). */
  price: number;
  barcode?: string | null;
}

/** Pieces a line moves: quantity x pack size (a line with no pack is pieces). */
export const linePieces = (quantity: number, packSize?: number | null): number => quantity * (packSize || 1);

/** A quantity as shown: at most 2 decimal places (a Quarter is 0.25), with thousands separators. */
const qty = (n: number): string => (Math.round(n * 100) / 100).toLocaleString('en-KE', { maximumFractionDigits: 2 });

/**
 * Stock in the largest pack that fits once, then loose pieces: 132 eggs with a Tray of 30 is
 * "4 Tray + 12 egg (132)". When no pack fits it is plain pieces ("12 egg"). Packs smaller than
 * one unit (a Half litre) are never used for this: 10 litre stays "10 litre".
 */
export function stockInPacks(pieces: number, packs: Pick<Pack, 'name' | 'size'>[], unit: string): string {
  const fit = [...packs].sort((a, b) => b.size - a.size).find((p) => p.size > 1 && pieces >= p.size);
  if (!fit) return `${qty(pieces)} ${unit}`;
  const whole = Math.floor(pieces / fit.size);
  const rest = Math.round((pieces - whole * fit.size) * 100) / 100;
  return `${qty(whole)} ${fit.name}${rest > 0 ? ` + ${qty(rest)} ${unit}` : ''} (${qty(pieces)})`;
}

/** Whole packs that can still be bought from these pieces, shown up to 100 like single pieces. */
export const packAvailable = (availablePieces: number, size: number): number =>
  Math.min(100, Math.max(0, Math.floor(availablePieces / size)));

/** True when a pack costs more than buying its pieces one by one (staff are warned, not stopped).
 *  A pack smaller than one unit (a Quarter litre) usually costs more per litre, so it is not flagged. */
export const packCostsMore = (pack: Pick<Pack, 'size' | 'price'>, piecePrice: number): boolean =>
  pack.size > 1 && pack.price > pack.size * piecePrice;

/** "Tray (30)". */
export const packLabel = (pack: Pick<Pack, 'name' | 'size'>): string => `${pack.name} (${qty(pack.size)})`;

/** The pack a scanned code belongs to (spaces and capitals ignored), or null. */
export function packByBarcode(code: string, packs: Pack[]): Pack | null {
  const wanted = code.trim().toLowerCase();
  if (!wanted) return null;
  return packs.find((p) => p.barcode && p.barcode.trim().toLowerCase() === wanted) ?? null;
}
