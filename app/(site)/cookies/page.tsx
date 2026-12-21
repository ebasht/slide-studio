import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Использование cookie",
};

export default function CookiesPage() {
  return (
    <section className="shell section cookies-page">
      <Link className="back" href="/">
        ← Главная
      </Link>
      <div className="catalogue-heading">
        <h1>
          Использование
          <br />
          cookie
        </h1>
        <p>
          Сайт использует cookie и похожие технологии, чтобы страницы открывались корректно и чтобы
          можно было понять, как посетители пользуются сайтом.
        </p>
      </div>
      <div className="cookies-copy">
        <h2>Необходимые</h2>
        <p>
          Эти cookie нужны для работы сайта. Сейчас к ним относится сохранение вашего выбора в
          баннере cookie. Без них сайт продолжит открываться, но баннер будет появляться снова.
        </p>
        <h2>Аналитика</h2>
        <p>
          Аналитические cookie помогают смотреть посещаемость и понимать, какие страницы открывают
          чаще. Они включаются только после согласия. Если выбрать «Только необходимые», аналитика
          не используется.
        </p>
        <h2>Как изменить выбор</h2>
        <p>
          Настройки можно поменять в любой момент через пункт «Настройки cookie» внизу сайта. Выбор
          хранится в браузере на этом устройстве.
        </p>
      </div>
    </section>
  );
}
