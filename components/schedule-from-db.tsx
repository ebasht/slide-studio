import { io } from "next/cache";
import { ScheduleGroups } from "@/components/schedule-groups";
import { listOpenPublicSessions } from "@/lib/booking/sessions";
import type { Venue } from "@/lib/booking/types";
import { publicScheduleRange } from "@/lib/booking/week";

export async function ScheduleFromDb({
  compact = false,
  monthOffset = 0,
  venue,
}: {
  compact?: boolean;
  monthOffset?: number;
  venue?: Venue;
}) {
  await io();
  const sessions = await listOpenPublicSessions(publicScheduleRange(monthOffset));
  const visible = venue ? sessions.filter((session) => session.venue === venue) : sessions;
  return <ScheduleGroups compact={compact} sessions={visible} showVenue={!venue} />;
}
