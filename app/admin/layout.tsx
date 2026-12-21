import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "./admin.css";

export const metadata: Metadata = {
  title: "Админка",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="admin">
      <Suspense fallback={<p className="admin-shell">Загрузка…</p>}>{children}</Suspense>
    </div>
  );
}
