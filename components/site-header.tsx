import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { BookButton } from "@/components/booking";
import { SiteNav } from "@/components/site-nav";
import { Arrow } from "@/components/arrow";

export function SiteHeader() {
  return (
    <header className="header">
      <div className="shell header-inner">
        <Link className="site-logo" href="/" aria-label="Slide Studio — главная">
          <Image src="/brand.png" width={374} height={160} alt="" />
        </Link>
        <Suspense fallback={<nav aria-label="Главная навигация" />}>
          <SiteNav />
        </Suspense>
        <BookButton className="button button-outline">
          Записаться <Arrow />
        </BookButton>
      </div>
    </header>
  );
}
