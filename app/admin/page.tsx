import { Suspense } from "react";
import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";

const SECTIONS = [
  { href: "/admin/schedule", title: "Расписание", text: "Недельный список занятий, создание и отмена." },
  { href: "/admin/bookings", title: "Заявки", text: "Фильтр, подтверждение, перенос и ручная запись." },
  { href: "/admin/students", title: "Ученики", text: "Поиск, карточки и ручное добавление." },
  { href: "/admin/fleet", title: "Автопарк", text: "Машины, аренда и текущие брони." },
] as const;

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
      <AdminDashboard />
    </Suspense>
  );
}

async function AdminDashboard() {
  await requireAdmin();

  return (
    <main className="admin-shell">
      <header className="admin-head">
        <h1>Админка</h1>
        <form action={logoutAction}>
          <button className="button button-outline" type="submit">
            Выйти
          </button>
        </form>
      </header>

      <section className="admin-hub">
        {SECTIONS.map((section) => (
          <Link className="admin-card admin-hub-link" href={section.href} key={section.href}>
            <h2>{section.title}</h2>
            <p>{section.text}</p>
          </Link>
        ))}
      </section>
    </main>
  );
}
