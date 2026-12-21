import { Arrow } from "@/components/arrow";
import { formatDayMonth, listPhotoAlbums } from "@/lib/content";

export async function ArchiveFromDb() {
  const photoArchive = await listPhotoAlbums();
  const years = [...new Set(photoArchive.map((item) => item.date.slice(0, 4)))];

  return (
    <>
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
                const label = formatDayMonth(item.date);
                const albumLabel = [`Ознакомиться с фотографиями за ${label} ${year}`, item.group]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <li key={item.id}>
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
    </>
  );
}
