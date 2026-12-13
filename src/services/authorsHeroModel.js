// Legacy Authors page hero document — read once as a migration source.
//
// Older versions of the Admin Dashboard stored the floating portraits in:
//   users/{FIXED_USER_ID}/hero/authorsHero
//
// That manager has been retired. The Authors page hero is now driven by the
// existing author documents via `showInAuthorsHero: true`, so this module only
// exposes the legacy document reference plus a normalizer used by the one-time
// migration in DataContext. No component reads or writes this document
// directly anymore.

import { doc } from "firebase/firestore";
import { db } from "../firebase";

export const FIXED_USER_ID = "shared-app-user";
export const AUTHORS_HERO_COLLECTION = `users/${FIXED_USER_ID}/hero`;
export const AUTHORS_HERO_DOC_ID = "authorsHero";

// The old hero stage had four fixed floating positions (spot-1 … spot-4).
export const AUTHORS_HERO_MAX_IMAGES = 4;

export const legacyAuthorsHeroDocRef = () =>
  doc(db, AUTHORS_HERO_COLLECTION, AUTHORS_HERO_DOC_ID);

// Coerce the legacy document into the canonical ordered list of non-empty
// image URL strings. Duplicates keep their first position so a malformed
// selection cannot produce duplicate portraits.
export function getLegacyAuthorsHeroImages(snapshot) {
  if (!snapshot || !snapshot.exists()) return [];

  const data = snapshot.data() || {};
  const source = Array.isArray(data.images) ? data.images : [];
  const seen = new Set();
  const images = [];

  source.forEach((entry) => {
    if (typeof entry !== "string") return;

    const image = entry.trim();

    if (!image || seen.has(image)) return;

    seen.add(image);
    images.push(image);
  });

  return images.slice(0, AUTHORS_HERO_MAX_IMAGES);
}
