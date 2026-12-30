import { io } from "next/cache";
import { ScheduleGroups } from "@/components/schedule-groups";
import { listSiteSessions } from "@/lib/booking/sessions";
import { publicScheduleRange } from "@/lib/booking/week";

export async function ScheduleFromDb({
  compact = false,
  monthOffset = 0,
}: {
  compact?: boolean;
  monthOffset?: number;
}) {
  await io();
  const sessions = await listSiteSessions(publicScheduleRange(monthOffset));
  return <ScheduleGroups compact={compact} sessions={sessions} />;
}
