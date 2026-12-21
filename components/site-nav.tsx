"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/programs", label: "Программы" },
  { href: "/schedule", label: "Расписание" },
  { href: "/cars", label: "Наши автомобили" },
  { href: "/#team", label: "Инструкторы" },
  { href: "#locations", label: "Площадки" },
];

export function SiteNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Главная навигация">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={pathname === link.href ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
