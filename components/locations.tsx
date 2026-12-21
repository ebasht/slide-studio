import { locations } from "@/content/site";
import { Arrow } from "@/components/arrow";

export function Locations() {
  return (
    <section className="shell section locations" id="locations">
      <div className="section-head">
        <h2>Где проходят занятия</h2>
      </div>
      <div className="location-grid">
        {locations.map((location) => (
          <article className="location-card" id={location.id} key={location.id}>
            <iframe title={location.mapTitle} src={location.mapSrc} loading="lazy" allowFullScreen />
            <div className="location-copy">
              <h3>{location.title}</h3>
              <address>{location.address}</address>
              <a className="text-link" href={location.routeHref} target="_blank" rel="noopener noreferrer">
                Построить маршрут <Arrow />
              </a>
            </div>
          </article>
        ))}
      </div>
      <p className="location-note">Точку встречи и порядок въезда школа подтвердит при записи.</p>
    </section>
  );
}
