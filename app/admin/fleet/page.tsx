import { Suspense } from "react";
import { io } from "next/cache";
import { logoutAction } from "@/app/admin/actions";
import { CreateFleetCarForm, FleetCarCard } from "@/app/admin/fleet/fleet-forms";
import { requireAdmin } from "@/lib/auth";
import { listFleetWithBookings } from "@/lib/booking/fleet";

export default function AdminFleetPage() {
  return (
    <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
      <AdminFleet />
    </Suspense>
  );
}

async function AdminFleet() {
  await requireAdmin();
  await io();
  const cars = await listFleetWithBookings();

  return (
    <main className="admin-shell">
      <header className="admin-head">
        <h1>Автопарк</h1>
        <form action={logoutAction}>
          <button className="button button-outline" type="submit">
            Выйти
          </button>
        </form>
      </header>

      <section className="admin-card">
        <h2>Добавить машину</h2>
        <CreateFleetCarForm />
      </section>

      <section className="admin-card">
        <h2>Список машин</h2>
        {cars.length === 0 ? (
          <p>Машин нет.</p>
        ) : (
          <ul className="admin-list admin-booking-list">
            {cars.map((car) => (
              <FleetCarCard car={car} key={car.id} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
