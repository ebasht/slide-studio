import { io } from "next/cache";
import { ensureDb } from "@/lib/db";
import { DEFAULT_WINTER_DESCRIPTION } from "@/lib/winter-defaults";

export type WinterDate = {
  id: number;
  date: string;
  label: string;
  description: string;
};

const dayMonth = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

export function formatDayMonth(date: string) {
  return dayMonth.format(new Date(`${date}T00:00:00Z`));
}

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
