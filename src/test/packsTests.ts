// Packs and pieces (20261231090): the shared pack maths used by the app, the website and eTIMS
// (supabase/functions/shared/packs.ts).
import { saleLinePayload } from "../services/salePayload";
import { quoteToCartItems } from "../services/quoteCart";
import { piecesLineQty } from "../stores/cartStore";
import { packChoices, piecesInCart } from "../components/products/packChoices";
import { useCartStore } from "../stores/cartStore";
import { useInventoryStore } from "../stores/inventoryStore";
import { typedQty, quantityText } from "../components/shared/QuantityInput";
import { readPackCode } from "../utils/productCode";
import { addScanLines, scanLineKey, scanTooMany, scanWorth } from "../components/products/scanLines";
import { understand } from "../services/codeReader/found";
import { calculateCartTotals } from "../utils/helpers";
import { promoItems } from "../services/promotions";
import { buildReceiptContent } from "../services/receipt/ReceiptGenerator";
import { normalizeReceiptSettings } from "../services/receipt/ReceiptSettings";
import { linePieces, packAvailable, packByBarcode, packCostsMore, packLabel, stockInPacks } from "../../supabase/functions/shared/packs";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};
const tray = { id: "t", name: "Tray", size: 30, price: 450, barcode: "TRAY-30" };
const crate = { id: "c", name: "Crate", size: 360, price: 5200, barcode: null };

export function runPacksTests(run: (name: string, fn: () => void) => void) {
  run("Packs: a line moves quantity x size pieces", () => {
    eq(linePieces(2, 30), 60, "2 trays");
    eq(linePieces(3, null), 3, "pieces");
    eq(linePieces(1.5, undefined), 1.5, "loose pieces keep their decimal");
  });
  run("Packs: stock shows the largest pack that fits, then loose pieces", () => {
    eq(stockInPacks(132, [tray, crate], "egg"), "4 Tray + 12 egg (132)", "trays and eggs");
    eq(stockInPacks(120, [tray], "egg"), "4 Tray (120)", "whole trays");
    eq(stockInPacks(12, [tray], "egg"), "12 egg", "no pack fits");
    eq(stockInPacks(132, [], "egg"), "132 egg", "no packs");
    eq(stockInPacks(400, [tray, crate], "egg"), "1 Crate + 40 egg (400)", "largest pack first");
    eq(stockInPacks(2.5, [tray], "kg"), "2.5 kg", "decimals kept");
    // Packs smaller than one unit (20261231109): never used to show stock, sizes keep 2 decimals.
    const half = { id: "h", name: "Half", size: 0.5, price: 80 };
    const quarter = { id: "q", name: "Quarter", size: 0.25, price: 50 };
    eq(stockInPacks(9.75, [half, quarter], "litre"), "9.75 litre", "half and quarter packs do not split stock");
    eq(packLabel(quarter), "Quarter (0.25)", "quarter label");
    eq(linePieces(3, 0.25), 0.75, "3 quarters move 0.75 litre");
    eq(packCostsMore({ size: 0.25, price: 50 }, 160), false, "a quarter costing more per litre is not flagged");
    const mala = { id: "m", name: "Mala", price: 160, stock: 0.75, madeToOrder: false, unit: "litre", packs: [half, quarter] };
    eq(packChoices(mala, 0).map((c) => [c.label, !!c.disabled]), [["1 L", true], ["Half (0.5)", false], ["Quarter (0.25)", false]], "0.75 litre left sells a half or a quarter, not a litre");
  });
  run("Packs: whole packs a shopper can still buy, up to 100", () => {
    eq(packAvailable(132, 30), 4, "4 trays");
    eq(packAvailable(29, 30), 0, "none");
    eq(packAvailable(100000, 30), 100, "capped");
  });
  run("Packs: warn when a pack costs more than its pieces", () => {
    eq(packCostsMore({ size: 30, price: 500 }, 16), true, "500 > 480");
    eq(packCostsMore({ size: 30, price: 450 }, 16), false, "450 < 480");
  });
  run("Packs: label and barcode", () => {
    eq(packLabel(tray), "Tray (30)", "label");
    eq(packByBarcode(" tray-30 ", [tray, crate])?.id, "t", "barcode, any case");
    eq(packByBarcode("nope", [tray, crate]), null, "unknown code");
  });
  run("Packs: till line for 2 trays sends the pack, its price and the number of packs", () => {
    const product = { id: "11111111-1111-1111-1111-111111111111", name: "Eggs", price: 16, cost: 12, stock: 132, unit: "piece", category: "Eggs", image: "", minStock: 0, sku: "" };
    // The cart gives a pack line the pack's price (cartStore addToCart).
    const trayLine = saleLinePayload({ product: { ...product, price: tray.price }, quantity: 2, discountPercentage: 0, pack: { ...tray, id: "22222222-2222-2222-2222-222222222222" } });
    eq([trayLine.pack_id, trayLine.unit_price, trayLine.quantity, trayLine.line_total], ["22222222-2222-2222-2222-222222222222", 450, 2, 900], "tray line");
    const pieceLine = saleLinePayload({ product, quantity: 3, discountPercentage: 10 });
    eq([pieceLine.pack_id, pieceLine.unit_price, pieceLine.line_total], [null, 16, 43.2], "piece line with 10% off");
  });
  run("Packs: the till picker offers a piece and each pack, greyed when the shelf cannot fill it", () => {
    const product = { id: "e", name: "Eggs", price: 16, stock: 40, madeToOrder: false, packs: [tray, crate] };
    const got = packChoices(product, 0).map((c) => [c.id, c.label, c.hint, !!c.disabled]);
    eq(got, [["piece", "Piece", "KSh 16.00", false], ["t", "Tray (30)", "KSh 450.00", false], ["c", "Crate (360)", "KSh 5,200.00", true]], "choices");
    eq(packChoices(product, 20).map((c) => !!c.disabled), [false, true, true], "20 eggs already in the cart leave no room for a tray");
  });
  run("Packs: a tray line and a pieces line are separate and share the shelf", () => {
    const product = { id: "egg-p", name: "Eggs", price: 16, cost: 12, stock: 40, unit: "piece", category: "Eggs", image: "", minStock: 0, sku: "", soldToCustomers: true, packs: [tray] } as never;
    const cart = useCartStore.getState();
    cart.clearCart();
    cart.addToCart(product, tray);
    cart.addToCart(product);
    cart.addToCart(product);
    eq(useCartStore.getState().cart.map((i) => [i.pack?.id ?? null, i.quantity]), [["t", 1], [null, 2]], "two lines");
    eq(piecesInCart(useCartStore.getState().cart, "egg-p"), 32, "30 + 2 pieces");
    eq(calculateCartTotals(useCartStore.getState().cart).totalOriginal, 482, "1 tray at 450 + 2 eggs at 16");
    eq(promoItems(useCartStore.getState().cart).map((l) => [l.pack_id, l.unit_price]), [["t", 450], [null, 16]], "the promotion check sees the pack");
    cart.addToCart(product, tray);
    eq(useCartStore.getState().cart[0].quantity, 1, "a second tray needs 60 eggs, only 40 on the shelf");
    cart.updateCartQty("egg-p", 50, null);
    eq(useCartStore.getState().cart[1].quantity, 10, "pieces capped at 40 - 30");
    cart.removeFromCart("egg-p", "t");
    eq(useCartStore.getState().cart.map((i) => i.pack?.id ?? null), [null], "removing the tray keeps the pieces");
    cart.clearCart();
  });
  run("Packs: the receipt names the pack: Eggs, Tray (30)", () => {
    const settings = { ...normalizeReceiptSettings({ settingsVersion: 2, businessName: "Shop" }), timeZone: "Africa/Nairobi" };
    const sale = {
      id: "s1", total: 932, discount: 0, tax: 0, finalTotal: 932, paymentMethod: "Cash",
      items: [
        { product: { id: "e", name: "Eggs", unit: "piece", price: 450 }, quantity: 2, pack: { name: "Tray", size: 30 } },
        { product: { id: "e", name: "Eggs", unit: "piece", price: 16 }, quantity: 2 },
      ],
    };
    const items = buildReceiptContent(sale as never, settings as never).items;
    eq(items.map((i) => [i.name, i.unit ?? null, i.total]), [["Eggs, Tray (30)", "Tray", 900], ["Eggs", "piece", 32]], "lines");
  });
  run("Packs review C1: a pack line sends the line's own price (VAT taken out, or a quoted price)", () => {
    const product = { id: "11111111-1111-1111-1111-111111111111", name: "Eggs", price: 387.93, cost: 12, stock: 132, unit: "piece", category: "Eggs", image: "", minStock: 0, sku: "" };
    const line = saleLinePayload({ product, quantity: 1, discountPercentage: 0, pack: { ...tray, id: "22222222-2222-2222-2222-222222222222" } });
    eq([line.unit_price, line.line_total], [387.93, 387.93], "price before VAT, not the shelf pack price");
  });
  run("Packs review C2: a quote sold at the till keeps its trays", () => {
    const eggs = { id: "e", name: "Eggs", price: 16, cost: 12, stock: 100, unit: "piece", category: "Eggs", image: "", minStock: 0, sku: "", soldToCustomers: true, packs: [tray] } as never;
    const lines = [
      { productId: "e", name: "Eggs, Tray (30)", quantity: 5, unitPrice: 440, discountPct: 0, packId: "t" },
      { productId: "e", name: "Eggs", quantity: 3, unitPrice: 16, discountPct: 0, packId: null },
      { productId: "e", name: "Eggs, Crate", quantity: 1, unitPrice: 5000, discountPct: 0, packId: "gone" },
    ];
    const { items, skipped } = quoteToCartItems(lines, [eggs]);
    eq(items.map((i) => [i.pack?.id ?? null, i.quantity, i.product.price]), [["t", 3, 440], [null, 3, 16]], "3 trays fit in 100 eggs, then 3 loose eggs");
    eq(skipped.length, 2, "the tray line was cut and the removed crate skipped");
  });
  run("Packs review I4: a scanned egg counts only the loose eggs line", () => {
    const egg = { id: "e" } as never;
    eq(piecesLineQty([{ product: egg, quantity: 3, discountPercentage: 0, pack: tray }, { product: egg, quantity: 2, discountPercentage: 0 }], "e"), 2, "pieces line");
    eq(piecesLineQty([{ product: egg, quantity: 3, discountPercentage: 0, pack: tray }], "e"), 0, "no pieces line yet");
  });
  run("Packs minor: a pack line takes whole packs only, typed or not", () => {
    eq(typedQty("1.5", true), 1, "1.5 trays is 1 tray");
    eq(typedQty("2", true), 2, "2 trays");
    eq(typedQty("0.5", true), null, "half a tray removes the line");
    eq(typedQty("1.25", false), 1.3, "loose pieces keep 1 decimal");
    eq(typedQty("abc", false), null, "not a number");
    eq(quantityText("1.5", true), null, "a pack box refuses a decimal point");
    eq(quantityText("1.", true), null, "even a trailing one");
    eq(quantityText("12", true), "12", "digits are fine");
    eq(quantityText("1,5", false), "1,5", "a pieces box takes a decimal comma");
  });
  run("Packs minor: a scanned pack barcode finds the pack, in the box and through the camera", () => {
    const eggs = { id: "e", name: "Eggs", sku: "EGG-1", packs: [tray] };
    const milk = { id: "m", name: "Milk", sku: "MLK-1", packs: [] };
    const hits = readPackCode(" tray-30 ", [milk, eggs]);
    eq(hits.map((h) => [h.product.id, h.pack?.id, h.quantity]), [["e", "t", 1]], "box");
    eq(readPackCode("EGG-1", [eggs]).length, 0, "a product code is not a pack code");
    const box = { x: 0, y: 0, w: 1, h: 1 };
    const found = understand({ printed: [{ text: "TRAY-30", box }, { text: "EGG-1", box }], written: [] } as never, [eggs] as never);
    eq(found.hits.map((h) => [h.product.id, h.pack?.id ?? null]), [["e", "t"], ["e", null]], "camera: a tray and an egg are two hits");
  });
  run("Packs minor: scanned lines keep trays apart from pieces and count pieces against stock", () => {
    const eggs = { id: "e", name: "Eggs", price: 16, stock: 40, sku: "EGG-1", packs: [tray] } as never;
    let lines = addScanLines([], [{ product: eggs, quantity: 1, pack: tray }]);
    lines = addScanLines(lines, [{ product: eggs, quantity: 2 }, { product: eggs, quantity: 1, pack: tray }]);
    eq(lines.map((l) => [scanLineKey(l), l.quantity]), [["e:t", 2], ["e:", 2]], "two lines");
    eq(scanWorth(lines), 932, "2 trays at 450 + 2 eggs at 16");
    eq(scanTooMany(lines[0], lines), true, "2 trays need 60 eggs, the shelf has 40");
    eq(scanTooMany({ product: eggs, quantity: 1, pack: tray }, [{ product: eggs, quantity: 1, pack: tray }, { product: eggs, quantity: 10 }]), false, "30 + 10 fits in 40");
    eq(scanTooMany({ product: eggs, quantity: 11 }, [{ product: eggs, quantity: 1, pack: tray }, { product: eggs, quantity: 11 }]), true, "30 + 11 does not");
  });
  run("Packs minor: a resumed held cart shares the shelf across its tray and pieces lines", () => {
    const eggs = { id: "eh", name: "Eggs", price: 16, cost: 12, stock: 40, unit: "piece", category: "Eggs", image: "", minStock: 0, sku: "", soldToCustomers: true, packs: [tray] } as never;
    const before = useInventoryStore.getState().products;
    useInventoryStore.setState({ products: [eggs] });
    const s = useCartStore.getState();
    s.clearCart();
    useCartStore.setState({ held: [{ id: "h-packs", heldAt: "", label: "x", customer: null, quote: null, cart: [
      { product: { ...(eggs as object), price: 450 } as never, quantity: 1, discountPercentage: 0, pack: tray },
      { product: eggs, quantity: 20, discountPercentage: 0 },
    ] }] });
    s.resumeHeld("h-packs");
    eq(useCartStore.getState().cart.map((i) => [i.pack?.id ?? null, i.quantity]), [["t", 1], [null, 10]], "30 eggs in the tray leave 10 loose");
    s.clearCart();
    useCartStore.setState({ held: [] });
    useInventoryStore.setState({ products: before });
  });
}
