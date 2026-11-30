// supabase/functions/shared/appFacts.ts
// The rest of the app beyond the books, for the Home advisor: who sold what, staff hours,
// deliveries, online orders, customer feedback and reviews, unclaimed mobile money.
// Read with the signed-in person's own access (RLS), so a role that can't see a part
// simply gets nothing for it. Every part is optional: one failing read never stops advice.

const CENTS = 100;
const TENTHS = 10;
const MS_PER_HOUR = 3_600_000;
const MAX_SALES_ROWS = 5000;
const MAX_ROWS = 2000;
const MAX_FEEDBACK_ROWS = 500;
const MAX_UNCLAIMED_ROWS = 1000;
const TOP_STAFF = 8;
const RECENT_COMMENTS = 5;
const COMMENT_CHARS = 160;
const DATE_CHARS = 10;

type Row = Readonly<Record<string, unknown>>;
interface QueryResult { readonly data: readonly Row[] | null; readonly error: { readonly message: string } | null }
/** The parts of the Supabase query builder this file uses. */
interface Query extends PromiseLike<QueryResult> {
  eq(column: string, value: unknown): Query;
  is(column: string, value: null): Query;
  gte(column: string, value: string): Query;
  lte(column: string, value: string): Query;
  order(column: string, options: { readonly ascending: boolean }): Query;
  limit(count: number): Query;
}
interface Db { from(table: string): { select(columns: string): Query } }

const num = (v: unknown): number => Number(v) || 0;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const money = (v: number): number => Math.round(v * CENTS) / CENTS;
const oneDecimal = (v: number): number => Math.round(v * TENTHS) / TENTHS;
const average = (values: readonly number[]): number | null =>
  values.length ? oneDecimal(values.reduce((s, v) => s + v, 0) / values.length) : null;

/** A period's first and last instant in Nairobi (UTC+3, no daylight saving). */
const bounds = (start: string, end: string): { readonly from: string; readonly to: string } =>
  ({ from: `${start}T00:00:00+03:00`, to: `${end}T23:59:59.999+03:00` });

async function safe<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[appFacts] ${label} not read:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function rows(query: PromiseLike<QueryResult>): Promise<readonly Row[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data ?? [];
}

interface StaffSales { readonly name: string; readonly sales: number; readonly orders: number }

function salesByStaff(list: readonly Row[]) {
  const totals = list.reduce<Readonly<Record<string, StaffSales>>>((acc, t) => {
    const name = str(t.staff_name) || "Unknown";
    const prev = acc[name] ?? { name, sales: 0, orders: 0 };
    return { ...acc, [name]: { name, sales: prev.sales + num(t.total), orders: prev.orders + 1 } };
  }, {});
  return {
    byPerson: Object.values(totals)
      .map((r) => ({ ...r, sales: money(r.sales) }))
      .sort((a, b) => b.sales - a.sales)
      .slice(0, TOP_STAFF),
    deliveryOrders: list.filter((t) => t.is_delivery === true).length,
    totalOrders: list.length,
  };
}

function ordersByStatus(list: readonly Row[]) {
  const byStatus = list.reduce<Readonly<Record<string, { readonly count: number; readonly total: number }>>>((acc, o) => {
    const key = str(o.status) || "unknown";
    const prev = acc[key] ?? { count: 0, total: 0 };
    return { ...acc, [key]: { count: prev.count + 1, total: money(prev.total + num(o.total)) } };
  }, {});
  return { orders: list.length, byStatus };
}

export async function readAppFacts(db: Db, businessId: string, start: string, end: string) {
  const { from, to } = bounds(start, end);

  const [staff, team, online, feedback, reviews, unclaimed] = await Promise.all([
    // Sales per person who rang them up, and how many went out for delivery.
    safe("sales by staff", async () => salesByStaff(await rows(
      db.from("transactions").select("staff_name, total, is_delivery")
        .eq("business_id", businessId).is("deleted_at", null)
        .gte("timestamp", from).lte("timestamp", to).limit(MAX_SALES_ROWS),
    ))),
    // Hours worked in the period (closed shifts) and who is on now.
    safe("shifts", async () => {
      const list = await rows(
        db.from("shifts").select("start_time, end_time, status")
          .eq("business_id", businessId).is("deleted_at", null)
          .gte("start_time", from).lte("start_time", to).limit(MAX_ROWS),
      );
      const hours = list
        .filter((r) => str(r.end_time))
        .reduce((s, r) => s + Math.max(0, (Date.parse(str(r.end_time)) - Date.parse(str(r.start_time))) / MS_PER_HOUR), 0);
      return { shifts: list.length, hoursWorked: oneDecimal(hours), onShiftNow: list.filter((r) => r.status === "Active").length };
    }),
    // Website orders: how many, how much, and how many never got paid.
    safe("online orders", async () => ordersByStatus(await rows(
      db.from("online_orders").select("status, total")
        .eq("business_id", businessId).gte("created_at", from).lte("created_at", to).limit(MAX_ROWS),
    ))),
    // What customers said: ratings, complaints still open, a few recent comments.
    safe("feedback", async () => {
      const list = await rows(
        db.from("complaints").select("rating, comment, resolved, feedback_type, sentiment, timestamp")
          .eq("business_id", businessId).is("deleted_at", null)
          .gte("timestamp", from).lte("timestamp", to).order("timestamp", { ascending: false }).limit(MAX_FEEDBACK_ROWS),
      );
      return {
        count: list.length,
        averageRating: average(list.map((c) => num(c.rating)).filter((r) => r > 0)),
        openComplaints: list.filter((c) => c.feedback_type === "complaint" && c.resolved !== true).length,
        negative: list.filter((c) => c.sentiment === "negative").length,
        recentComments: list
          .filter((c) => str(c.comment))
          .slice(0, RECENT_COMMENTS)
          .map((c) => ({ rating: num(c.rating), type: str(c.feedback_type), text: str(c.comment).slice(0, COMMENT_CHARS) })),
      };
    }),
    safe("website reviews", async () => {
      const list = await rows(
        db.from("website_reviews").select("rating, status, staff_reply")
          .eq("business_id", businessId).gte("created_at", from).lte("created_at", to).limit(MAX_FEEDBACK_ROWS),
      );
      return {
        count: list.length,
        averageRating: average(list.map((r) => num(r.rating))),
        waitingForApproval: list.filter((r) => r.status === "pending").length,
        unanswered: list.filter((r) => !str(r.staff_reply)).length,
      };
    }),
    // Mobile money that arrived at the till but isn't matched to a sale yet (all time).
    safe("unclaimed payments", async () => {
      const list = await rows(
        db.from("mpesa_till_payments").select("amount, created_at")
          .eq("business_id", businessId).eq("status", "unclaimed").limit(MAX_UNCLAIMED_ROWS),
      );
      const dates = list.map((p) => str(p.created_at)).filter(Boolean).sort();
      return {
        count: list.length,
        total: money(list.reduce((s, p) => s + num(p.amount), 0)),
        oldest: dates.length ? dates[0].slice(0, DATE_CHARS) : null,
      };
    }),
  ]);

  return {
    salesByStaff: staff,
    team,
    onlineStore: online?.orders ? online : null,
    customerFeedback: feedback?.count ? feedback : null,
    websiteReviews: reviews?.count ? reviews : null,
    unclaimedMobileMoney: unclaimed?.count ? unclaimed : null,
  };
}

export type AppFacts = Awaited<ReturnType<typeof readAppFacts>>;
