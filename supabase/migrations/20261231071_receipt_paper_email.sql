-- The emailed receipt is the paper receipt (2026-12-19).
--
-- Before: a sale's receipt was emailed as an A4 page made from fn_email_doc, without the shop's
-- receipt settings (header, footer, returns policy, thank-you, PIN, website, paper width), the
-- REFUNDED stamp, points, wallet payment or KRA signature. Now email-drain draws the attached PDF
-- with the same layout code as the printer and the app's Save PDF
-- (supabase/functions/shared/receipt/), from what this function returns.
--
-- Read-only and server-only: email-drain (service_role) calls it for an outbox row whose ref_type
-- is 'receipt'. Staff never call it; staff_email_document still checks orders.view before a
-- receipt email is queued.
--
-- Undo: DROP FUNCTION public.fn_receipt_paper(uuid);  (email-drain then sends the A4 page again)

CREATE OR REPLACE FUNCTION public.fn_receipt_paper(p_tx uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_build_object(
        -- The sale, in the shape the app's Transaction has (ReceiptSale in shared/receipt/types.ts).
        'sale', jsonb_build_object(
            'id', t.id, 'timestamp', t.timestamp, 'staffName', t.staff_name,
            'customerId', t.customer_id, 'customerName', t.customer_name,
            'paymentMethod', t.payment_method::text,
            'total', t.total, 'discount', t.discount, 'tax', t.tax, 'finalTotal', t.final_total,
            'isDelivery', COALESCE(t.is_delivery, false), 'deliveryFee', COALESCE(t.delivery_fee, 0),
            'deliveryMode', COALESCE(t.delivery_mode, 'charged'), 'riderPay', COALESCE(t.rider_pay, 0),
            'walletApplied', COALESCE(t.wallet_applied, 0), 'paymentRef', t.payment_ref, 'note', t.note,
            'promotionCode', t.promotion_code, 'promotionDiscount', COALESCE(t.promotion_discount, 0),
            -- What the customer was charged, not today's price (same as the app's sale list).
            'items', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                           'product', jsonb_build_object('id', COALESCE(p.id, ti.product_id), 'name', COALESCE(p.name, ti.product_name, 'Item'),
                                                         'unit', p.unit, 'price', ti.unit_price),
                           'quantity', ti.quantity, 'discountPercentage', COALESCE(ti.discount_percentage, 0))
                       -- Lines of one sale share created_at: the order they were stored breaks the tie.
                       ORDER BY ti.created_at, ti.ctid)
                FROM public.transaction_items ti LEFT JOIN public.products p ON p.id = ti.product_id
                WHERE ti.transaction_id = t.id), '[]'::jsonb)),
        'business', jsonb_build_object(
            'name', b.name, 'address', b.address, 'contactPhone', b.contact_phone, 'contactEmail', b.contact_email,
            'currency', b.currency, 'isTaxEnabled', b.is_tax_enabled, 'taxPercentage', b.tax_percentage, 'timezone', b.timezone),
        'settings', (SELECT ic.payload FROM public.integration_configurations ic
                     WHERE ic.business_id = t.business_id AND ic.section = 'receipt'),
        'pointsOn', public.fn_points_on(t.business_id),
        -- Points spent at the till on this sale and not given back (getTillPoints in the app).
        'pointsUsed', (SELECT jsonb_build_object('points', sum(r.points), 'value', sum(r.value))
                       FROM public.loyalty_redemptions r WHERE r.transaction_id = t.id AND r.refunded_at IS NULL
                       HAVING count(*) > 0),
        'customer', CASE WHEN c.id IS NULL THEN NULL
                         ELSE jsonb_build_object('phone', c.phone, 'email', c.email, 'points', c.loyalty_points) END,
        -- Its credit notes, for the REFUNDED stamp (loadRefundsForSale in the app).
        'refunds', COALESCE((SELECT jsonb_agg(jsonb_build_object('number', n.number, 'total', n.total) ORDER BY n.created_at)
                             FROM public.credit_notes n WHERE n.transaction_id = t.id), '[]'::jsonb),
        -- Only a signature KRA actually gave (kraService.getSignature in the app).
        'kra', (SELECT to_jsonb(k) FROM public.kra_etims_receipts k
                WHERE k.transaction_id = t.id AND k.status = 'signed' AND k.rcpt_signature IS NOT NULL))
    FROM public.transactions t
    JOIN public.businesses b ON b.id = t.business_id
    LEFT JOIN public.customers c ON c.id = t.customer_id
    WHERE t.id = p_tx AND t.deleted_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.fn_receipt_paper(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_receipt_paper(uuid) TO service_role;
