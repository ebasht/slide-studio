import Link from "next/link";

export default function NotFound() {
  return (
    <section className="shell section catalogue">
      <Link className="back" href="/">
        ← Главная
      </Link>
      <div className="catalogue-heading">
        <h1>Страница не найдена</h1>
        <p>Такой страницы нет. Вернитесь на главную или откройте список программ.</p>
      </div>
    </section>
  );
}
