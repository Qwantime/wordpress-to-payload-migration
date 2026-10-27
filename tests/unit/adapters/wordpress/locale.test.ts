import { isOtherLocale, otherLocalePrefixes, primaryLanguage } from "#adapters/wordpress/locale.ts";

const head = (links: string) => `<html lang="en-US"><head>${links}</head><body></body></html>`;

it("compares primary language subtags only", () => {
  expect(primaryLanguage("en-US")).toBe("en");
  expect(isOtherLocale("en-GB", "en-US")).toBe(false);
  expect(isOtherLocale("fr-FR", "en-US")).toBe(true);
  expect(isOtherLocale(undefined, "en-US")).toBe(false);
  expect(isOtherLocale("fr", undefined)).toBe(false);
});

it("turns hreflang alternates in another language into path prefixes under the base path", () => {
  const html = head(
    '<link rel="alternate" hreflang="en-US" href="https://e.com/site/" />'
      + '<link rel="alternate" hreflang="fr-FR" href="https://e.com/site/fr/" />'
      + '<link rel="alternate" hreflang="ar" href="https://e.com/site/ar/" />'
      + '<link rel="alternate" hreflang="x-default" href="https://e.com/site/" />'
      + '<link rel="alternate" hreflang="de" href="https://de.e.com/site/" />',
  );
  expect(otherLocalePrefixes(html, { origin: "https://e.com", basePath: "/site/", rootLocale: "en-US" })).toEqual([
    "/site/ar/",
    "/site/fr/",
  ]);
});

it("returns no prefixes for a single-locale page such as the Savara demo", () => {
  expect(otherLocalePrefixes(head(""), { origin: "https://e.com", basePath: "/", rootLocale: "en-US" })).toEqual([]);
});

it("turns hreflang alternates into prefixes on a root install, never the root itself", () => {
  const html = head(
    '<link rel="alternate" hreflang="en-US" href="https://e.com/" />'
      + '<link rel="alternate" hreflang="fr-FR" href="https://e.com/fr/" />'
      + '<link rel="alternate" hreflang="fr" href="https://e.com/" />',
  );
  expect(otherLocalePrefixes(html, { origin: "https://e.com", basePath: "/", rootLocale: "en-US" })).toEqual(["/fr/"]);
});
