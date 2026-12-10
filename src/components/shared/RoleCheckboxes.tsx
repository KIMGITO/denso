// src/components/shared/RoleCheckboxes.tsx
// Tick the roles that should get something (an email, a mailbox). The choices are the roles the
// app really has (Roles screen), never a typed list, so a role added or removed there changes
// every place that uses this. A role that was saved earlier but no longer exists stays visible,
// marked "(removed)", so it can be unticked.
import { getDynamicRoles } from '../../utils/permissions';
import { Checkbox } from './Checkbox';

export interface RoleChoice { role: string; removed: boolean }

/** The roles to show: the app's roles minus `exclude`, then any saved role that no longer exists. */
export function roleChoices(value: readonly string[], exclude: readonly string[] = [], known: readonly string[] = Object.keys(getDynamicRoles())): RoleChoice[] {
  const skip = new Set(exclude);
  const real = known.filter((r) => !skip.has(r)).map((role) => ({ role, removed: false }));
  const stale = value.filter((r) => !known.includes(r) && !skip.has(r)).map((role) => ({ role, removed: true }));
  return [...real, ...stale];
}

/** `value` with `role` ticked or unticked, each role once. */
export function toggleRole(value: readonly string[], role: string, on: boolean): string[] {
  const rest = value.filter((r) => r !== role);
  return on ? [...rest, role] : rest;
}

export function RoleCheckboxes({ value, onChange, exclude, disabled = false, className = '' }: {
  value: readonly string[];
  onChange: (roles: string[]) => void;
  /** Roles never offered (e.g. Owner and Admin read everything already). */
  exclude?: readonly string[];
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={`grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 ${className}`}>
      {roleChoices(value, exclude).map(({ role, removed }) => (
        <Checkbox
          key={role}
          label={removed ? `${role} (removed)` : role}
          disabled={disabled}
          checked={value.includes(role)}
          onChange={(on) => onChange(toggleRole(value, role, on))}
        />
      ))}
    </div>
  );
}
