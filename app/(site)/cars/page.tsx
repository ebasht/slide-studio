import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { fleet } from "@/content/site";

export const metadata: Metadata = {
  title: "Наши автомобили",
};

export default function CarsPage() {
  return (
    <section className="shell section fleet">
      <Link className="back" href="/programs">
        ← Все программы
      </Link>
      <div className="catalogue-heading">
        <h1>
          Наши
          <br />
          автомобили
        </h1>
        <p>
          Можно заниматься на своём автомобиле или на машине школы. Выбор зависит от программы и наличия машины на нужную
          дату.
        </p>
      </div>
      <div className="fleet-grid">
        {fleet.map((car) => (
          <article className="fleet-card" id={car.id} key={car.id}>
            <div className="fleet-photo">
              <Image src={car.image} alt="" fill sizes="(max-width: 720px) 50vw, 33vw" />
            </div>
            <div>
              <h2>{car.name}</h2>
              <p>{car.gearbox}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
