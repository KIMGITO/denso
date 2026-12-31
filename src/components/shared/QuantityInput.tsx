import { useState, useEffect, useRef } from "react";
import { tidyNumberText } from "./Input";
import type { CartItem } from "../../types";
import { roundQty } from "../../utils/money";

/** The quantity a typed text means: whole packs on a pack line (1.5 trays is 1), loose pieces
 *  to 1 decimal. Null when nothing is left (the line comes off) or it isn't a number. */
export function typedQty(text: string, wholePacks: boolean): number | null {
  const parsed = parseFloat(text.replace(",", "."));
  if (isNaN(parsed)) return null;
  const qty = wholePacks ? Math.floor(parsed) : roundQty(parsed);
  return qty > 0 ? qty : null;
}

/** The text the box may hold while typing: digits only on a pack line, else one decimal point. */
export function quantityText(text: string, wholePacks: boolean): string | null {
  return (wholePacks ? /^\d*$/ : /^\d*([.,]\d*)?$/).test(text) ? text : null;
}

/**
 * POS cart quantity: − / + or type. Tapping the number selects it, so typing replaces it
 * whole (no deleting the old number first). Enter or leaving the box applies it; 0 removes
 * the line; Esc puts the old number back.
 */
interface QuantityInputProps {
  item: CartItem;
  updateCartQty: (productId: string, quantity: number, packId?: string | null) => void;
  removeFromCart: (productId: string, packId?: string | null) => void;
}

export function QuantityInput({ item, updateCartQty, removeFromCart }: QuantityInputProps) {
  const [inputValue, setInputValue] = useState(String(item.quantity ?? ""));
  const wholePacks = !!item.pack;
  const inputRef = useRef<HTMLInputElement>(null);
  // A click focuses, then its mouseup would drop the selection; the first mouseup is ignored.
  const keepSelection = useRef(false);

  // Synchronize local input with parent state ONLY when user is NOT focused/typing
  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setInputValue(String(item.quantity ?? ""));
    }
  }, [item.quantity]);

  // Finalizes quantity when user clicks outside (blur) or presses Enter
  const handleCommit = () => {
    const qty = typedQty(inputValue, wholePacks);
    if (qty === null) {
      removeFromCart(item.product.id, item.pack?.id);
    } else {
      updateCartQty(item.product.id, qty, item.pack?.id);
      setInputValue(String(qty));
    }
  };

  return (
    <div className="flex items-center bg-app-card rounded-lg p-1 border border-app-border">
      {/* Decrease Button */}
      <button
        type="button"
        aria-label={`One less ${item.product.name}`}
        onClick={() => {
          const current = item.quantity || 0;
          const newQty = roundQty(Math.max(0, current - 1));
          if (newQty <= 0) {
            removeFromCart(item.product.id, item.pack?.id);
          } else {
            updateCartQty(item.product.id, newQty, item.pack?.id);
          }
        }}
        className="w-6 h-6 flex items-center justify-center font-bold text-app-text hover:bg-app-bg rounded transition cursor-pointer select-none"
      >
        -
      </button>

      {/* Editable Quantity Input */}
      <input
        ref={inputRef}
        type="text"
        inputMode={wholePacks ? "numeric" : "decimal"}
        enterKeyHint="done"
        autoComplete="off"
        aria-label={`Quantity of ${item.product.name}`}
        value={inputValue}
        onFocus={(e) => {
          keepSelection.current = true;
          const el = e.target;
          el.select();
          requestAnimationFrame(() => el.select());
        }}
        onMouseUp={(e) => {
          if (keepSelection.current) {
            e.preventDefault();
            keepSelection.current = false;
          }
        }}
        onChange={(e) => {
          keepSelection.current = false;
          const val = quantityText(tidyNumberText(e.target.value), wholePacks);
          if (val === null) return;
          setInputValue(val);
          const qty = /[.,]$/.test(val) ? null : typedQty(val, wholePacks);
          if (qty !== null) updateCartQty(item.product.id, qty, item.pack?.id);
        }}
        onBlur={handleCommit}
        onKeyDown={(e) => {
          // The POS + / − / Delete keys act on the cart; inside the box they type.
          // Complete sale (F9, Ctrl+Enter) still works from here.
          const completeSale = e.key === "F9" || (e.key === "Enter" && (e.ctrlKey || e.metaKey));
          if (!completeSale) e.stopPropagation();
          if (e.key === "Enter" && !completeSale) {
            inputRef.current?.blur();
          } else if (e.key === "Escape") {
            setInputValue(String(item.quantity ?? ""));
            // Blur commits the value just put back, so nothing changes.
            requestAnimationFrame(() => inputRef.current?.blur());
          }
        }}
        className="w-12 text-center text-xs font-bold text-app-text bg-transparent outline-none rounded focus:ring-2 focus:ring-amber-500 selection:bg-amber-500/40 tabular-nums"
      />

      {/* Increase Button */}
      <button
        type="button"
        aria-label={`One more ${item.product.name}`}
        onClick={() => {
          const current = item.quantity || 0;
          const newQty = roundQty(current + 1);
          updateCartQty(item.product.id, newQty, item.pack?.id);
        }}
        className="w-6 h-6 flex items-center justify-center font-bold text-app-text hover:bg-app-bg rounded transition cursor-pointer select-none"
      >
        +
      </button>
    </div>
  );
}
