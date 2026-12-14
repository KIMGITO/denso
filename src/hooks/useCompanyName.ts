import { useBusinessStore } from '../stores/businessStore';
import { usePlanStore } from '../stores/planStore';

/** The company the open branch belongs to; the branch's own name until the plan has loaded. */
export function useCompanyName(): string {
  const branchId = useBusinessStore((s) => s.activeBusinessId);
  const branchName = useBusinessStore((s) => s.businesses.find((b) => b.id === s.activeBusinessId)?.name);
  const companyName = usePlanStore((s) => s.byBusiness[branchId ?? '']?.company_name);
  return companyName || branchName || '';
}
