// src/components/products/scanLines.ts
// The scan sheet's list (ScanProductsSheet.tsx): one line per product and pack, so a scanned tray
// and scanned loose eggs are two lines (20261231090). A tray line counts trays, priced at the
// tray's price, and every line of a product shares the shelf in pieces.
import type { Product } from '../../types';
import type { CodeHit } from '../../utils/productCode';
import { linePieces } from '../../../supabase/functions/shared/packs';
import { roundMoney, roundQty } from '../../utils/money';
import { sellLimit } from '../../utils/sellable';

export type ScannedLine = CodeHit<Product>;

/** One key per product and pack: "eggs-id:tray-id", or "eggs-id:" for pieces. */
export const scanLineKey = (l: { product: { id: string }; pack?: { id: string } | null }) => `${l.product.id}:${l.pack?.id ?? ''}`;

/** The price of one of the line: the pack's price on a pack line. */
export const scanLinePrice = (l: ScannedLine) => l.pack?.price ?? l.product.price;

export const scanWorth = (lines: ScannedLine[]) =>
  roundMoney(lines.reduce((sum, l) => sum + roundMoney(scanLinePrice(l) * l.quantity), 0));

/** True when this line, with the product's other lines, needs more pieces than the shelf holds. */
export function scanTooMany(line: ScannedLine, lines: ScannedLine[]): boolean {
  const key = scanLineKey(line);
  const others = lines.filter((l) => l.product.id === line.product.id && scanLineKey(l) !== key)
    .reduce((n, l) => n + linePieces(l.quantity, l.pack?.size), 0);
  return others + linePieces(line.quantity, line.pack?.size) > sellLimit(line.product);
}

/** The lines with these added; a line already there gets more of it. */
export const addScanLines = (now: ScannedLine[], more: ScannedLine[]): ScannedLine[] => more.reduce((list, hit) => (
  list.some((l) => scanLineKey(l) === scanLineKey(hit))
    ? list.map((l) => (scanLineKey(l) === scanLineKey(hit) ? { ...l, quantity: roundQty(l.quantity + hit.quantity) } : l))
    : [...list, { product: hit.product, quantity: hit.quantity, pack: hit.pack ?? null }]), now);
