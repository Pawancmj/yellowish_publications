// Social profile helpers shared by the Admin author form and the public
// Author Details page.
//
// An author document stores one entry per platform:
//
//   socialLinks: {
//     instagram: { enabled: true,  url: "https://instagram.com/username" },
//     facebook:  { enabled: false, url: "" },
//     twitter:   { enabled: false, url: "" },
//     linkedin:  { enabled: false, url: "" },
//   }
//
// Disabled platforms keep their URL so re-enabling the checkbox restores the
// previous value; every public consumer filters on `enabled === true` and a
// valid platform URL, so a disabled platform can never leak onto the site.

export const SOCIAL_PLATFORMS = [
  {
    key: "instagram",
    label: "Instagram",
    domains: ["instagram.com"],
    placeholder: "https://instagram.com/username",
    example: "instagram.com/username",
  },
  {
    key: "facebook",
    label: "Facebook",
    domains: ["facebook.com", "fb.com"],
    placeholder: "https://facebook.com/username",
    example: "facebook.com/username",
  },
  {
    key: "twitter",
    label: "Twitter / X",
    domains: ["twitter.com", "x.com"],
    placeholder: "https://x.com/username",
    example: "x.com/username",
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    domains: ["linkedin.com"],
    placeholder: "https://linkedin.com/in/username",
    example: "linkedin.com/in/username",
  },
];

const PLATFORM_BY_KEY = new Map(
  SOCIAL_PLATFORMS.map((platform) => [platform.key, platform])
);

export function createEmptySocialLinks() {
  return SOCIAL_PLATFORMS.reduce((links, { key }) => {
    links[key] = { enabled: false, url: "" };
    return links;
  }, {});
}

// Accepts any saved/missing shape and always returns the full platform set so
// the form and the public page never have to special-case legacy authors.
export function normalizeSocialLinks(raw) {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  return SOCIAL_PLATFORMS.reduce((links, { key }) => {
    const entry =
      source[key] &&
      typeof source[key] === "object" &&
      !Array.isArray(source[key])
        ? source[key]
        : {};

    links[key] = {
      enabled: entry.enabled === true,
      url: typeof entry.url === "string" ? entry.url : "",
    };
    return links;
  }, {});
}

function parseHttpUrl(value) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return null;

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  return parsed;
}

// Returns the canonical https profile URL when `value` is a real profile URL on
// the given platform, otherwise null. Bare hosts, other platforms and
// non-profile root URLs are rejected.
export function parseSocialUrl(value, platformKey) {
  const platform = PLATFORM_BY_KEY.get(platformKey);
  if (!platform) return null;

  const parsed = parseHttpUrl(value);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const isPlatformHost = platform.domains.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );

  if (!isPlatformHost) return null;

  const path = parsed.pathname.replace(/\/+$/, "");
  if (!path) return null;

  parsed.protocol = "https:";
  parsed.hostname = host;
  return parsed.href;
}

// Validation for the Admin form. An enabled platform must have a profile URL
// that belongs to that platform; disabled platforms are never validated.
export function validateSocialLinks(raw) {
  const links = normalizeSocialLinks(raw);
  const errors = {};

  SOCIAL_PLATFORMS.forEach(({ key, label, example }) => {
    const entry = links[key];
    if (!entry.enabled) return;

    if (!entry.url.trim()) {
      errors[key] = `${label} profile URL is required.`;
      return;
    }

    if (!parseSocialUrl(entry.url, key)) {
      errors[key] = `Enter a valid ${label} profile URL (${example}).`;
    }
  });

  return errors;
}

// Builds the value written to Firestore. Enabled URLs are stored in a
// canonical https form; disabled URLs are kept as typed so they can be reused.
export function sanitizeSocialLinks(raw) {
  const links = normalizeSocialLinks(raw);

  return SOCIAL_PLATFORMS.reduce((result, { key }) => {
    const entry = links[key];
    const url = entry.url.trim();

    result[key] = {
      enabled: entry.enabled,
      url: entry.enabled ? parseSocialUrl(url, key) || url : url,
    };

    return result;
  }, {});
}

// Public view: only enabled platforms with valid profile URLs, in the fixed
// display order. Authors without socialLinks (or with everything disabled)
// produce an empty array, letting the page hide the section entirely.
export function getVisibleSocialLinks(raw) {
  const links = normalizeSocialLinks(raw);

  return SOCIAL_PLATFORMS.flatMap(({ key, label }) => {
    const entry = links[key];
    if (!entry.enabled) return [];

    const url = parseSocialUrl(entry.url, key);
    if (!url) return [];

    return [{ key, label, url }];
  });
}
