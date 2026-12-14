// src/components/inventory/ProductVatFields.tsx
// The VAT part of Add product and Edit product: the product's KRA tax type and whether the price
// typed in already includes VAT. The product stores its price before VAT (the till adds VAT on
// top), so a price that includes VAT is worked back on save (priceBeforeVat in services/kra/vat.ts).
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
                ? `Saved as ${formatMoney(priceBeforeVat(price, vatType))} before VAT; the customer pays ${formatMoney(priceWithVat(priceBeforeVat(price, vatType), vatType))}.`
                : `The customer pays ${formatMoney(priceWithVat(price, vatType))} with VAT.`}{' '}
              VAT is added only while KRA eTIMS is connected.
            </p>
          )}
        </>
      )}
    </div>
  );
}
