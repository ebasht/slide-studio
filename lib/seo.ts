import type { Metadata } from "next";
import { absoluteUrl } from "./site-url";

export const DEFAULT_TITLE = "Контраварийное вождение в Москве и области — Slide Studio";
export const DEFAULT_DESCRIPTION = "Школа повышения водительского мастерства Slide Studio";
export const INDEXABLE_PATHS = [
  "/",
  "/programs",
  "/programs/winter",
  "/programs/safety",
  "/schedule",
  "/cars",
] as const;

export function pageMetadata({
  title,
  description,
  path,
  index = true,
}: {
  title?: string;
  description: string;
  path: string;
  index?: boolean;
}): Metadata {
  const url = absoluteUrl(path);
  const ogTitle = title ? `${title} — Slide Studio` : DEFAULT_TITLE;

  return {
    ...(title ? { title } : { title: { absolute: DEFAULT_TITLE } }),
    description,
    alternates: { canonical: path },
    openGraph: {
      title: ogTitle,
      description,
      url,
      locale: "ru_RU",
      type: "website",
      siteName: "Slide Studio",
      images: ["/hero/winter-convoy.jpg"],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: ["/hero/winter-convoy.jpg"],
    },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  };
}
