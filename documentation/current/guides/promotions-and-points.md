<div class="cover" markdown="1">

<p class="kicker">Denso POS · Field guide</p>

# Promotions & Points

<p class="lead">Every tab, every box and every figure on the Promotions & Points screen: what it means, how it is worked out, and what it changes.</p>

<p class="meta">Release v1.33.0, plus changes on the test branch not yet in a release · Updated 2026-12-30 from the source code · For: owners and managers</p>

</div>

## The screen in one page

The screen has **four tabs**. You see only the tabs your role allows.

| Tab | What it is for | Who sees it |
|---|---|---|
| **Overview** | How much the codes gave away and what the sales with a code were worth | `promotions.view` or `promotions.manage` |
| **Codes** | Make, change, switch off and archive promotion codes | Same as Overview. Making and changing needs `promotions.manage` |
| **Referrals** | The bring-a-friend programme: who referred whom, rewards, checks | `referrals.view` or `referrals.manage` |
| **Points** | Loyalty points: what customers hold, earn and use, and the points settings | Any of `loyalty.view`, `loyalty.configure`, `customers.loyalty`, `customers.view`. Settings need `loyalty.configure` |

<div class="flow" markdown="1">

**How one code moves through the app**

<span class="step">Code made on **Codes**</span> → <span class="step">Cashier types it at the till</span> → <span class="step">The database checks the rules and works out the discount</span> → <span class="step">Sale saved: the discount is on the receipt</span> → <span class="step">Books: line **Promotion discounts**</span> → <span class="step">Counted on **Overview** and in the code's **Uses**</span>

</div>

<div class="callout key" markdown="1">

**Three things to remember**

1. **The database decides.** Whether a code works, and how much it takes off, is worked out on the server, never on the phone. The till only shows the answer.
2. **One record, every figure.** The same use of a code drives the receipt, the books and every figure on Overview. They cannot disagree.
3. **Nothing is deleted.** Codes are switched off or archived; their history stays. Points used are never removed.

</div>

<div class="pagebreak"></div>

## 1. Overview tab

The Overview shows **sales that used a code** in the period you pick.

### 1.1 The top row

| Control | What it does |
|---|---|
| **7 days · 30 days · 90 days · Month** | The period every figure on this tab covers. *Month* means from the 1st of this month to today. Days follow Kenya time. |
| **Refresh** (circular arrow) | Loads the figures again. |

### 1.2 The four figure tiles

| Tile | What the big number is | Small note under it |
|---|---|---|
| **Codes used** | How many times a code was used on a saved sale or online order | How many different customers used one. Walk-in sales with no customer chosen are not counted here. |
| **Given off** | The total KSh the codes took off | That total as a share of the gross sales on those receipts |
| **Net sales** | What the sales with a code were worth after every discount, without VAT and delivery fee | The gross (before the code) |
| **Avg sale with code** | Net sales ÷ codes used | How much higher or lower that is than the average **till** sale without a code, in the same period (green arrow up, red arrow down) |

<div class="callout note" markdown="1">

**What "Net" means here.** At the till: the receipt total, less VAT, less delivery fee. Online: the order's items, less the code, less points used. Uses that were **fully refunded** are left out; part-refunded ones stay in.

</div>

### 1.3 The count chips

<span class="chip green">Active</span> codes working now · <span class="chip blue">Scheduled</span> codes with a start date still to come · <span class="chip grey">Ended</span> past their end date or all uses taken · <span class="chip grey">Off</span> switched off by hand · <span class="chip red">Refunded</span> (shown only when there are some) how many code sales were refunded, fully or partly, and the KSh refunded.

### 1.4 The four lists

| List | What each line shows | Sorted by |
|---|---|---|
| **Most used** | The code and its name, uses, KSh off, a bar for its share of uses, and its net sales on the right | Most uses first (top 10) |
| **Best return** | Net sales for every KSh 1 the code gave off (for example **KSh 9.5** means each shilling off came with KSh 9.50 of sales), uses, and how much of that code's own gross sales it gave off | Highest return first (top 5) |
| **By product** | Each product sold with a code at the till: quantity sold, its group, net sales and the discount share that fell on it | Biggest discount first (top 15) |
| **By day** | Each day: uses, KSh off, a bar for the day's sales, net sales | Newest day first |

<div class="callout tip" markdown="1">

**Reading Best return.** A high number means the code brought in a lot of sales for little given away. A code near **KSh 1** gave away almost as much as it brought in. Use it to decide which code to run again.

</div>

<div class="pagebreak"></div>

## 2. Codes tab

### 2.1 The list

| Part | What it does |
|---|---|
| **Search codes** | Finds a code by its code, name or note |
| **+ New** | Opens the New promotion form (needs `promotions.manage`) |
| **Live** | Active and scheduled codes |
| **Ended & off** | Codes past their end date, fully used, or switched off |
| **Archived** | Codes put away. They no longer work; their history is kept |
| **All** | Everything. Each chip shows how many codes it holds |

**Each row shows:** the code (bold), its summary, its status chip, *Till* and/or *Online* if it works there, the start date (if scheduled) or end date, a stack icon if it was **made at another branch**, and on the right **uses / total allowed**, a bar for how much is used, and **−KSh** given off so far.

### 2.2 The status of a code

The app decides the status in this order. The first that fits wins.

| Status | When |
|---|---|
| <span class="chip grey">Archived</span> | Someone archived it |
| <span class="chip grey">Off</span> | Someone switched it off |
| <span class="chip grey">Ended</span> | Its end date has passed |
| <span class="chip blue">Scheduled</span> | Its start date is still to come |
| <span class="chip grey">Used up</span> | Uses have reached **Total uses** |
| <span class="chip green">Active</span> | None of the above: it works |

### 2.3 Opening a code

| Part | What it shows or does |
|---|---|
| **Used** | Uses so far, out of the total allowed. *"N held at a till"* means a cashier has applied the code to a sale that is not finished yet |
| **Given off** | KSh taken off so far by this code (full refunds left out) |
| **When · Who · Covers · Minimum · Most off · With other discounts** | The code's rules, in short |
| **Uses** | Every use: customer (or *Walk-in*), time, cashier, receipt or order number, branch, KSh off, and its status |
| **Switch off / Switch on** | Stops or restarts the code at once |
| **Edit** | Opens the form to change it |
| **Archive** (box icon) | Puts the code away for good. It stops working, history kept. **Restore** brings it back switched off |

Only the branch that made a code can change it.

<div class="callout note" markdown="1">

**Held at a till.** When a cashier applies a code, one use is **held for 20 minutes**. If the sale is finished, it becomes a use. If the sale is dropped, the use is given back, or it runs out after 20 minutes. Held uses count toward **Total uses**, so two tills can never give the last use twice.

</div>

### 2.4 New promotion: step 1, Type and code

The form has **four steps**. **Save** is on the last step for a new code, and on every step when changing one. *(The step-by-step form is not in a release yet.)*

**Type** decides which boxes appear next:

| Type | Example | What it fixes |
|---|---|---|
| **% off** | SAVE10: 10% off | The discount is a percentage |
| **KSh off** | SAVE100: KSh 100 off | The discount is an amount |
| **Spend & save** | Spend KSh 1,000, get KSh 100 off | You choose % or KSh; *Spend at least* is the key box |
| **Buy X get Y** | Buy 2 litres, get 500 ml free | Free items: *Buys*, *Gets free* and *Free product* |
| **Free item** | A free item when the conditions are met | Free items: *Gets free* and *Free product* |
| **Chosen people** | Only the customers you pick | You choose % or KSh; *Who* is fixed to chosen customers |
| **First buy** | For a customer who has never bought | You choose % or KSh; *Who* is fixed to new customers |

| Box | What to enter | What it affects |
|---|---|---|
| **Code** | What the customer says or types, e.g. SAVE10. Capitals, no spaces, up to 24 characters. The shuffle button makes a random one | What the cashier types at the till and the customer types online |
| **Name** | A name for you, e.g. *Back to school week* | Shown in lists and on Overview |
| **Note (optional)** | A short line shown with the code | Shown with the code |

### 2.5 Step 2, Discount

| Box | Shown when | What it does |
|---|---|---|
| **% off / KSh off** switch | Spend & save, Chosen people, First buy | Picks a percentage or an amount |
| **Discount** | All types except free items | The % (0 to 100) or KSh taken off the items the code covers |
| **Buys** | Buy X get Y | How many covered items earn the free ones |
| **Gets free** | Buy X get Y, Free item | How many free. For Buy X get Y: free for every *Buys* bought |
| **Spend at least / Min. purchase** | Always | The covered items must come to at least this, after their own item discounts. Below it, the till refuses the code and says how much more to add |
| **Cap (optional)** | % off only | The most KSh the code can ever take off one sale |
| **Free product** | Free items | The product given free. The cashier adds it to the cart; the code lowers its price to zero |

<div class="callout tip" markdown="1">

**Example.** 10% off, Cap KSh 500, Min. purchase KSh 2,000. A KSh 3,000 cart gets KSh 300 off. A KSh 8,000 cart would get KSh 800, but the cap holds it to **KSh 500**. A KSh 1,500 cart is refused: "Add KSh 500.00 more."

</div>

### 2.6 Step 3, Who and what

| Box | Choices | What it affects |
|---|---|---|
| **Covers** | **All**, **Items** (pick products), **Groups** (pick categories) | Only covered items get the discount and count toward the minimum. If nothing in the cart is covered, the code is refused and the till lists what it covers |
| **Who can use it** | **Anyone**, **Chosen** (pick customers), **New** (never bought before) | For Chosen and New, the cashier must choose the customer first |
| **Customers** | Search name or phone, tick | Only these customers can use a Chosen code |

### 2.7 Step 4, When and rules

| Box | What it does |
|---|---|
| **Starts** | Before this, the code shows as *Scheduled* and is refused. Empty = from now |
| **Ends** | After this, the code shows as *Ended* and is refused. Empty = no end |
| **Total uses** | The most times the code can be used, by everyone together. Empty = no limit |
| **At the till** | The code works at the till |
| **Online shop** | The code works on your website. Only possible for **% or KSh off, for Anyone, on All products** |
| **Show on the website** | Shows the code on your website (only when Online shop is on) |
| **Once per customer** | Each customer can use it once. The cashier must choose the customer |
| **Combine with other discounts** | Off: the code is refused if the sale already has an item %, a cart discount or points. On: they add up |
| **Switch on when saved** | New codes only. Off: saved but not working until you switch it on |
| **Also at branches** | The code also works at the branches you tick. Without it, it works only at the branch that made it |

<div class="pagebreak"></div>

## 3. Referrals tab

A customer gives their **personal referral code** (for example DENNIS482) to a friend. The friend's first purchase makes both sides earn.

<div class="flow" markdown="1">

**How a referral moves**

<span class="step">Cashier chooses the **new** customer and types the referrer's code</span> → <span class="step"><b>Pending</b>: code applied, sale not saved yet</span> → <span class="step"><b>Qualified</b>: first purchase saved, checks run</span> → <span class="step">Wait (*Wait before rewards*)</span> → <span class="step"><b>Rewarded</b>: both sides get their reward</span>

</div>

If the sale is cancelled or refunded before the rewards, the referral is **Cancelled**. If it is refunded after, rewards are taken back where still possible (unused codes stopped, unspent wallet credit and points removed).

### 3.1 The programme card

Shows the running programme: its name, **Referrer gets**, **New customer gets**, and its rules as chips: the minimum first purchase, the wait in days, *Flagged checked* (a manager checks flagged ones), and the end date. **Change** edits it; **New** starts another, which **replaces** the one running at this branch.

### 3.2 The figure tiles

| Tile | What the big number is | Small note under it |
|---|---|---|
| **Referrals** | Referrals made in the period | How many were rewarded |
| **Waiting** | Qualified plus pending: not rewarded yet | How many are flagged (red when any) |
| **Rewards cost** | What the rewards given in the period cost | The part paid as wallet credit |
| **New customers bought** | Everything referred customers have bought in the period since they came, net of VAT and delivery | Their first purchases, in KSh |

<div class="callout note" markdown="1">

**New customers bought** is what referred customers spent. It is not "extra sales caused by referrals": some of them might have come anyway.

</div>

Extra chips appear when there are some: **points given**, **reward codes not used yet**, **KSh taken back**, and **cancelled / refused**.

### 3.3 The Referrals list and its checks

**To check** shows qualified, pending and flagged referrals; **All** shows every one in the period. Each line: referrer → new customer, status, time, code used, first purchase, receipt, cashier, and the reason if it ended.

| Flag | Raised when |
|---|---|
| **Many referrals in a day** | The referrer already had 2 or more referrals qualify in the last 24 hours |
| **Same cashier again** | The same cashier has served 2 or more of this referrer's referrals |
| **Just over the minimum** | The first purchase was less than 10% above the minimum |
| **Customer added at the till** | The new customer was added less than 15 minutes before the sale |
| **Phone close to the referrer's** | The last 6 digits of both phone numbers match |
| **Refunded after reward** | The sale was refunded after the rewards were given |

**Give rewards** gives both sides their rewards now. **Refuse** gives none and needs a reason; a welcome discount already taken stays. Both are recorded.

### 3.4 Top referrers

Each referrer: code, referrals in, rewarded, flagged, and what their rewards cost. **Hold** (pause icon) stops the code until it is let work again. **Revoke** (ban icon) stops it for good. Both need a reason.

### 3.5 The programme form

**Step 1, Rewards**

| Box | What it does |
|---|---|
| **Name** | The programme's name |
| **Referrer gets** | **KSh off** or **% off** or **Free item**: a personal code the referrer uses on a later visit. **Wallet**: credit put in their wallet. **Points**: loyalty points |
| **New customer gets** | **KSh off**, **% off** (up to 90%) or **Free item**: taken off the first purchase itself. **Wallet** or **Points**: given with the rewards after the wait |

**Step 2, First purchase**

| Box | What it does |
|---|---|
| **At least** | The first purchase must reach this for the referral to count |
| **Cap** | % welcome only: the most KSh it can take off |
| **Must include** | **Anything**, chosen **Items**, or chosen **Groups** |

**Step 3, Timing**

| Box | What it does |
|---|---|
| **Wait before rewards** | Days (0 to 60) between the first purchase and the rewards, so a quick refund can cancel them. 0 = at once |
| **Reward codes last** | Days a referrer's reward code works. Empty = no end |
| **Starts / Ends** | When the programme runs |

**Step 4, Limits**

| Box | What it does |
|---|---|
| **Per referrer** | The most people one customer can refer |
| **In total** | The most referrals the whole programme takes. Then codes are refused: "The referral programme is full" |
| **Rewards per customer** | The most referrer rewards one customer can ever get |
| **'New' = added within** | With *Only recently added customers*: how recent a customer must be |
| **Codes also work at** | Other branches where the codes work |
| **Only recently added customers** | Anyone who has already bought is left out |
| **Phone number needed** | The new customer must have a phone number. Stops one person joining twice |
| **Manager checks flagged ones** | Flagged referrals wait for **Give rewards** or **Refuse** |
| **Combine with other discounts** | As for codes |

**End programme** stops it. Rewards already earned stay.

<div class="pagebreak"></div>

## 4. Points tab

If points are off, this tab shows only the settings (or "Points are off. Ask a manager.").

### 4.1 Points settings (needs `loyalty.configure`)

| Box | What it does | What it affects |
|---|---|---|
| **On / off switch** | Saved straight away. Off: customers keep their points but cannot earn or use them | Every till, the website and debt payments |
| **Points worth KSh 1**, per tier | How many points make KSh 1 off for a Bronze, Silver or Gold customer (default 50, 100, 200) | What a customer's points are worth when used, and every "worth" figure on this tab |
| **% back** (under each tier) | Worked out for you: 2 ÷ points worth KSh 1 × 100. At 50 points, 4% back | Nothing; it helps you compare |
| **Fewest points to use** | The smallest number of points a customer can use at once | When the till lets a customer use points |

<div class="callout key" markdown="1">

**Fixed rules (set in the database, not on this screen)**

- A customer earns **2 points per KSh paid**, and **1 point per KSh of debt paid off**.
- **Silver** at 20,000 points, **Gold** at 60,000. A tier never goes down.
- Points come **off a purchase or a debt only. Never cash.**
- Without the **Promotions** add-on (not in a release yet), sales earn no new points, but points a customer already has can still be used at the till.

</div>

### 4.2 The figures

The period choice (**Month · Last · Year · All**) covers *Earned*, *Used*, *Off profit* and *Who used points*. *Held now*, *By tier* and *Most points held* are always as of now.

| Tile | What it is | Note under it |
|---|---|---|
| **Held now** | All points customers hold today | What they are worth, each customer at their tier's value |
| **Earned** | Points earned in the period | How many came from paying debt |
| **Used** | Points used in the period | What they were worth in KSh |
| **Off profit** | KSh of debt paid with points in the period (red when any) | This costs the business on top of sales, so Home takes it off profit |

| List | What it shows |
|---|---|
| **By tier** | For Bronze, Silver, Gold: customers holding points, points per KSh 1, points held and their worth |
| **Who used points** | Each use: customer, where (*Off a sale at the till*, *Off an online order*, *Paid off debt*), time, staff, points and KSh. Tap to open the customer |
| **Most points held** | The 8 customers holding the most, with their tier and worth |

<div class="pagebreak"></div>

## 5. What affects what

| If you change… | It changes… |
|---|---|
| A code's **Discount**, **Cap** or **Free product** | How much comes off each future sale, *Given off*, *Net sales* and *Best return*. Past sales stay as they were |
| **Min. purchase / Spend at least** | Which carts the till accepts. Smaller carts are refused with how much to add |
| **Covers** | Which items get the discount, count toward the minimum, and appear in *By product* |
| **Who can use it**, **Once per customer** | Whether the cashier must choose the customer first |
| **Starts**, **Ends**, **Total uses** | The status (*Scheduled*, *Ended*, *Used up*) and when the till refuses the code |
| **Combine with other discounts** | Whether item %, a cart discount or points can sit on the same sale |
| **Online shop**, **Show on the website** | Whether customers can use and see the code on your website |
| **Switch off**, **Archive** | The code stops at once. *Off* can be switched back on; *Archived* comes back switched off |
| Referral **rewards** | *Rewards cost* and the books (wallet credit: *Referral rewards* and *Customer wallet money*) |
| **Wait before rewards** | How long referrals sit in *Waiting* |
| **Manager checks flagged ones** | Whether flagged referrals need *Give rewards* |
| Referral **limits** | When codes are refused for being full |
| **Points worth KSh 1** | What points are worth when used, and every *worth* figure |
| **Points on/off** | Whether points can be earned and used anywhere |

### Where the money goes in the books

| What happens | Books entry |
|---|---|
| Sale with a code at the till | *Sales* at the price before the code; the code's discount on its own line, **Promotion discounts** (a minus against sales). Referral welcome discounts and used referral reward codes go here too |
| Referral wallet credit | **Referral rewards** (expense) and **Customer wallet money**. Taken back later: the entry is posted again for the smaller amount |
| Points given | Nothing when given. Points cost money only when used, as a discount or against debt |
| Online-shop code | Inside the online order's own figures |

## 6. Why the till refused a code

| The till says | What to do |
|---|---|
| *No promotion uses that code.* | Check the spelling |
| *This promotion is switched off.* / *has been archived.* | Switch it on, or restore it on Codes |
| *This promotion starts on … / ended on …* | Change **Starts** / **Ends** |
| *This promotion is not on at this branch.* | Tick this branch in **Also at branches** |
| *This promotion has been fully used (N of N).* | Raise **Total uses** |
| *This code is for particular customers / once per customer… Choose the customer first.* | Choose the customer on the sale |
| *This code is for a first purchase, and … has bought before.* | It is for new customers only |
| *None of the items in the cart are part of this promotion.* | Add a covered item; the till lists them |
| *This promotion can't be combined with other discounts.* | Remove the item %, cart discount or points, or turn on **Combine** |
| *Spend at least … Add … more.* | Add items, or lower the minimum |
| *Add N more …: it's free with this code.* | Add the free item to the cart |
| *Customers can't use their own referral code.* | The code must be someone else's |
| *Add …'s phone number first: referrals need one.* | Add the phone, or turn off **Phone number needed** |
| *This phone or email already belongs to …* | That person is not a new customer |

<p class="foot">Sources: <code>src/features/PromotionsView.tsx</code>, <code>src/services/promotions.ts</code>, <code>src/components/loyalty/PointsReport.tsx</code>, <code>PointsSettings.tsx</code>, and the database functions <code>promotion_dashboard</code>, <code>referral_dashboard</code>, <code>fn_promo_status</code> and the code checks in <code>supabase/migrations/20261121001_shop_features.sql</code>. Points rules: <code>calculate_customer_tier</code> (<code>20261120001_schema.sql</code>) and <code>20261231055_addons_keep_finishing.sql</code>.</p>
