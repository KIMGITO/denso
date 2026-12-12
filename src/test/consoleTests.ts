// The platform console: screen layout (pages and tabs) and "Search all".
import { PAGES, landingTab, pageCount, pageOf, type Section } from "../features/console/pages";
import { EMPTY_SEARCH_DATA, searchConsole, PER_GROUP } from "../features/console/search";

const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

export function consoleTests() {
  const tabs = PAGES.flatMap((p) => p.tabs.map((t) => t.id));
  eq(tabs.length, new Set(tabs).size, "every tab is on one page only");
  eq(PAGES.length, 12, "pages");
  eq(pageOf("trial").id, "pricing", "free trial sits with the plans");
  eq(pageOf("addons").id, "pricing", "add-ons sit with the plans");
  const approve = pageOf("approvals");
  const waiting: Partial<Record<Section, number>> = { modules: 2, approvals: 1 };
  eq(pageCount(approve, waiting), 3, "page badge adds its tabs");
  eq(landingTab(approve, waiting), "modules", "opens the tab with something waiting");
  eq(landingTab(approve, {}), "requests", "else the first tab");

  const data = {
    ...EMPTY_SEARCH_DATA,
    companies: [{ tenant_id: "t1", name: "Mama Njeri Shop", owner_email: "njeri@example.com", plan_name: "Pro" }],
    payments: [{ id: "p1", tenant_id: "t1", amount: 3000, method: "mpesa", reference: "QK12ABC" }],
  };
  eq(searchConsole("", data), [], "nothing typed, nothing listed");
  eq(searchConsole("njeri shop", data).map((h) => h.key), ["company-t1", "payment-p1"], "words in any order, company name finds its payment");
  const pay = searchConsole("qk12", data)[0];
  eq([pay.section, pay.companyId], ["companies", "t1"], "a payment opens its company");
  eq(searchConsole("free trial", data)[0]?.section, "trial", "screens are found by what is on them");
  const many = { ...EMPTY_SEARCH_DATA, companies: Array.from({ length: 20 }, (_, i) => ({ tenant_id: `c${i}`, name: `Kiosk ${i}` })) };
  eq(searchConsole("kiosk", many).length, PER_GROUP, "a group is capped");
}
