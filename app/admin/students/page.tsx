import { Suspense } from "react";
import { io } from "next/cache";
import { logoutAction } from "@/app/admin/actions";
import { CreateStudentForm, StudentTable } from "@/app/admin/students/student-forms";
import { requireAdmin } from "@/lib/auth";
import { listOpenPublicSessions } from "@/lib/booking/sessions";
import { listStudents } from "@/lib/booking/students";

export default function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
      <AdminStudents searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminStudents({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin();
  await io();
  const params = await searchParams;
  const query = String(params.q ?? "").trim();
  const students = await listStudents(query);
  const sessions = await listOpenPublicSessions();

  return (
    <main className="admin-shell admin-shell-wide">
      <header className="admin-head">
        <h1>Ученики</h1>
        <form action={logoutAction}>
          <button className="button button-outline" type="submit">
            Выйти
          </button>
        </form>
      </header>

      <section className="admin-card">
        <h2>Поиск</h2>
        <form className="admin-form admin-inline" method="get">
          <label>
            Фамилия, телефон или машина
            <input name="q" defaultValue={query} />
          </label>
          <button className="button button-outline" type="submit">
            Найти
          </button>
        </form>
      </section>

      <section className="admin-card">
        <h2>Добавить ученика</h2>
        <CreateStudentForm />
      </section>

      <section className="admin-card">
        <h2>Список учеников</h2>
        {students.length === 0 ? (
          <p>Учеников нет.</p>
        ) : (
          <StudentTable students={students} sessions={sessions} />
        )}
      </section>
    </main>
  );
}
