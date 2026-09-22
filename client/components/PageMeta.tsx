import { type ReactNode } from "react";
import { Helmet } from "react-helmet-async";

/** Site-wide SEO / social defaults — override via Vite env when known. */
export const SITE_NAME = "Gomez Framework";
export const SITE_TAGLINE = "More businesses. More freedom. Leverage.";
export const SITE_DESCRIPTION =
  "Gomez Framework builds an intelligent operating layer around your people, processes, and tools — so you run more businesses with more freedom and real leverage.";
export const SITE_THEME_COLOR = "#0b1f3a";
export const SITE_LOCALE = "en_US";
export const SITE_TWITTER = "@gomezframework";
export const SITE_CONTACT_EMAIL = "hello@gomezframework.com";

/**
 * Production origin. Prefer VITE_PUBLIC_SITE_URL (no trailing slash).
 * Falls back to window.origin in the browser, then a stable production host.
 */
export function getSiteOrigin(): string {
  const fromEnv = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)
    ?.trim()
    .replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "https://gomezframework.com";
}

export function absoluteUrl(pathOrUrl: string, origin = getSiteOrigin()): string {
  if (!pathOrUrl) return origin;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const path = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${origin}${path}`;
}

const DEFAULT_OG_IMAGE_PATH = "/logo.png";

export type OgType =
  | "website"
  | "article"
  | "product"
  | "profile"
  | "business.business";

export interface PageMetaProps {
  /** Browser tab + OG title. Appended with " | Gomez Framework" unless `titleFull`. */
  title: string;
  /** Plain-text description (aim ~120–160 chars). */
  description: string;
  /** Canonical path, e.g. "/about". Defaults to current path or "/". */
  canonical?: string;
  /** Absolute or site-relative OG/Twitter image. */
  image?: string;
  /** Image dimensions for OG (defaults assume square logo until a 1200×630 asset exists). */
  imageWidth?: number;
  imageHeight?: number;
  imageAlt?: string;
  imageType?: string;
  /** Suppress site-name suffix in `<title>`. */
  titleFull?: boolean;
  ogType?: OgType;
  /** noindex for auth / app / staging pages. */
  noIndex?: boolean;
  /** Extra keywords (merged with site defaults). */
  keywords?: string[];
  /** Author meta. */
  author?: string;
  /** Article / content timestamps (ISO). */
  publishedTime?: string;
  modifiedTime?: string;
  /** Twitter / X handle override. */
  twitterSite?: string;
  twitterCreator?: string;
  /** Open Graph locale override. */
  locale?: string;
  alternateLocales?: string[];
  /** Theme color override. */
  themeColor?: string;
  /** Structured data JSON-LD object(s). */
  jsonLd?: object | object[];
  /** Children still allowed for rare extra Helmet tags. */
  children?: ReactNode;
}

const DEFAULT_KEYWORDS = [
  "Gomez Framework",
  "business operating system",
  "AI automation",
  "operations",
  "workflow automation",
  "business intelligence",
  "leverage",
];

export default function PageMeta({
  title,
  description,
  canonical,
  image,
  imageWidth = 1435,
  imageHeight = 1096,
  imageAlt,
  imageType = "image/png",
  titleFull = false,
  ogType = "website",
  noIndex = false,
  keywords,
  author = SITE_NAME,
  publishedTime,
  modifiedTime,
  twitterSite = SITE_TWITTER,
  twitterCreator,
  locale = SITE_LOCALE,
  alternateLocales = [],
  themeColor = SITE_THEME_COLOR,
  jsonLd,
  children,
}: PageMetaProps) {
  const origin = getSiteOrigin();
  const fullTitle = titleFull ? title : `${title} | ${SITE_NAME}`;
  const canonicalPath =
    canonical ??
    (typeof window !== "undefined" ? window.location.pathname : "/");
  const canonicalUrl = absoluteUrl(canonicalPath, origin);
  const ogImage = absoluteUrl(image || DEFAULT_OG_IMAGE_PATH, origin);
  const ogImageAlt = imageAlt || `${SITE_NAME} – ${title}`;
  const keywordContent = [...DEFAULT_KEYWORDS, ...(keywords || [])]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(", ");

  const schemas = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];

  const robots = noIndex
    ? "noindex, nofollow, noarchive"
    : "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1";

  return (
    <Helmet prioritizeSeoTags>
      {/* ── Document ── */}
      <html lang={locale.replace("_", "-").split("-")[0] || "en"} />
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <meta name="keywords" content={keywordContent} />
      <meta name="author" content={author} />
      <meta name="application-name" content={SITE_NAME} />
      <meta name="apple-mobile-web-app-title" content={SITE_NAME} />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="format-detection" content="telephone=no,address=no,email=no" />
      <meta name="theme-color" content={themeColor} />
      <meta name="color-scheme" content="dark light" />
      <meta name="referrer" content="strict-origin-when-cross-origin" />
      <link rel="canonical" href={canonicalUrl} />
      <link rel="icon" type="image/png" href="/favicon.png" />
      <link rel="apple-touch-icon" href="/logo.png" />

      {/* ── Robots ── */}
      <meta name="robots" content={robots} />
      <meta name="googlebot" content={robots} />
      <meta name="bingbot" content={robots} />

      {/* ── Open Graph ── */}
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content={ogType} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:locale" content={locale} />
      {alternateLocales.map((loc) => (
        <meta key={loc} property="og:locale:alternate" content={loc} />
      ))}
      <meta property="og:image" content={ogImage} />
      <meta property="og:image:secure_url" content={ogImage} />
      <meta property="og:image:type" content={imageType} />
      <meta property="og:image:width" content={String(imageWidth)} />
      <meta property="og:image:height" content={String(imageHeight)} />
      <meta property="og:image:alt" content={ogImageAlt} />
      {publishedTime ? (
        <meta property="article:published_time" content={publishedTime} />
      ) : null}
      {modifiedTime ? (
        <meta property="article:modified_time" content={modifiedTime} />
      ) : null}

      {/* ── Twitter / X ── */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:site" content={twitterSite} />
      {twitterCreator ? (
        <meta name="twitter:creator" content={twitterCreator} />
      ) : null}
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={ogImage} />
      <meta name="twitter:image:alt" content={ogImageAlt} />

      {/* ── Structured Data ── */}
      {schemas.map((schema, i) => (
        <script key={i} type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      ))}

      {children}
    </Helmet>
  );
}

/* ── Pre-built JSON-LD helpers ─────────────────────────────────────────── */

export function organizationSchema(overrides: Record<string, unknown> = {}) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    legalName: SITE_NAME,
    url: origin,
    logo: absoluteUrl("/logo.png", origin),
    image: absoluteUrl("/logo.png", origin),
    description: SITE_DESCRIPTION,
    email: SITE_CONTACT_EMAIL,
    slogan: SITE_TAGLINE,
    foundingDate: "2024",
    sameAs: [] as string[],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "sales",
      email: SITE_CONTACT_EMAIL,
      availableLanguage: ["English", "Spanish"],
    },
    ...overrides,
  };
}

export function websiteSchema(overrides: Record<string, unknown> = {}) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: origin,
    description: SITE_DESCRIPTION,
    inLanguage: "en-US",
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: absoluteUrl("/logo.png", origin),
    },
    potentialAction: {
      "@type": "SearchAction",
      target: `${origin}/?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
    ...overrides,
  };
}

export function webPageSchema(opts: {
  name: string;
  description: string;
  path?: string;
}) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: opts.name,
    description: opts.description,
    url: absoluteUrl(opts.path || "/", origin),
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: origin },
    about: { "@type": "Organization", name: SITE_NAME },
    primaryImageOfPage: absoluteUrl("/logo.png", origin),
  };
}

export function breadcrumbSchema(
  items: { name: string; path: string }[],
) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path, origin),
    })),
  };
}

export function faqSchema(items: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}

export function serviceSchema(opts: {
  name: string;
  description: string;
  serviceType?: string;
}) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    serviceType: opts.serviceType || "Business consulting",
    name: opts.name,
    description: opts.description,
    provider: {
      "@type": "Organization",
      name: SITE_NAME,
      url: origin,
    },
    areaServed: "Worldwide",
  };
}
