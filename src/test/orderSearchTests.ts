// Customer support finds a shop order by its number, phone or name.
import { orderSearchFilter } from "../utils/orderSearch";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (got !== want) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function runOrderSearchTests(runTest: Run) {
  runTest("Order search: number, name and phone, however the phone is typed", () => {
    eq(orderSearchFilter("  "), null, "nothing typed");
    eq(orderSearchFilter("#k7m2q"), "order_number.ilike.*k7m2q*,customer_name.ilike.*k7m2q*", "a code");
    eq(orderSearchFilter("0712 345 678"), "order_number.ilike.*0712345678*,customer_name.ilike.*0712 345 678*,customer_phone.ilike.*712345678*", "local phone finds +254 too");
    eq(orderSearchFilter("+254712345678"), "order_number.ilike.*254712345678*,customer_name.ilike.*254712345678*,customer_phone.ilike.*712345678*", "international");
  });
  runTest("Order search: characters that would break the query are dropped", () => {
    eq(orderSearchFilter('Jane,(Doe)*"%'), "order_number.ilike.*JaneDoe*,customer_name.ilike.*JaneDoe*", "cleaned");
    eq(orderSearchFilter(",()"), null, "only punctuation");
  });
}
