# Stock and books audit, 2026-12-05

Read-only audit of the live database (project orhryivuocsjxkwbhfni) and the stock code.
Nothing was changed.

## What was reported

Live shows negative stock after milk was restocked through Inventory > Adjust stock
(not through Suppliers / Buying) and then sold.

## What the live data shows

The stock **count** is not negative. Milk at La Dicha is 115.5, at Zimmerman 145.0, and no
sale ever took a product below 0 (0 sale rows where the stock before was less than the
quantity sold). The database also has a rule (`products_stock_check`) that the count can't go
below 0.

The **stock value in the books** is negative:

| Shop | Stock account in the books | Stock on the shelf (count x cost) | Gap |
|---|---|---|---|
| kaykays La Dicha | KSh -23,870.00 | KSh 11,130.00 | KSh 35,000.00 |
| KayKay's Zimmerman. | KSh 10,150.00 | KSh 10,150.00 | KSh 0.00 |

Milk history at La Dicha (cost KSh 70.00 a litre):

| When (Nairobi) | Entry | Litres | In the books? |
|---|---|---|---|
| 12-02 11:22 | Restock, "Opening stock" | +250.0 | yes, +17,500.00 |
| 12-02 12:07 to 17:50 | Sent to Zimmerman (3 transfers) | -145.0 | yes, -10,150.00 |
| 12-02 17:17 | Restock, "Restock logged by staff" | +250.0 | **no** |
| 12-02 17:19 | Returned (credit note CN-2026-0001) | +5.0 | yes, through the credit note |
| 12-02 17:54 | Damage | -0.5 | yes, -35.00 |
| 12-02 to 12-04 | 28 sales | -244.0 | yes, -17,080.00 |
| 12-05 09:24 | Restock, "Milk delivery added" | +250.0 | **no** |
| 12-05 09:27 | Damage, "Reversing incorrect direct adjustment" | -250.0 | yes, -17,500.00 as a loss |

The two restocks that never posted are 500 L x KSh 70.00 = **KSh 35,000.00**, exactly the gap.

La Dicha has **no expenses, purchases or supplier payments at all**, so the money paid for the
milk is not in the app either.

## Problems found

### P1. Adding stock through Adjust stock never reaches the books (the cause)

`adjust_stock_manually` / `adjust_stock_bulk` raise the count, but the books trigger
(`trg_acc_stock_adj`) and `acc_post_source('stock_adj')` only post a Restock when the reason is
"Opening stock". Every other restock is skipped. Each sale then takes the cost out of the books'
Stock account (`acc_post_source('sale')`: Cost of goods sold / Stock), so the books' Stock goes
below 0 while the shelf still has milk.

Breaks money rule 2 (the books and the screens must agree).

### P2. Stock can be added with no record of the money paid for it

Adjust stock takes no supplier, no amount and no payment method. The milk was paid for, but
there is no expense, purchase or supplier payment behind it. The Cash / M-Pesa balances show
more money than the shop really has.

Breaks money rule 1 (every money movement is recorded).

### P3. Undoing a wrong restock with "Damage" books a loss that didn't happen

There is no undo for a stock adjustment. Today's wrong 250 L restock was undone as Damage. The
restock had never posted, but the Damage did, so the books now show a KSh 17,500.00 stock loss
(it lowers profit) for milk that never left.

Breaks money rule 4 (undo by reversing the same record, never by a second unrelated entry).

### P4. The database never refuses selling more than it has (risk, hasn't happened yet)

The till and Quick Sale check stock on the screen, but the server sale trigger
(`fn_process_transaction_item`) uses `GREATEST(0, stock - quantity)`. If a sale for more than
the stock arrives (offline outbox syncing late, two tills at once, an old app), the count quietly
stops at 0, the sale keeps the full quantity, and the books take the cost of the full quantity.
The books then drift below the shelf with no warning. The `stock >= 0` rule can never fire,
because the clamp hides the shortfall. Damage has the same clamp (it logs the full quantity even
when less was there). The app's `adjustStock` also uses `Math.max(0, ...)`.

### P5. The "Match stock value" tool would hide this problem

`acc_match_stock` sets the books' Stock to the shelf value and puts the difference in "Stock
losses & count differences". Using it here would post KSh 35,000.00 as a stock gain and hide
that the milk was bought. It should not be used to fix this.

### P6. Sales are stored as count corrections (minor)

Each sale writes an `inventory_adjustments` row of type Reconciliation with reason "Sold". The
books skip those only by the reason text, so a real count correction typed with the reason
"Sold" would also be skipped.

## Questions for the owner before fixing

1. Was the 12-02 17:17 restock of 250 L a real delivery? Who supplied it, how much was paid,
   and from which money (cash, M-Pesa, bank)?
2. Today at 09:24, 250 L was added and then removed again at 09:27. Did that milk arrive or not?
   (Right now the count says it didn't.)
3. Were any other products restocked through Adjust stock and paid for outside the app? (Only
   milk has non-opening restocks on live.)

## Owner's answers (2026-12-05)

1. The 2 Dec 17:17 delivery was real: 250 L from an unknown supplier ("Milk supplier"), KSh 17,500.00, not paid yet.
2. Today's 09:24 / 09:27 pair was a test; it should leave nothing behind.
3. Only milk was restocked this way.
4. Restock should ask for the supplier and the payment on the same screen.

## Fix (built, not live; steps in TO_FINISH.md)

- P1, P2: migration `20261229001_restock_from_supplier.sql`, `restock_from_supplier` (purchase, goods
  received, supplier bill, optional bill payment). Inventory screen and the AI assistant use it.
- P3: the La Dicha test pair is removed by the repair script (its false loss reverses). A general
  "undo an adjustment" is not built yet.
- P4: sales and damage above the stock are refused (`fn_process_transaction_item`,
  `fn_manual_adjust_one`).
- P5: not used. P6: unchanged (noted only).
- La Dicha repair: `supabase/repairs/2026-12-05_la_dicha_milk.sql`.

## Fix direction (as first proposed)

- Adding stock that was bought goes through a record that moves money: either receive it as a
  purchase (Buying) or make Restock ask for the supplier, amount and payment method and post
  Stock / money (new `acc_post_source` type or reuse purchase), per money rule 3.
- An undo for a stock adjustment that reverses the same record (count and books), instead of a
  Damage entry.
- The server refuses a sale or damage larger than the stock (or records the shortfall openly)
  instead of quietly stopping at 0.
- Repair La Dicha with the owner's answers: record the real milk purchase(s), remove the false
  KSh 17,500.00 loss, then check the books' Stock equals the shelf value (KSh 11,130.00 today,
  plus any milk that really arrived).
