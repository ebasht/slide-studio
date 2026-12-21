import type { Metadata } from "next";
import Link from "next/link";
import { Arrow } from "@/components/arrow";
import { photoArchive } from "@/content/photo-archive";

export const metadata: Metadata = {
  title: "Прошедшие занятия",
};

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

export default function ArchivePage() {
  const years = [...new Set(photoArchive.map((item) => item.date.slice(0, 4)))];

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
      <nav className="archive-years" aria-label="Годы занятий">
        {years.map((year) => (
          <a href={`#archive-${year}`} key={year}>
            {year}
          </a>
        ))}
      </nav>
      {years.map((year) => (
        <section className="archive-year" id={`archive-${year}`} aria-labelledby={`archive-title-${year}`} key={year}>
          <h2 id={`archive-title-${year}`}>{year}</h2>
          <ul className="archive-list">
            {photoArchive
              .filter((item) => item.date.startsWith(year))
              .map((item) => {
                const label = dateFormatter.format(new Date(item.date));
                const albumLabel = [`Ознакомиться с фотографиями за ${label} ${year}`, item.group]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <li key={`${item.date}-${item.album}`}>
                    <div>
                      <time dateTime={item.date}>{label}</time>
                      {item.group ? <p>{item.group}</p> : null}
                    </div>
                    <a
                      className="button archive-album"
                      href={item.album}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={albumLabel}
                    >
                      Ознакомиться <Arrow />
                    </a>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </section>
  );
}
