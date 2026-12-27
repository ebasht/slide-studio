import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { getAdminSession } from "@/lib/auth";
import "./admin.css";

export const metadata: Metadata = {
  title: "Админка",
  robots: { index: false, follow: false },
};

const NAV = [
  { href: "/admin", label: "Админка" },
  { href: "/admin/schedule", label: "Расписание" },
  { href: "/admin/bookings", label: "Заявки" },
  { href: "/admin/students", label: "Ученики" },
  { href: "/admin/fleet", label: "Автопарк" },
] as const;

async function AdminNav() {
  const session = await getAdminSession();
  if (!session) return null;
  return (
    <nav className="admin-nav" aria-label="Разделы админки">
      {NAV.map((item) => (
        <Link href={item.href} key={item.href}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="admin">
      <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>
        <AdminNav />
        {children}
      </Suspense>
    </div>
  );
}
