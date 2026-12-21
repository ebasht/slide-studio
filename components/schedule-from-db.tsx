import { ScheduleGroups } from "@/components/schedule-groups";
import { listWinterDates } from "@/lib/content";

export async function ScheduleFromDb({ compact = false }: { compact?: boolean }) {
  const dates = await listWinterDates();
  return <ScheduleGroups compact={compact} dates={dates} />;
}
