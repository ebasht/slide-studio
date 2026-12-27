import Link from "next/link";
import { locations } from "@/content/site";
import type { Venue } from "@/lib/booking/types";
import { schedulePageHref } from "@/lib/booking/week";

export function ScheduleVenueTabs({
  path,
  month = 0,
  venue,
}: {
  path: "/" | "/schedule" | "/admin/schedule";
  month?: number;
  venue: Venue;
}) {
  return (
    <div className="schedule-venue-tabs" role="tablist" aria-label="Площадка">
      {locations.map((location) => {
        const selected = location.id === venue;
        return (
          <Link
            key={location.id}
            role="tab"
            aria-selected={selected}
            className={selected ? "schedule-venue-tab is-active" : "schedule-venue-tab"}
            href={schedulePageHref(path, { month, venue: location.id })}
          >
            {location.title}
          </Link>
        );
      })}
    </div>
  );
}
