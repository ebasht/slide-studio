import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, INDEXABLE_PATHS, pageMetadata } from "./seo.ts";

test("lists only the six indexable paths", () => {
  assert.deepEqual([...INDEXABLE_PATHS], [
    "/",
    "/programs",
    "/programs/winter",
    "/programs/safety",
    "/schedule",
    "/cars",
  ]);
});

test("builds canonical and Open Graph fields for an inner page", () => {
  const metadata = pageMetadata({
    title: "Программы вождения",
    description: "Выберите навык, который хотите отработать. Занятия проходят с инструктором на закрытых площадках.",
    path: "/programs",
  });

  assert.equal(metadata.title, "Программы вождения");
  assert.equal(metadata.alternates?.canonical, "/programs");
  assert.equal(metadata.openGraph?.url, "https://slide-studio.ru/programs");
  assert.equal(metadata.robots, undefined);
});

test("marks cookies as noindex", () => {
  const metadata = pageMetadata({
    title: "Использование cookie",
    description: "Сайт использует cookie и похожие технологии, чтобы страницы открывались корректно и чтобы можно было понять, как посетители пользуются сайтом.",
    path: "/cookies",
    index: false,
  });

  assert.deepEqual(metadata.robots, { index: false, follow: true });
});

test("keeps the default homepage title and description", () => {
  assert.equal(DEFAULT_TITLE, "Контраварийное вождение в Москве и области — Slide Studio");
  assert.equal(DEFAULT_DESCRIPTION, "Школа повышения водительского мастерства Slide Studio");
});
