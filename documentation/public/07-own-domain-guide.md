# Connect your own web address

Release v1.26.0 · Updated 2026-12-29 from the source code · For: business owners and admins

Your shop website always has a free address, `<your website name>.<platform domain>`. You can also
connect up to five addresses of your own, such as `www.yourshop.co.ke`. This guide takes you from a
bought domain to a working shop at that address, and covers the problems people usually hit.

Screen: **Website > Publishing** (titled "Address and publishing"), card **Web addresses**, section **Your own domains**
(`src/components/website/WebAddressCard.tsx`).

> **Not in a release yet:** the short names in the record table, the **Use www** button and the
> plainer help on that screen came on 2026-12-29. Everything else here is in the app now.

## Before you start

| You need | Why |
|---|---|
| A plan with **Own web address** (Pro Plus, or Pro with the add-on) | Without it the section says "Comes with Pro Plus, or Pro add-on" and the address is refused |
| To be the **owner or an admin** | Only they can change web addresses (the database checks this) |
| To work in the company's **main branch** | A company has one website. Its addresses belong to the main branch; other branches show "Part of your company's website" |
| A **website name** already set | It gives you the free address, which keeps working whatever happens to your own one |
| A domain you have **bought**, and the login to the company you bought it from | You add one or two records there |

Your domain company is where you bought the domain, or wherever its DNS is managed. If your domain
already uses Cloudflare, Cloudflare is where you add the records.

## Which address to connect

**Connect `www.yourshop.co.ke`.** It works with every domain company.

A bare domain (`yourshop.co.ke` with nothing in front) is harder. The record the platform needs is a
**CNAME**, and many domain companies don't allow a CNAME on a bare domain. Some allow it under
another name: "CNAME flattening" (Cloudflare), "ALIAS" or "ANAME". If yours has none of these:

1. Connect `www.yourshop.co.ke` here.
2. At your domain company, set up **URL forwarding** (also called redirect) from `yourshop.co.ke` to
   `https://www.yourshop.co.ke`.

Customers who type the bare domain then land on your shop.

When you type a bare domain, the screen offers a **Use www.yourshop.co.ke** button. When you type a
www address, it reminds you to add the bare one too, if your domain company can.

## Step by step

### 1. Add the address in the app

1. Open **Website > Publishing**.
2. Under **Your own domains**, type the address, for example `www.yourshop.co.ke`. Typing
   `https://` or a page path is fine: they are removed.
3. Press **Connect domain**.

The address now shows **Waiting for your DNS**, with a table under **DNS instructions**.

### 2. Add the records at your domain company

1. Sign in at your domain company and open the domain's **DNS** settings. Look for "DNS", "DNS
   Management", "Zone Editor" or "Manage DNS".
2. **Delete any old record with the same name first.** A name can't have a CNAME and another record
   together. An old `A` or `CNAME` record for `www`, often left by a parking page or an old website,
   is the most common reason an address never starts working.
3. For each row in the table, add a record of that **Type** with that **Name** and **Value**. Each has a
   copy button.

    - **Name:** most domain companies add your domain by themselves. Type the short form the table
      shows under the full name ("or just `www`"). If you type the full name there, it can end up as
      `www.yourshop.co.ke.yourshop.co.ke`. The bare domain itself is written `@`.
    - **Value:** paste it exactly. Some domain companies add a dot at the end; that's fine.
    - **TTL:** leave the default, or choose the lowest offered.
    - **On Cloudflare:** set each record to **DNS only** (grey cloud), not Proxied.

4. Add every row the table shows. The first is the CNAME that points your address to the platform. Any
   TXT rows let the certificate service confirm the address is yours and can speed things up.

Adding these records does not change your email. Email uses other records (MX), which you leave
alone.

### 3. Check

1. Back in the app, press **Check now**.
2. Read the two status lines:

| Line | What it means |
|---|---|
| Address (DNS): **Found** | Your CNAME is in place |
| Address (DNS): **Not found yet** | The record isn't visible yet, or it's wrong. Wait, then check again |
| Address (DNS): **Points elsewhere** | The CNAME points somewhere other than the platform. Fix the value |
| Certificate (https): **Starting**, **Being issued**, **Being installed** | The secure certificate is on its way. This usually takes minutes once the address is found |
| Certificate (https): **Active** | https works |

When both are done, the address shows **Working**.

New records usually show within an hour. Some domain companies take up to a day or two. You don't
have to keep pressing Check now: the platform checks every own address once a day by itself (job `website-domain-recheck`).

### 4. Make it your home address

Press **Make home** on the address you want customers and search engines to use. Every other address,
including the free one, then forwards visitors there, and search engines are given only the home address.

You can make an address home before it works. It only becomes home once it works; until then the
free address stays in use.

### 5. Google sign-in on the new address

Customers can sign in with email at once. Google sign-in on a new address needs a change by the
platform admin, because Google gives no way for the app to make it. Website > Publishing shows "Google
sign-in on <address> will work within 12 hours, once the admin approves the change" until it is done.

## When something goes wrong

| What you see | What to do |
|---|---|
| **Waiting for your DNS** after a day | Check the name isn't doubled (`www.yourshop.co.ke.yourshop.co.ke`), the value is copied exactly, and no old `A` or `CNAME` record for the same name is left |
| **Points elsewhere** | The CNAME's value is wrong, or another service owns the name. Set the value to the one in the table |
| **This address was blocked** | Contact support |
| "That address is already in use by another shop" | Another shop has it working, or added it in the last 14 days. If the domain is yours, contact support |
| "That address belongs to the platform" | Platform addresses can't be connected. Use a domain you bought |
| "Your plan does not include your own web address" | Add **Own web address** to your plan first |
| "Only the main branch holds the company's web addresses" | Switch to the main branch and try again |
| Certificate stays at **Waiting for your DNS** while the address is **Found** | Your domain may have a CAA record that allows only some certificate companies. Remove it, or ask your domain company to allow the one in use |
| A bare domain never works | Your domain company may not allow a CNAME there. Use www and forwarding (see [Which address to connect](#which-address-to-connect)) |
| "Own web addresses aren't switched on yet" | The platform hasn't switched on own addresses yet. Contact support |

## Changing or removing an address

- **Change the home:** press **Make home** on another address, or on the free address.
- **Remove:** press **Remove**, then **Yes, remove**. Afterwards, delete the CNAME at your domain
  company too, so the name doesn't point at the platform with nothing behind it.
- **An address that stops working** (for example, the CNAME was deleted) goes back to **Waiting for
  your DNS** at the next check. The free address is never affected.

## Email from your own domain

Connecting a web address does not change where your email comes from. To send email from your own
domain, add it under **Email > Settings** and add the records shown there. That is a separate step,
with its own records.
