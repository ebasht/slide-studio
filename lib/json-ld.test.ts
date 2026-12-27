import assert from "node:assert/strict";
import { test } from "node:test";
import { breadcrumbGraph, faqGraph, siteGraph } from "./json-ld.ts";

test("site graph includes school, places, and courses", () => {
  const graph = siteGraph();
  const types = graph["@graph"].map((node) => node["@type"]);
  assert.ok(types.includes("DrivingSchool"));
  assert.equal(types.filter((type) => type === "Place").length, 2);
  assert.equal(types.filter((type) => type === "Course").length, 2);
  assert.equal(JSON.stringify(graph).includes("telephone"), false);
  assert.equal(JSON.stringify(graph).includes("Event"), false);
});

test("faq graph uses existing questions", () => {
  const graph = faqGraph();
  assert.equal(graph["@type"], "FAQPage");
  assert.equal(graph.mainEntity.length, 5);
});

test("breadcrumbs point at absolute URLs", () => {
  const graph = breadcrumbGraph([
    { name: "Главная", path: "/" },
    { name: "Программы", path: "/programs" },
  ]);
  assert.equal(graph.itemListElement[1].item, "https://slide-studio.ru/programs");
});
