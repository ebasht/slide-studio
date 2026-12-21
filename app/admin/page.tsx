import { Suspense } from "react";
import { logoutAction } from "@/app/admin/actions";
import { AlbumRow, CreateAlbumForm } from "@/app/admin/album-forms";
import { CreateWinterDateForm, WinterDateRow } from "@/app/admin/schedule-forms";
import { requireAdmin } from "@/lib/auth";
import { listPhotoAlbums, listWinterDates } from "@/lib/content";

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
      <AdminDashboard />
    </Suspense>
  );
}

async function AdminDashboard() {
  await requireAdmin();
  const [albums, dates] = await Promise.all([listPhotoAlbums(), listWinterDates()]);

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

      <section className="admin-card">
        <h2>Расписание зимней программы</h2>
        <CreateWinterDateForm />
        <ul className="admin-list">
          {dates.map((item) => (
            <WinterDateRow item={item} key={item.id} />
          ))}
        </ul>
      </section>

      <section className="admin-card">
        <h2>Альбомы прошедших занятий</h2>
        <CreateAlbumForm />
        <ul className="admin-list">
          {albums.map((album) => (
            <AlbumRow album={album} key={album.id} />
          ))}
        </ul>
      </section>
    </main>
  );
}
