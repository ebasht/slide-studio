import { faq, locations, programs } from "../content/site";
import { DEFAULT_DESCRIPTION } from "./seo";
import { absoluteUrl, getSiteUrl } from "./site-url";

export function siteGraph() {
  const origin = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "DrivingSchool",
        "@id": `${origin}/#school`,
        name: "Slide Studio",
        url: absoluteUrl("/"),
        email: "slide.studio8@gmail.com",
        description: DEFAULT_DESCRIPTION,
        sameAs: ["https://www.youtube.com/channel/UCJasfcmv0skjRqfJN_0OKEA"],
        areaServed: ["Москва", "Московская область"],
      },
      ...locations.map((location) => ({
        "@type": "Place" as const,
        "@id": `${origin}/#${location.id}`,
        name: location.title,
        address: location.address,
      })),
      ...programs.map((program) => ({
        "@type": "Course" as const,
        name: program.title,
        description: program.intro,
        provider: { "@id": `${origin}/#school` },
        url: absoluteUrl(`/programs/${program.id}`),
      })),
    ],
  };
}

export function faqGraph() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage" as const,
    mainEntity: faq.map(([question, answer]) => ({
      "@type": "Question" as const,
      name: question,
      acceptedAnswer: { "@type": "Answer" as const, text: answer },
    })),
  };
}

export function breadcrumbGraph(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList" as const,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem" as const,
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}
