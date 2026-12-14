// src/services/codeReader/found.ts
// What a look through the camera means for the shop: products it is sure about, and writing a
// person has to settle.
import { isMadeCode, looksLikeCode, quantityOf, readCode, readNumber, showCode, type CodeHit, type Coded } from '../../utils/productCode';
import type { Look } from './codeReader.worker';
import type { TextBox } from './textLines';

export interface FoundProduct<T extends Coded> extends CodeHit<T> { box: TextBox }
/** Writing that fits no product for certain: `options` are the closest ones, maybe none. */
export interface Question<T extends Coded> { text: string; options: CodeHit<T>[]; box: TextBox }
export interface Found<T extends Coded> { hits: FoundProduct<T>[]; questions: Question<T>[] }

// Doubt per character (utils/writtenCode.ts), from 160 test pages of handwriting: 9 in 10 of the
// shop's own codes score under 0.36, codes one digit away from a real one mostly over 0.9, and
// other writing over 5.
const SURE = 0.45;
const POSSIBLE = 2.5;
/** Two products this close together are told apart by a person. */
const CLEAR_LEAD = 0.3;

export function understand<T extends Coded>(look: Look, products: readonly T[]): Found<T> {
  const found: Found<T> = { hits: [], questions: [] };
  const settle = (text: string, options: CodeHit<T>[], sure: boolean, box: TextBox) => {
    if (sure && options.length === 1) {
      if (!found.hits.some((h) => h.product.id === options[0].product.id)) found.hits.push({ ...options[0], box });
    } else found.questions.push({ text, options, box });
  };

  for (const { text, box } of look.printed) settle(text, readCode(text, products), true, box);

  for (const { text, matches, box } of look.written) {
    const close = matches.filter((m) => m.doubt <= POSSIBLE);
    if (close.length) {
      const [first, second] = close;
      const sure = first.doubt <= SURE && (!second || second.doubt - first.doubt >= CLEAR_LEAD);
      const options = (sure ? [first] : close).flatMap((m) => products
        .filter((p) => showCode(p.sku) === m.code)
        .map((product) => ({ product, quantity: quantityOf(m.rest) ?? 1 })));
      settle(text, options, sure, box);
    } else {
      const numbered = readNumber(text, products);
      if (numbered.length) settle(text, numbered, true, box);
      else if (looksLikeCode(text)) settle(text.toUpperCase(), [], false, box);
    }
  }
  return found;
}

/** The codes the handwriting reader looks for. */
export const codesToRead = (products: readonly Coded[]) =>
  [...new Set(products.map((p) => showCode(p.sku)).filter((c) => c.length > 2))].map((code) => ({ code, made: isMadeCode(code) }));
