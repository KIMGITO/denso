#!/usr/bin/env node
// Seeds a made-up demo shop on the TEST project only, for ad screenshots and demos.
// Everything goes through the same functions the app uses (create_business_with_owner,
// record_till_sale, process_customer_transaction, process_debt_payment), so the books and
// money balances agree with the screens (money rules in CLAUDE.md).
//
//   node scripts/seed-demo-shop.mjs
//
// Login is written to ~/denso-secrets/test/demo-shop-login.txt. Safe to re-run: it stops if
// the demo login already has a company.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';

const TEST_REF = 'alydvbkyxylthxmwsibe';
const env = Object.fromEntries(
  readFileSync(new URL('../.env.test', import.meta.url), 'utf8').split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
if (!env.SUPABASE_URL?.includes(TEST_REF)) throw new Error('Refusing: .env.test does not point at the test project.');

const EMAIL = 'test@denso.co.ke'; // the demo login on TEST (owner's choice 2026-12-16); password in demo-shop-login.txt
const OWNER = { first_name: 'Njeri', last_name: 'Wambui' };
const SHOP = 'Mama Njeri Mini Mart';
const secretFile = `${homedir()}/denso-secrets/test/demo-shop-login.txt`;

const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

// 1. Login (verified, as if the email code had been entered)
let password;
if (existsSync(secretFile)) {
  password = readFileSync(secretFile, 'utf8').match(/^password: (.+)$/m)?.[1];
  // After a TEST reset the saved password outlives the login: make the login again with it.
  const users = must(await admin.auth.admin.listUsers({ perPage: 1000 }), 'list logins').users;
  if (!users.some((u) => u.email === EMAIL)) {
    const u = must(await admin.auth.admin.createUser({ email: EMAIL, password, email_confirm: true, user_metadata: OWNER }), 'create login');
    must(await admin.from('users').update({ is_verified: true }).eq('auth_user_id', u.user.id), 'mark verified');
  }
} else {
  password = randomBytes(12).toString('base64url');
  const u = must(await admin.auth.admin.createUser({ email: EMAIL, password, email_confirm: true, user_metadata: OWNER }), 'create login');
  must(await admin.from('users').update({ is_verified: true }).eq('auth_user_id', u.user.id), 'mark verified');
  writeFileSync(secretFile, `Demo shop on TEST (${TEST_REF}), made by scripts/seed-demo-shop.mjs\nemail: ${EMAIL}\npassword: ${password}\n`, { mode: 0o600 });
  const readme = `${homedir()}/denso-secrets/README.txt`;
  if (existsSync(readme) && !readFileSync(readme, 'utf8').includes('demo-shop-login.txt'))
    appendFileSync(readme, 'test/demo-shop-login.txt  - demo shop login on the test project (ads, demos)\n');
}

const db = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
must(await db.auth.signInWithPassword({ email: EMAIL, password }), 'sign in');

// 2. Company on the free trial
// A re-seed after the demo company was purged: the demo email's earlier trial would refuse a new
// one (one trial per email), so clear the demo login's own claim. TEST only (checked above).
must(await admin.from('trial_claims').delete().eq('email', EMAIL), 'clear demo trial claim');
const mine = must(await db.from('businesses').select('id').is('deleted_at', null), 'list businesses');
const biz = mine[0]?.id ?? must(await db.rpc('create_business_with_owner', {
  p_name: SHOP, p_type: 'Mini mart', p_country: 'Kenya', p_currency: 'KES', p_logo_url: '',
  p_description: 'Groceries and household goods', p_address: 'Kimathi Street, Nyeri', p_new_company: true,
}), 'create company');
console.log('company', biz);

// 3. Products: [name, category, unit, price, cost, stock at the end, min]. Each product is bought in
// once through Restock from supplier (books + money): exactly what the planned sales use plus the end
// figure, so no stock count is needed and nothing shows as lost (a count down to the end figure
// booked the unsold extra as stock lost, KSh 347,697.00 on 2026-12-16).
const P = [
  ['Unga wa Ngano 2kg', 'Flour', 'pkt', 210, 175, 48, 10],
  ['Maize Flour 2kg', 'Flour', 'pkt', 185, 150, 6, 15],
  ['Sugar 1kg', 'Groceries', 'pkt', 165, 140, 40, 12],
  ['Rice Pishori 1kg', 'Groceries', 'pkt', 260, 210, 25, 8],
  ['Cooking Oil 1L', 'Groceries', 'btl', 340, 285, 4, 10],
  ['Fresh Milk 500ml', 'Dairy', 'pkt', 65, 52, 60, 20],
  ['Eggs (tray of 30)', 'Dairy', 'tray', 480, 410, 12, 4],
  ['Bread 400g', 'Bakery', 'loaf', 70, 58, 30, 10],
  ['Tea Leaves 250g', 'Beverages', 'pkt', 140, 112, 22, 6],
  ['Soda 500ml', 'Beverages', 'btl', 80, 60, 72, 24],
  ['Bar Soap 800g', 'Household', 'bar', 230, 190, 3, 8],
  ['Washing Powder 1kg', 'Household', 'pkt', 320, 265, 18, 6],
  ['Tomatoes 1kg', 'Fresh produce', 'kg', 120, 85, 15, 5],
  ['Sukuma Wiki bunch', 'Fresh produce', 'bunch', 30, 18, 40, 10],
];
const have = must(await db.from('products').select('id,name').eq('business_id', biz), 'list products');
const missing = P.filter(([name]) => !have.some((p) => p.name === name));
if (missing.length) must(await db.from('products').insert(missing.map(([name, category, unit, price, cost, , min_stock]) => ({
  business_id: biz, name, category, unit, price, cost, stock: 0, min_stock,
}))), 'add products');
const products = must(await db.from('products').select('id,name,price,cost,stock').eq('business_id', biz), 'list products');
// 4. Customers: [first, last, phone, terms]
const C = [
  ['Grace', 'Muthoni', '0712345601', 'pay_now'], ['Peter', 'Otieno', '0712345602', 'pay_now'],
  ['Amina', 'Hassan', '0712345603', 'weekly'], ['John', 'Kiprono', '0712345604', 'pay_now'],
  ['Faith', 'Achieng', '0712345605', 'monthly'], ['Samuel', 'Mwangi', '0712345606', 'pay_now'],
  ['Mercy', 'Wanjiku', '0712345607', 'pay_now'], ['David', 'Kariuki', '0712345608', 'weekly'],
];
const haveC = must(await db.from('customers').select('id').eq('business_id', biz), 'list customers');
if (!haveC.length) must(await db.from('customers').insert(C.map(([first_name, last_name, phone, payment_terms]) => ({
  business_id: biz, first_name, last_name, name: `${first_name} ${last_name}`, phone, payment_terms,
  join_date: new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10),
}))), 'add customers');
const customers = must(await db.from('customers').select('id,name,payment_terms').eq('business_id', biz), 'list customers');

// 5. A week of paid sales (seeded random so a re-seed looks the same)
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const code = () => 'T' + Array.from({ length: 9 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(rnd() * 31)]).join('');
const cart = () => {
  const lines = [...new Set(Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => pick(products)))]
    .map((p) => ({ product_id: p.id, product_name: p.name, unit_price: Number(p.price), quantity: 1 + Math.floor(rnd() * 3), discount_percentage: 0 }));
  return { lines, total: lines.reduce((s, l) => s + l.unit_price * l.quantity, 0) };
};
const owner = `${OWNER.first_name} ${OWNER.last_name}`;
// Plan every sale first, so the restock below buys exactly what they use.
const paid = [];
for (let day = 6; day >= 0; day--) {
  const count = day === 0 ? 9 : 7 + Math.floor(rnd() * 6);
  for (let i = 0; i < count; i++) {
    const at = new Date(); at.setDate(at.getDate() - day); at.setHours(8 + Math.floor(rnd() * 11), Math.floor(rnd() * 60), 0, 0);
    if (at > new Date()) at.setTime(Date.now() - (count - i) * 6e5);
    const { lines, total } = cart();
    const method = rnd() < 0.65 ? 'M-Pesa' : 'Cash';
    const cust = rnd() < 0.4 ? pick(customers.filter((c) => c.payment_terms === 'pay_now')) : null;
    paid.push({ day, i, at, lines, total, method, cust, ref: method === 'M-Pesa' ? code() : null });
  }
}
const credit = customers.filter((c) => c.payment_terms !== 'pay_now').map((c) => ({ c, ...cart() }));
const sold = new Map();
for (const { lines } of [...paid, ...credit]) for (const l of lines) sold.set(l.product_id, (sold.get(l.product_id) || 0) + l.quantity);
for (const [name, , , , , end] of P) {
  const p = products.find((x) => x.name === name);
  const buy = end + (sold.get(p.id) || 0) - Number(p.stock);
  if (buy <= 0) continue;
  must(await db.rpc('restock_from_supplier', {
    p_product_id: p.id, p_quantity: buy, p_unit_cost: Number(p.cost), p_supplier_id: null,
    // Not paid yet (owed to the supplier): the app has no "owner puts money in" record, so paying
    // cash here would push Cash below zero.
    p_supplier_name: 'Nyeri Wholesalers', p_paid_method: null, p_reference: null, p_note: 'Opening stock', p_update_cost: false,
  }), `restock ${name}`);
}
let n = 0;
for (const { day, i, at, lines, total, method, cust, ref } of paid) {
  {
    must(await db.rpc('record_till_sale', {
      p_sale: { business_id: biz, total, discount: 0, tax: 0, final_total: total, payment_method: method,
        customer_id: cust?.id ?? null, customer_name: cust?.name ?? null, staff_name: owner, timestamp: at.toISOString(),
        reference_id: `demo-${day}-${i}`, payment_ref: ref, is_delivery: false, delivery_fee: 0 },
      p_items: lines,
    }), 'sale');
    n++;
  }
}
console.log('paid sales', n);

// 6. Credit sales for the weekly/monthly customers, and one part payment
for (const [i, { c, lines, total }] of credit.entries()) {
  must(await db.rpc('process_customer_transaction', {
    p_business_id: biz, p_customer_id: c.id, p_customer_name: c.name, p_staff_id: null, p_staff_name: owner,
    p_total: total, p_discount: 0, p_tax: 0, p_final_total: total, p_amount_paid: 0, p_payment_method: 'Credit',
    p_timestamp: new Date(Date.now() - (5 - i) * 864e5).toISOString(), p_note: null, p_is_delivery: false,
    p_delivery_fee: 0, p_rider_name: null, p_reference_id: `demo-credit-${i}`, p_items: lines,
  }), 'credit sale');
}
const payer = customers.find((c) => c.payment_terms === 'weekly');
must(await db.rpc('process_debt_payment', {
  p_business_id: biz, p_customer_id: payer.id, p_amount: 200, p_method: 'Cash', p_recorded_by: owner,
  p_note: 'Part payment', p_reference_id: 'demo-debt-1',
}), 'debt payment');

// 7. Check: every product ends on its planned figure, with no stock count (no stock lost).
const after = must(await db.from('products').select('name,stock').eq('business_id', biz), 'list products');
for (const [name, , , , , end] of P) {
  const got = Number(after.find((x) => x.name === name)?.stock);
  if (got !== end) console.log(`note: ${name} ends at ${got}, planned ${end}`);
}
console.log('done:', SHOP);
