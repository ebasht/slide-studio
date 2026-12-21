import type { Metadata } from "next";
import Link from "next/link";
import { Arrow } from "@/components/arrow";
import { ProgramGrid } from "@/components/program-card";

export const metadata: Metadata = {
  title: "Программы вождения",
};

export default function ProgramsPage() {
  return (
    <section className="shell section catalogue">
      <Link className="back" href="/">
        ← Главная
      </Link>
      <div className="catalogue-heading">
        <h1>
          Программы
          <br />
          вождения
        </h1>
        <p>Выберите навык, который хотите отработать. Занятия проходят с инструктором на закрытых площадках.</p>
      </div>
      <ProgramGrid lazy={false} />
      <p className="other-training">
        Можно заниматься на своей машине или выбрать{" "}
        <Link className="fleet-link" href="/cars">
          автомобиль школы
        </Link>
        . Доступность зависит от программы.
      </p>
      <div className="booking-strip">
        <div>
          <h2>Когда можно приехать?</h2>
          <p>Наличие мест школа подтвердит при записи.</p>
        </div>
        <Link className="button button-accent" href="/schedule">
          Посмотреть расписание <Arrow />
        </Link>
      </div>
    </section>
  );
}
