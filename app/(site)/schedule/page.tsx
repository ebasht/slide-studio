import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ScheduleFromDb } from "@/components/schedule-from-db";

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
      <Suspense fallback={<p>Загружаем расписание…</p>}>
        <ScheduleFromDb />
      </Suspense>
    </section>
  );
}
