import Link from "next/link";
import { Arrow } from "@/components/arrow";
import { JsonLd } from "@/components/json-ld";
import { ProgramGrid } from "@/components/program-card";
import { breadcrumbGraph } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Программы вождения",
  description: "Выберите навык, который хотите отработать. Занятия проходят с инструктором на закрытых площадках.",
  path: "/programs",
});

export default function ProgramsPage() {
  return (
    <section className="shell section catalogue">
      <JsonLd
        data={breadcrumbGraph([
          { name: "Главная", path: "/" },
          { name: "Программы", path: "/programs" },
        ])}
      />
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
