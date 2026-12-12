// supabase/functions/card-webhook/findPayment.ts
// Which of our payments a Paystack message is about: a card or payment link, or a phone prompt
// sent through Paystack. Daraja and Airtel prompts are never matched.

// deno-lint-ignore-file no-explicit-any
export interface FoundPayment {
  kind: "card" | "mpesa" | "airtel";
  row: any;
}

export async function findPayment(admin: any, refs: string[]): Promise<FoundPayment | null> {
  const one = async (table: string, column: string, ref: string, provider?: string) => {
    let q = admin.from(table).select("*").eq(column, ref);
    if (provider) q = q.eq("provider", provider);
    return (await q.maybeSingle()).data ?? null;
  };
  for (const ref of refs) {
    const card = (await one("card_payments", "reference", ref)) ?? (await one("card_payments", "provider_reference", ref));
    if (card) return { kind: "card", row: card };
  }
  for (const ref of refs) {
    const mpesa = await one("mpesa_transactions", "checkout_request_id", ref, "paystack");
    if (mpesa) return { kind: "mpesa", row: mpesa };
    const airtel = await one("airtel_transactions", "reference", ref, "paystack");
    if (airtel) return { kind: "airtel", row: airtel };
  }
  return null;
}
