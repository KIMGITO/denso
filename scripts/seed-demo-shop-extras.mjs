#!/usr/bin/env node
// Adds the rest of the demo shop on the TEST project (second branch, supplier, stock transfer,
// supplier stock request, wallet + points, a delivery with a named rider). Run after
// scripts/seed-demo-shop.mjs. Uses the same functions the app uses, so books and balances agree.
//   node scripts/seed-demo-shop-extras.mjs
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const TEST_REF = 'alydvbkyxylthxmwsibe';
const env = Object.fromEntries(
  readFileSync(new URL('../.env.test', import.meta.url), 'utf8').split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
if (!env.SUPABASE_URL?.includes(TEST_REF)) throw new Error('Refusing: .env.test does not point at the test project.');
const password = readFileSync(`${homedir()}/denso-secrets/test/demo-shop-login.txt`, 'utf8').match(/^password: (.+)$/m)[1];
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };
const db = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
must(await db.auth.signInWithPassword({ email: 'test@denso.co.ke', password }), 'sign in');
const owner = 'Njeri Wambui';

const biz = must(await db.from('businesses').select('id,name').is('deleted_at', null).order('created_at'), 'businesses')[0];
console.log('main', biz.name);
const products = must(await db.from('products').select('id,name,price,cost,stock,min_stock').eq('business_id', biz.id).is('deleted_at', null), 'products');
const prod = (n) => products.find((p) => p.name === n);
// node scripts/seed-demo-shop-extras.mjs "website order" runs only that step.
const only = process.argv[2];
const step = async (what, fn) => { if (only && what !== only) return null; try { const r = await fn(); console.log('ok  ', what); return r; } catch (e) { console.log('FAIL', what, '-', e.message); } };

// 1. Supplier, preferred for the low items
const sup = await step('supplier', async () => {
  const have = must(await db.from('suppliers').select('id').eq('business_id', biz.id).is('deleted_at', null), 'list');
  if (have[0]) return have[0].id;
  const [s] = must(await db.from('suppliers').insert({ business_id: biz.id, name: 'Joseph Maina', first_name: 'Joseph', last_name: 'Maina',
    company: 'Nyeri Wholesalers', phone: '0722345678', product_supplied: 'Flour, cooking oil, sugar, soap', last_modified_by: owner }).select('id'), 'add');
  return s.id;
});
if (sup) for (const n of ['Maize Flour 2kg', 'Cooking Oil 1L', 'Bar Soap 800g'])
  await step(`prefer supplier for ${n}`, async () => must(await db.from('products').update({ preferred_supplier_id: sup }).eq('id', prod(n).id), 'prefer'));

// 2. Ask the supplier to restock a low item
await step('ask supplier', async () => must(await db.from('supplier_stock_requests').select('id').eq('business_id', biz.id).eq('status', 'sent'), 'open requests').length ? 'already' : must(await db.rpc('ask_supplier_for_stock',
  { p_product_id: prod('Maize Flour 2kg').id, p_quantity: 60, p_needed_by: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10), p_note: 'Running low', p_supplier_id: sup }), 'ask'));

// 3. Second branch (same company) and a stock transfer to it
const branchId = await step('branch', async () => {
  const all = must(await db.rpc('list_transfer_branches', { p_business_id: biz.id }), 'list branches');
  if (all?.length) return all[0].id;
  return must(await db.rpc('create_business_with_owner', { p_name: 'Karatina Branch', p_type: 'Mini mart', p_country: 'Kenya', p_currency: 'KES',
    p_logo_url: '', p_description: 'Second shop', p_address: 'Karatina Town' }), 'create branch');
});
if (branchId) await step('transfer', async () => must(await db.rpc('send_stock_transfer', {
  p_from_business_id: biz.id, p_to_business_id: branchId,
  p_items: [{ product_id: prod('Sugar 1kg').id, quantity: 10 }, { product_id: prod('Soda 500ml').id, quantity: 24 }, { product_id: prod('Rice Pishori 1kg').id, quantity: 8 }],
  p_note: 'Weekly stock for Karatina', p_reference_id: 'demo-transfer-1' }), 'send'));

// 4. Wallet top-up for a paying customer
const cust = must(await db.from('customers').select('id,name').eq('business_id', biz.id).is('deleted_at', null), 'customers');
await step('wallet top-up', async () => must(await db.rpc('process_wallet_topup', {
  p_business_id: biz.id, p_customer_id: cust.find((c) => c.name === 'Grace Muthoni').id, p_amount: 1500, p_recorded_by: owner, p_note: 'Wallet top-up', p_reference_id: 'demo-topup-1' }), 'topup'));

// 5. A paid delivery with a named rider
await step('delivery with rider', async () => {
  const lines = [['Cooking Oil 1L', 1], ['Rice Pishori 1kg', 2], ['Fresh Milk 500ml', 3]].map(([n, q]) => ({
    product_id: prod(n).id, product_name: n, unit_price: Number(prod(n).price), quantity: q, discount_percentage: 0 }));
  const items = lines.reduce((s, l) => s + l.unit_price * l.quantity, 0);
  const total = items + 100;
  return must(await db.rpc('process_customer_transaction', {
    p_business_id: biz.id, p_customer_id: cust.find((c) => c.name === 'Mercy Wanjiku').id, p_customer_name: 'Mercy Wanjiku', p_staff_id: null, p_staff_name: owner,
    p_total: items, p_discount: 0, p_tax: 0, p_final_total: total, p_amount_paid: total, p_payment_method: 'Cash', p_timestamp: new Date().toISOString(),
    p_note: 'Deliver to Kimathi Estate', p_is_delivery: true, p_delivery_fee: 100, p_rider_name: 'Brian Otieno', p_reference_id: 'demo-delivery-1', p_items: lines,
    p_delivery_mode: 'charged', p_rider_pay: 80 }), 'delivery');
});
console.log('done');

// 5b. The website address, as Website > Address & publishing sets it (the order below needs it)
await step('website address', async () => must(await db.from('businesses').update({ website_slug: 'mama-njeri' }).eq('id', biz.id), 'website address'));

// 5c. Feedback from website visitors, through the function the website's feedback form calls
await step('feedback', async () => {
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const send = async (p_name, p_contact, p_rating, p_comment, p_type) =>
    must(await anon.rpc('submit_website_feedback', { p_slug: 'mama-njeri', p_name, p_contact, p_rating, p_comment, p_type, p_product_id: null }), 'feedback');
  await send('Grace Muthoni', '0712345601', 5, 'Fresh milk every morning and the staff are so friendly. Thank you!', 'feedback');
  await send('Peter Otieno', '0712345602', 2, 'My delivery came an hour late and the bread was squashed.', 'complaint');
  await send('Mercy Wanjiku', '0712345607', 3, 'Please stock brown bread and maize flour in 1 kg packets.', 'suggestion');
});

// 6. A website order from a shopper (a real shopper login, ordering through the same function the website uses)
const SHOPPER = 'delivered+denso-shopper@resend.dev';
const shopperFile = `${homedir()}/denso-secrets/test/demo-shopper-login.txt`;
const { existsSync, writeFileSync } = await import('node:fs');
const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
await step('website order', async () => {
  let spw;
  if (existsSync(shopperFile)) spw = readFileSync(shopperFile, 'utf8').match(/^password: (.+)$/m)[1];
  // After a TEST reset the saved password outlives the login: make the login again with it.
  const gone = !(await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.some((u) => u.email === SHOPPER);
  if (!spw || gone) {
    const { randomBytes } = await import('node:crypto');
    spw = spw ?? randomBytes(12).toString('base64url');
    const u = must(await admin.auth.admin.createUser({ email: SHOPPER, password: spw, email_confirm: true }), 'shopper login');
    must(await admin.from('customer_accounts').insert({ id: u.user.id, business_id: biz.id, name: 'Wanjiru Kamau', phone: '0712345699', email: SHOPPER,
      delivery_address: 'Kimathi Estate, Nyeri' }), 'shopper account');
    writeFileSync(shopperFile, `Demo website shopper on TEST\nemail: ${SHOPPER}\npassword: ${spw}\n`, { mode: 0o600 });
  }
  const sh = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  must(await sh.auth.signInWithPassword({ email: SHOPPER, password: spw }), 'shopper sign in');
  return must(await sh.rpc('place_online_order_at', { p_slug: 'mama-njeri', p_fulfilment: 'delivery', p_address: 'Kimathi Estate, Nyeri', p_notes: 'Please call at the gate',
    p_items: [{ productId: prod('Fresh Milk 500ml').id, quantity: 4 }, { productId: prod('Bread 400g').id, quantity: 2 }, { productId: prod('Sugar 1kg').id, quantity: 2 }] }), 'order');
});
