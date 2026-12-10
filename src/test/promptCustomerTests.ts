// Till prompt: the chosen customer's number fills the phone box, and a prompted number that is
// a customer's can link the sale (src/components/payments/promptCustomer.ts).
import { customersByPhone, promptPhoneAfterCustomerChange } from "../components/payments/promptCustomer";
import type { Customer } from "../types";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const cust = (id: string, phone: string) => ({ id, name: id, phone } as unknown as Customer);

export function runPromptCustomerTests(runTest: Run) {
  runTest("Prompt phone: a customer picked after the panel opened fills an empty box", () => {
    eq(promptPhoneAfterCustomerChange({ phone: "", prevDefault: "", nextDefault: "0712345678", promptOut: false }), "0712345678", "empty box filled");
  });
  runTest("Prompt phone: switching customer replaces the old customer's number", () => {
    eq(promptPhoneAfterCustomerChange({ phone: "0712345678", prevDefault: "0712345678", nextDefault: "0733111222", promptOut: false }), "0733111222", "old default replaced");
    eq(promptPhoneAfterCustomerChange({ phone: "0712345678", prevDefault: "0712345678", nextDefault: "", promptOut: false }), "", "customer removed clears their number");
  });
  runTest("Prompt phone: a number the cashier typed is never overwritten", () => {
    eq(promptPhoneAfterCustomerChange({ phone: "0799000111", prevDefault: "", nextDefault: "0712345678", promptOut: false }), null, "typed number kept");
  });
  runTest("Prompt phone: nothing changes while a prompt is out or paid", () => {
    eq(promptPhoneAfterCustomerChange({ phone: "0712345678", prevDefault: "0712345678", nextDefault: "0733111222", promptOut: true }), null, "locked while prompting");
  });
  runTest("Prompt link: any way of writing a number finds its customers", () => {
    const idx = customersByPhone([cust("jane", "0712 345 678"), cust("ann", "+254712345678"), cust("bob", "0733111222"), cust("none", "")]);
    eq((idx.get("254712345678") ?? []).map((c) => c.id), ["jane", "ann"], "shared number lists both");
    eq((idx.get("254733111222") ?? []).map((c) => c.id), ["bob"], "single owner");
    eq(idx.size, 2, "blank numbers skipped");
  });
}
