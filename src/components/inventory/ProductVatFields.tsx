// src/components/inventory/ProductVatFields.tsx
// The VAT part of Add product and Edit product: the product's KRA tax type and whether the price
// typed in already includes VAT. The price is saved as typed (20261231080_price_includes_vat.sql).
// With VAT on, a price that includes VAT is split at the till into price before VAT plus VAT, so the
// customer pays exactly that price; without VAT (no KRA eTIMS) the customer pays it as typed.
import { Segmented } from '../shared/Choice';
import { Switch } from '../shared/Switch';
import { formatMoney } from '../../utils/money';
import { VAT_TYPES, priceBeforeVat, priceWithVat, vatRateOf, type VatType } from '../../services/kra/vat';

export function ProductVatFields({ vatType, onVatType, includesVat, onIncludesVat, price }: {
  vatType: VatType;
  onVatType: (t: VatType) => void;
  includesVat: boolean;
  onIncludesVat: (on: boolean) => void;
  price: number;
}) {
  const taxed = vatRateOf(vatType) > 0;
  const hint = VAT_TYPES.find((t) => t.type === vatType)?.hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[10px] font-bold text-app-text-muted">VAT</label>
      <Segmented<VatType>
        size="sm"
        ariaLabel="VAT"
        value={vatType}
        onChange={onVatType}
        options={VAT_TYPES.map((t) => ({ id: t.type, label: t.label }))}
      />
      {hint && <p className="text-[11px] text-app-text-muted">{hint}</p>}
      {taxed && (
        <>
          <Switch
            checked={includesVat}
            onChange={() => onIncludesVat(!includesVat)}
            label="The price I typed includes VAT"
            description="Shelf prices in Kenya usually do."
          />
          {price > 0 && (
            <p className="text-[11px] text-app-text-muted">
              {includesVat
                ? `The customer pays ${formatMoney(price)}. With VAT on, that is ${formatMoney(priceBeforeVat(price, vatType))} before VAT plus ${formatMoney(price - priceBeforeVat(price, vatType))} VAT.`
                : `With VAT on, the customer pays ${formatMoney(priceWithVat(price, vatType))} (${formatMoney(price)} plus ${formatMoney(priceWithVat(price, vatType) - price)} VAT).`}{' '}
              VAT is charged only while KRA eTIMS is connected; until then the customer pays {formatMoney(price)}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
