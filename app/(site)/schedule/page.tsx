import type { Metadata } from "next";
import Link from "next/link";
import { ScheduleGroups } from "@/components/schedule-groups";

export const metadata: Metadata = {
  title: "Расписание занятий",
};

export default function SchedulePage() {
  return (
    <section className="shell section schedule-page">
      <Link className="back" href="/">
        ← Главная
      </Link>
      <div className="catalogue-heading">
        <h1>
          Расписание
          <br />
          занятий
        </h1>
        <p>Групповые тренировки на Дмитровском полигоне и индивидуальные занятия в Дзержинском.</p>
      </div>
      <ScheduleGroups />
    </section>
  );
}
