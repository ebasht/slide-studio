import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: DEFAULT_TITLE,
    template: "%s — Slide Studio",
  },
  description: DEFAULT_DESCRIPTION,
  openGraph: {
    locale: "ru_RU",
    type: "website",
    siteName: "Slide Studio",
    images: ["/hero/winter-convoy.jpg"],
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
