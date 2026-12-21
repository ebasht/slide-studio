import type { ReactNode } from "react";
import { BookingProvider } from "@/components/booking";
import { CookieBanner } from "@/components/cookie-banner";
import { Locations } from "@/components/locations";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <BookingProvider>
      <a className="skip" href="#main">
        К содержанию
      </a>
      <SiteHeader />
      <main id="main">{children}</main>
      <Locations />
      <SiteFooter />
      <CookieBanner />
    </BookingProvider>
  );
}
