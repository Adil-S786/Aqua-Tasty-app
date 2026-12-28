// The dates a list page needs to load for its quick filter or calendar selection.
// start is inclusive, end is exclusive, both as instants the API can compare.
export type DateRangeParams = { start?: string; end?: string };

export function dateRangeParams(filter: string, [from, to]: [Date | null, Date | null]): DateRangeParams {
  const midnight = (d: Date, addDays = 0) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays).toISOString();
  const now = new Date();

  if (from) return { start: midnight(from), end: midnight(to ?? from, 1) };

  switch (filter) {
    case "today":
      return { start: midnight(now) };
    case "yesterday":
      return { start: midnight(now, -1), end: midnight(now) };
    case "week":
      return { start: midnight(now, -now.getDay()) };
    case "month":
      return { start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString() };
    case "last-month":
      return {
        start: new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString(),
        end: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
      };
    default:
      return {};
  }
}
