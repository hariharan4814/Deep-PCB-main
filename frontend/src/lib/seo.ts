export const APP_NAME = "PCB Inspector";

/** Head tags for a page; every route sets its own. */
export function pageHead(title: string, description: string) {
  const fullTitle = `${title} · ${APP_NAME}`;
  return {
    meta: [
      { title: fullTitle },
      { name: "description", content: description },
      { property: "og:title", content: fullTitle },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
