import { sql, type AnyColumn } from "drizzle-orm";
import { DateTime, IANAZone } from "luxon";

export const isTimeZone = (zone: string) => /^[A-Za-z0-9_+\-/]+$/.test(zone) && IANAZone.isValidZone(zone);

/** A Date whose UTC fields read as the wall clock in `zone`. */
export const wallClock = (date: Date, zone: string) =>
  DateTime.fromJSDate(date, { zone }).setZone("utc", { keepLocalTime: true }).toJSDate();

/** SQL: a UTC timestamp column as wall-clock time in `zone`. Inlined so it can be grouped by. */
export const localTime = (column: AnyColumn | ReturnType<typeof sql>, zone: string) => {
  if (!isTimeZone(zone)) throw new Error(`Invalid time zone ${zone}`);
  return sql`((${column}) at time zone 'UTC' at time zone ${sql.raw(`'${zone}'`)})`;
};
