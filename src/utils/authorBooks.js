// Pure helpers for the Authors <-> Books relationship.
//
// A book stores its author as a display name (`author`, with `authorsName` as a
// legacy alias) and, for some seeded documents, an `authorId`. The live data
// shows that some of those `authorId` values no longer match the displayed
// author name, while the Admin Book form only edits the name. The name is
// therefore treated as the authoritative link, and `authorId` is used only when
// a book has no usable author name at all.
//
// Authors also carry a `books` array of titles, but those values are stale seed
// text that does not match the real book documents. They are deliberately not
// used for the relationship.

const HONORIFICS = new Set([
  "dr",
  "prof",
  "rev",
  "mr",
  "mrs",
  "ms",
  "miss",
  "shri",
  "smt",
  "sri",
  "col",
  "capt",
  "maj",
  "lt",
  "gen",
]);

export function normalizeName(value) {
  if (typeof value !== "string") return "";

  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function nameTokens(value) {
  return normalizeName(value)
    .split(" ")
    .filter((token) => token && !HONORIFICS.has(token));
}

// True when two names refer to the same person. Titles are ignored, and an
// author's shorter name is accepted inside a fuller name ("Sarfaraz Khader" vs
// "Sarfaraz Abdul Khader"). Single-token names must match exactly so a common
// first name alone can never link the wrong author.
export function isSameAuthorName(a, b) {
  const tokensA = nameTokens(a);
  const tokensB = nameTokens(b);

  if (tokensA.length === 0 || tokensB.length === 0) return false;

  if (tokensA.join(" ") === tokensB.join(" ")) return true;

  const [shorter, longer] =
    tokensA.length < tokensB.length
      ? [tokensA, tokensB]
      : [tokensB, tokensA];

  if (shorter.length < 2) return false;

  const longerTokens = new Set(longer);

  return shorter.every((token) => longerTokens.has(token));
}

export function getBookAuthorNames(book) {
  if (!book || typeof book !== "object") return [];

  const names = [];
  const seen = new Set();

  const pushName = (value) => {
    if (typeof value !== "string") return;

    const name = value.trim();
    const key = normalizeName(name);

    if (!key || seen.has(key)) return;

    seen.add(key);
    names.push(name);
  };

  if (Array.isArray(book.author)) {
    book.author.forEach(pushName);
  } else {
    pushName(book.author);
  }

  pushName(book.authorsName);

  if (Array.isArray(book.authors)) {
    book.authors.forEach((entry) => {
      if (typeof entry === "string") pushName(entry);
      else if (entry && typeof entry === "object") pushName(entry.name);
    });
  }

  if (Array.isArray(book.authorNames)) {
    book.authorNames.forEach(pushName);
  }

  return names;
}

export function getBookAuthorIds(book) {
  if (!book || typeof book !== "object") return [];

  const ids = [];
  const seen = new Set();

  const pushId = (value) => {
    if (value === undefined || value === null) return;

    const id = String(value).trim();

    if (!id || seen.has(id)) return;

    seen.add(id);
    ids.push(id);
  };

  pushId(book.authorId);

  if (Array.isArray(book.authorIds)) {
    book.authorIds.forEach(pushId);
  }

  if (Array.isArray(book.authors)) {
    book.authors.forEach((entry) => {
      if (entry && typeof entry === "object") pushId(entry.id);
    });
  }

  return ids;
}

export function findAuthorByName(name, authors) {
  const pool = Array.isArray(authors) ? authors : [];

  return (
    pool.find(
      (author) =>
        author && isSameAuthorName(name, author.name)
    ) || null
  );
}

export function findAuthorById(id, authors) {
  const key = String(id);
  const pool = Array.isArray(authors) ? authors : [];

  return (
    pool.find(
      (author) =>
        author &&
        author.id !== undefined &&
        author.id !== null &&
        String(author.id) === key
    ) || null
  );
}

// Resolve every author of a book to the matching live author document when one
// exists. Missing author documents are kept as display-only entries so the book
// page can still show the written name without a broken link.
export function resolveBookAuthors(book, authors) {
  if (!book) return [];

  const pool = Array.isArray(authors) ? authors : [];
  const resolved = [];
  const seen = new Set();

  const add = (author, fallbackName) => {
    const name = String(
      (author && author.name) || fallbackName || ""
    ).trim();

    if (!name) return;

    const key =
      author && author.id !== undefined && author.id !== null
        ? `id:${String(author.id)}`
        : `name:${normalizeName(name)}`;

    if (seen.has(key)) return;

    seen.add(key);

    resolved.push({
      key,
      id:
        author && author.id !== undefined && author.id !== null
          ? author.id
          : null,
      name,
      author: author || null,
    });
  };

  const names = getBookAuthorNames(book);

  if (names.length > 0) {
    names.forEach((name) => {
      add(findAuthorByName(name, pool), name);
    });

    return resolved;
  }

  getBookAuthorIds(book).forEach((id) => {
    const author = findAuthorById(id, pool);

    if (author) add(author, author.name);
  });

  return resolved;
}

// Used by Author Details to list only the books that actually belong to the
// author on screen. Other authors' books are always excluded, even when a stale
// `authorId` points at this author.
export function bookBelongsToAuthor(book, author) {
  if (!book || !author) return false;

  const names = getBookAuthorNames(book);

  if (names.length > 0) {
    return names.some((name) =>
      isSameAuthorName(name, author.name)
    );
  }

  return getBookAuthorIds(book).some(
    (id) => id === String(author.id)
  );
}
