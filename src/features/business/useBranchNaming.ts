// What the open branch's name is made of: the company name, the branch's place, and its own name
// when it holds the "Own branch name" add-on. The database sets the shown name from these
// (20261230001); the app only shows and edits the parts.
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '../../services/supabaseClient';

export interface BranchNaming {
  company_name: string;
  tenant_id: string;
  is_main: boolean;
  place_label: string;
  own_name: string | null;
  own_name_active: boolean;
  own_name_until: string | null;
  addon_allowed: boolean;
  addon_price: number | null;
  is_company_owner: boolean;
  renames_left: number;
  next_rename_at: string | null;
}

/** The branch's name as the database will build it, for previews. */
export function branchNamePreview(company: string, place: string): string {
  // Runs of spaces become one, as the database does: "Upper   Hill" -> "Upper Hill".
  const p = place.split(' ').filter(Boolean).join(' ');
  return p ? `${company.trim()} ${p}` : company.trim();
}

/** "Kaykays Westlands" with company "Kaykays" -> "Westlands" (same rule as fn_strip_company). */
export function placeFromName(name: string, company: string): string {
  const n = name.trim();
  const c = company.trim();
  if (n.toLowerCase() === c.toLowerCase()) return '';
  if (n.toLowerCase().startsWith(`${c.toLowerCase()} `)) return n.slice(c.length + 1).trim();
  return n;
}

export function useBranchNaming(businessId: string | null | undefined) {
  const [naming, setNaming] = useState<BranchNaming | null>(null);
  const reload = useCallback(async () => {
    if (!businessId) {
      setNaming(null);
      return;
    }
    const { data, error } = await getSupabase().rpc('get_branch_naming', { p_business_id: businessId });
    setNaming(error ? null : (data as BranchNaming));
  }, [businessId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { naming, reload };
}
