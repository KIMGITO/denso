import type { LocationDraft } from '../api';
import { CUSTOMER_FIELDS as F, LIMITS } from '../customerProfile';
import { useStorefront } from '../store';
import { fieldClass, formatPrice } from '../ui';
import { Dropdown } from '../Dropdown';

/**
 * The delivery location in parts, the same parts staff see in the app: area, estate or street,
 * building and house number, a landmark and instructions for the rider.
 */
export default function DeliveryLocationFields({ value, onChange, required = false, showNotes = true }: {
  value: LocationDraft;
  onChange: (next: LocationDraft) => void;
  /** At checkout the area and street are needed; on the profile everything can wait. */
  required?: boolean;
  showNotes?: boolean;
}) {
  const { business, deliveryZones } = useStorefront();
  const set = (key: keyof LocationDraft) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  const zoneValue = deliveryZones.some((z) => z.id === value.zoneId) ? value.zoneId : '';
  const optional = <span className="font-normal text-muted"> (optional)</span>;

  return (
    <div className="space-y-4">
      {deliveryZones.length > 0 && (
        <div className="relative font-medium">
          <span>{F.zone.label}</span>
          <Dropdown
            label={F.zone.placeholder}
            value={zoneValue}
            onChange={(zoneId) => onChange({ ...value, zoneId })}
            options={deliveryZones.map((z) => ({ value: z.id, label: `${z.name} (${formatPrice(business.currency, z.fee)})` }))}
            className="mt-1.5"
            buttonClassName="field mt-0 h-12 px-3 normal-case"
          />
          {/* Keeps the browser's "please fill in" check at checkout, now that the list is a custom one. */}
          {required && <input tabIndex={-1} aria-hidden required value={zoneValue} onChange={() => {}} className="absolute bottom-0 left-4 h-px w-px opacity-0" />}
        </div>
      )}
      <label className="block font-medium">
        {F.address.label}
        <input required={required} maxLength={LIMITS.address} autoComplete="street-address" value={value.address} onChange={set('address')} placeholder={F.address.placeholder} className={fieldClass} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-medium">
          {F.building.label}{optional}
          <input maxLength={LIMITS.building} autoComplete="address-line2" value={value.building} onChange={set('building')} placeholder={F.building.placeholder} className={fieldClass} />
        </label>
        <label className="block font-medium">
          {F.landmark.label}{optional}
          <input maxLength={LIMITS.landmark} value={value.landmark} onChange={set('landmark')} placeholder={F.landmark.placeholder} className={fieldClass} />
        </label>
      </div>
      {showNotes && (
        <label className="block font-medium">
          {F.notes.label}{optional}
          <input maxLength={LIMITS.notes} value={value.notes} onChange={set('notes')} placeholder={F.notes.placeholder} className={fieldClass} />
        </label>
      )}
    </div>
  );
}
