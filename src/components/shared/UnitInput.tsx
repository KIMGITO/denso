// src/components/shared/UnitInput.tsx
// The unit of measure box: pick from the app's list (src/utils/units.ts) or type one that isn't
// there ("debe", "sachet"). Units of the same kind convert by themselves (kg and g, L and ml).
//
//   <Field label="Unit"><UnitInput value={unit} onChange={setUnit} /></Field>
//   <UnitInput value={u} onChange={setU} like="kg" />   // only units that convert with kg
//
// The value saved is the listed spelling ("Kgs" becomes "kg"), or what was typed.
import SearchableDropdown from '../SearchableDropdown';
import { UNITS, findUnit, unitLabel, unitsLike } from '../../utils/units';

/** The longest unit the database takes (change_product_unit, 20261231074). */
export const UNIT_MAX_LENGTH = 30;

interface UnitInputProps {
  value: string;
  onChange: (unit: string) => void;
  /** Only offer units that convert with this one (a recipe line for flour counted in kg). */
  like?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export default function UnitInput({ value, onChange, like, placeholder = 'Choose a unit', disabled, className }: UnitInputProps) {
  const keys = like ? unitsLike(like) : UNITS.map((u) => u.key);
  const items = keys.map((key) => ({ id: key, label: key, sublabel: findUnit(key)?.hint }));
  // A saved unit that isn't one of the choices (typed earlier, or an old spelling) still shows.
  const shown = unitLabel(value);
  return (
    <SearchableDropdown
      items={items}
      selectedValue={shown}
      onChange={(v) => onChange(unitLabel(v))}
      placeholder={placeholder}
      searchPlaceholder="Find or type a unit"
      disabled={disabled}
      className={className}
      // With "like", only units of that kind are allowed, so nothing else can be typed in.
      allowCustom={like ? undefined : { useLabel: (t) => `Use "${t}"`, maxLength: UNIT_MAX_LENGTH }}
    />
  );
}
