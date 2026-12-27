import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/site-shell";

export const metadata: Metadata = {
  title: "Страница не найдена",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <SiteShell>
      <section className="shell section catalogue">
        <Link className="back" href="/">
          ← Главная
        </Link>
        <div className="catalogue-heading">
          <h1>Страница не найдена</h1>
          <p>Такой страницы нет. Вернитесь на главную или откройте список программ.</p>
        </div>
      </section>
    </SiteShell>
  );
}
