import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArchiveFromDb } from "@/components/archive-from-db";

export const metadata: Metadata = {
  title: "Прошедшие занятия",
};

export default function ArchivePage() {
  return (
    <section className="shell section archive">
      <Link className="back" href="/#gallery">
        ← Фото с занятий
      </Link>
      <div className="catalogue-heading">
        <h1>
          Прошедшие
          <br />
          занятия
        </h1>
        <p>Фотографии с тренировок в альбомах на Яндекс Диске.</p>
      </div>
      <Suspense fallback={<p>Загружаем архив…</p>}>
        <ArchiveFromDb />
      </Suspense>
    </section>
  );
}
