import { io } from "next/cache";
import { ensureDb } from "@/lib/db";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";
import { formatDayMonth, type PublicSessionMonth } from "@/lib/schedule-format";

export type WinterDate = {
  id: number;
  date: string;
  label: string;
  description: string;
};

export type { PublicSessionMonth };
export {
  VENUE_LABEL,
  formatDayMonth,
  formatDayNumber,
  formatMonthHeading,
  formatTimeRange,
  formatWeekday,
  groupPublicSessionsByMonth,
  polygonDescription,
  venueLabel,
} from "@/lib/schedule-format";

export async function listWinterDates(): Promise<WinterDate[]> {
  await io();
  const db = await ensureDb();
  const result = await db.query<{ id: number; date: string; description: string }>(
    "SELECT id, date::text AS date, description FROM winter_dates ORDER BY date ASC, id ASC",
  );
  return result.rows.map((row) => ({
    id: row.id,
    date: row.date,
    label: formatDayMonth(row.date),
    description: row.description || DEFAULT_WINTER_DESCRIPTION,
  }));
}
