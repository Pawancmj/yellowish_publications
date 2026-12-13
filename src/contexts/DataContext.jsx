// src/contexts/DataContext.jsx

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";

import { db, auth } from "../firebase";

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  query,
  setDoc,
} from "firebase/firestore";

import {
  signInAnonymously,
  onAuthStateChanged,
} from "firebase/auth";

import { books as initialBooks } from "../data/books";
import { authors as initialAuthors } from "../data/author";
import { seedTestimonials } from "../data/testimonials";
import {
  NO_COVER_PLACEHOLDER,
  NO_PHOTO_PLACEHOLDER,
} from "../utils/coverPlaceholder";

import {
  blogListQuery,
  normalizeBlog,
  createBlog,
  updateBlog,
  deleteBlog,
  blogDocRef,
} from "../services/blogModel";

import {
  getLegacyHeroBookIds,
  legacyHeroDocRef,
} from "../services/heroModel";

import {
  getLegacyAuthorsHeroImages,
  legacyAuthorsHeroDocRef,
} from "../services/authorsHeroModel";

import {
  hasHeroSelectionFields,
  resolveHomepageHeroBooks,
} from "../utils/featuredBooks";

import {
  deriveGenresFromBooks,
  genresDocRef,
  getActiveGenres,
  normalizeGenresSnapshot,
  saveGenresConfig,
} from "../services/genreModel";

import { buildSeedBlogs } from "../data/seedBlogs";

const FIXED_USER_ID = "shared-app-user";
const SHARED_LEADS_PATH = `users/${FIXED_USER_ID}/leads`;

const DataContext = createContext();

export function useData() {
  return useContext(DataContext);
}

export function DataProvider({ children }) {
  // ============================================================
  // STATE
  // ============================================================

  // Static fallback data
  const [books, setBooks] = useState(initialBooks);
  const [authors, setAuthors] = useState(initialAuthors);

  // Firestore data
  const [leads, setLeads] = useState([]);
  const [blogs, setBlogs] = useState([]);
  const [legacyHeroBookIds, setLegacyHeroBookIds] =
    useState([]);

  // Genre configuration. Until the `genres` document exists, the list is
  // derived from the genre values already present on books.
  const [genreConfig, setGenreConfig] = useState([]);
  const [genresDocExists, setGenresDocExists] =
    useState(false);
  const [genresLoading, setGenresLoading] = useState(true);
  const [genresError, setGenresError] = useState(null);

  // Trusted Authors
  const [trustedAuthorPosts, setTrustedAuthorPosts] =
    useState([]);

  // Author Testimonials ("Loved by Authors Worldwide")
  // Static seed shown until the Firestore listener connects.
  const [testimonials, setTestimonials] =
    useState(seedTestimonials);

  // Loading states
  const [legacyHeroLoading, setLegacyHeroLoading] =
    useState(true);
  const [legacyHeroError, setLegacyHeroError] =
    useState(null);
  const [booksListenerError, setBooksListenerError] =
    useState(null);
  const [loading, setLoading] = useState(true);
  const [authorsLoading, setAuthorsLoading] =
    useState(true);
  const [blogsLoading, setBlogsLoading] = useState(true);

  // Auth
  const [currentUser, setCurrentUser] = useState(null);

  // ============================================================
  // UNSUBSCRIBE REFS
  // ============================================================

  const booksUnsubscribeRef = useRef(null);
  const authorsUnsubscribeRef = useRef(null);
  const leadsUnsubscribeRef = useRef(null);
  const publicLeadsUnsubscribeRef = useRef(null);
  const blogsUnsubscribeRef = useRef(null);
  const legacyHeroUnsubscribeRef = useRef(null);
  const heroMigrationStartedRef = useRef(false);
  const authorsHeroMigrationStartedRef = useRef(false);
  const genresUnsubscribeRef = useRef(null);
  const trustedAuthorsUnsubscribeRef = useRef(null);
  const testimonialsUnsubscribeRef = useRef(null);

  // ============================================================
  // SEED REFS
  // ============================================================

  const hasSeededRef = useRef(false);
  const hasSeededBlogsRef = useRef(false);
  const hasSeededTestimonialsRef = useRef(false);

  // First-snapshot counts from the main public listeners.
  // The seed checks reuse these instead of attaching duplicate
  // listeners on the same collections.
  const firstBooksCountRef = useRef(undefined);
  const firstBlogsCountRef = useRef(undefined);
  const firstTestimonialsCountRef = useRef(undefined);
  const firstSnapshotWaitersRef = useRef({});

  const notifyFirstSnapshot = (key, count) => {
    const waiter = firstSnapshotWaitersRef.current[key];
    if (waiter) {
      delete firstSnapshotWaitersRef.current[key];
      waiter(count);
    }
  };

  const waitForFirstSnapshot = (key, getRef, timeoutMs = 10000) =>
    new Promise((resolve) => {
      if (getRef().current !== undefined) {
        resolve(getRef().current);
        return;
      }
      const timer = setTimeout(() => {
        delete firstSnapshotWaitersRef.current[key];
        resolve(undefined);
      }, timeoutMs);
      firstSnapshotWaitersRef.current[key] = (count) => {
        clearTimeout(timer);
        resolve(count);
      };
    });

  // ============================================================
  // 1. AUTH
  // ============================================================

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!user) {
          await signInAnonymously(auth).catch(
            console.error
          );
        } else {
          setCurrentUser({
            uid: FIXED_USER_ID,
          });

          console.log(
            "✅ Auth ready - Full CRUD enabled"
          );
        }
      }
    );

    return unsubscribe;
  }, []);

  // ============================================================
  // 2. PUBLIC READS
  // ============================================================

  useEffect(() => {
    console.log("👂 Starting PUBLIC listeners...");

    let booksReceived = false;
    let authorsReceived = false;

    // ==========================================================
    // PUBLIC BOOKS
    // ==========================================================

    const booksQuery = query(
      collection(
        db,
        `users/${FIXED_USER_ID}/books`
      )
    );

    booksUnsubscribeRef.current = onSnapshot(
      booksQuery,
      (snapshot) => {
        const booksData = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));

        booksReceived = true;

        if (firstBooksCountRef.current === undefined) {
          firstBooksCountRef.current = booksData.length;
          notifyFirstSnapshot("books", booksData.length);
        }

        console.log(
          `📚 LIVE: ${booksData.length} books from Firestore`
        );

        setBooksListenerError(null);

        // Merge Firestore data with static data
        const mergedBooks = [...booksData];

        for (const initialBook of initialBooks) {
          if (
            !booksData.find(
              (b) => b.id === initialBook.id
            )
          ) {
            mergedBooks.push(initialBook);
          }
        }

        setBooks(mergedBooks);

        if (booksReceived && authorsReceived) {
          setLoading(false);
        }
      },
      (error) => {
        console.error(
          "❌ Books listener error:",
          error
        );

        setBooks(initialBooks);
        setBooksListenerError(error);

        booksReceived = true;

        if (firstBooksCountRef.current === undefined) {
          firstBooksCountRef.current = -1;
          notifyFirstSnapshot("books", -1);
        }

        if (booksReceived && authorsReceived) {
          setLoading(false);
        }
      }
    );

    // ==========================================================
    // PUBLIC AUTHORS
    // ==========================================================

    const authorsQuery = query(
      collection(
        db,
        `users/${FIXED_USER_ID}/authors`
      )
    );

    authorsUnsubscribeRef.current = onSnapshot(
      authorsQuery,
      (snapshot) => {
        const authorsData = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));

        authorsReceived = true;

        console.log(
          `📖 LIVE: ${authorsData.length} authors from Firestore`
        );

        // Merge Firestore data with static data
        const mergedAuthors = [...authorsData];

        for (const initialAuthor of initialAuthors) {
          if (
            !authorsData.find(
              (a) =>
                String(a.id) ===
                String(initialAuthor.id)
            )
          ) {
            mergedAuthors.push(initialAuthor);
          }
        }

        setAuthors(mergedAuthors);
        setAuthorsLoading(false);

        if (booksReceived && authorsReceived) {
          setLoading(false);
        }
      },
      (error) => {
        console.error(
          "❌ Authors listener error:",
          error
        );

        setAuthors(initialAuthors);
        setAuthorsLoading(false);

        authorsReceived = true;

        if (booksReceived && authorsReceived) {
          setLoading(false);
        }
      }
    );

    // ==========================================================
    // PUBLIC LEADS
    // ==========================================================

    const leadsQuery = query(
      collection(
        db,
        `users/${FIXED_USER_ID}/leads`
      )
    );

    leadsUnsubscribeRef.current = onSnapshot(
      leadsQuery,
      (snapshot) => {
        const leadsData =
          snapshot.docs.map((d) => ({
            id: d.id,
            ...d.data(),
          }));

        console.log(
          `📝 LIVE: ${leadsData.length} leads from Firestore`
        );

        // Sort latest first
        const sortedLeads = leadsData.sort(
          (a, b) => {
            const da = a.createdAt?.toDate
              ? a.createdAt.toDate()
              : new Date(a.createdAt || 0);

            const dbDate = b.createdAt?.toDate
              ? b.createdAt.toDate()
              : new Date(b.createdAt || 0);

            return dbDate - da;
          }
        );

        setLeads(sortedLeads);
      },
      (error) => {
        console.error(
          "❌ Leads listener error:",
          error
        );
      }
    );

    // ==========================================================
    // PUBLIC LEADS FALLBACK
    // ==========================================================

    const publicLeadsQuery = query(
      collection(db, "leads")
    );

    publicLeadsUnsubscribeRef.current =
      onSnapshot(
        publicLeadsQuery,
        (snapshot) => {
          const publicLeadsData =
            snapshot.docs.map((d) => ({
              id: d.id,
              ...d.data(),
            }));

          setLeads((existingLeads) => {
            const byId = new Map();

            [
              ...existingLeads,
              ...publicLeadsData,
            ].forEach((lead) => {
              byId.set(lead.id, lead);
            });

            return Array.from(
              byId.values()
            ).sort((a, b) => {
              const da = a.createdAt?.toDate
                ? a.createdAt.toDate()
                : new Date(a.createdAt || 0);

              const dbDate = b.createdAt?.toDate
                ? b.createdAt.toDate()
                : new Date(b.createdAt || 0);

              return dbDate - da;
            });
          });
        },
        (error) => {
          console.error(
            "Public leads listener error:",
            error
          );
        }
      );

    // ==========================================================
    // SAFETY TIMEOUT
    // ==========================================================

    const timeout = setTimeout(() => {
      if (!booksReceived || !authorsReceived) {
        console.warn(
          "⏰ Firestore timeout — using static data"
        );

        setLoading(false);
        // authorsLoading is intentionally NOT flipped here:
        // author detail pages keep their truthful loading
        // state until the authors listener answers or errors.
      }
    }, 5000);

    // ==========================================================
    // CLEANUP
    // ==========================================================

    return () => {
      clearTimeout(timeout);

      if (booksUnsubscribeRef.current) {
        booksUnsubscribeRef.current();
      }

      if (authorsUnsubscribeRef.current) {
        authorsUnsubscribeRef.current();
      }

      if (leadsUnsubscribeRef.current) {
        leadsUnsubscribeRef.current();
      }

      if (publicLeadsUnsubscribeRef.current) {
        publicLeadsUnsubscribeRef.current();
      }
    };
  }, []);

  // ============================================================
  // 3. PUBLIC BLOGS
  // ============================================================

  useEffect(() => {
    const q = blogListQuery();

    blogsUnsubscribeRef.current = onSnapshot(
      q,
      (snapshot) => {
        const blogData = snapshot.docs.map((d) =>
          normalizeBlog(d)
        );

        if (firstBlogsCountRef.current === undefined) {
          firstBlogsCountRef.current = snapshot.docs.length;
          notifyFirstSnapshot("blogs", snapshot.docs.length);
        }

        console.log(
          `📄 LIVE: ${blogData.length} blogs from Firestore`
        );

        setBlogs(blogData);
        setBlogsLoading(false);
      },
      (error) => {
        console.error(
          "❌ Blogs listener error:",
          error
        );

        setBlogs([]);
        setBlogsLoading(false);
      }
    );

    return () => {
      if (blogsUnsubscribeRef.current) {
        blogsUnsubscribeRef.current();
      }
    };
  }, []);

  // ============================================================
  // 4. LEGACY HERO SELECTION (MIGRATION SOURCE ONLY)
  // ============================================================

  // The old Manage Hero document is still read publicly so existing
  // selections can be shown until an admin migration writes them onto the
  // book documents. This is not a second selection system: once any book has
  // showInHomepageHero, the resolver ignores these IDs entirely.
  useEffect(() => {
    legacyHeroUnsubscribeRef.current = onSnapshot(
      legacyHeroDocRef(),
      (snapshot) => {
        setLegacyHeroBookIds(
          snapshot.exists()
            ? getLegacyHeroBookIds(snapshot)
            : []
        );

        setLegacyHeroError(null);
        setLegacyHeroLoading(false);
      },
      (error) => {
        console.error(
          "❌ Legacy hero listener error:",
          error
        );

        setLegacyHeroBookIds([]);
        setLegacyHeroError(error);
        setLegacyHeroLoading(false);
      }
    );

    return () => {
      if (legacyHeroUnsubscribeRef.current) {
        legacyHeroUnsubscribeRef.current();
      }
    };
  }, []);

  // ============================================================
  // 4D. GENRE CONFIGURATION
  // ============================================================

  useEffect(() => {
    genresUnsubscribeRef.current = onSnapshot(
      genresDocRef(),
      (snapshot) => {
        if (snapshot.exists()) {
          setGenreConfig(
            normalizeGenresSnapshot(snapshot)
          );
          setGenresDocExists(true);
        } else {
          setGenreConfig([]);
          setGenresDocExists(false);
        }

        setGenresError(null);
        setGenresLoading(false);
      },
      (error) => {
        console.error(
          "❌ Genres listener error:",
          error
        );

        // Fall back to genres derived from the loaded books. Reads and
        // writes should both be available for admins, but this keeps the
        // homepage usable if the config cannot be reached.
        setGenreConfig([]);
        setGenresDocExists(false);
        setGenresError(error);
        setGenresLoading(false);
      }
    );

    return () => {
      if (genresUnsubscribeRef.current) {
        genresUnsubscribeRef.current();
      }
    };
  }, []);

  const genres = useMemo(() => {
    if (genresDocExists) return genreConfig;

    return deriveGenresFromBooks(books);
  }, [genresDocExists, genreConfig, books]);

  const activeGenres = useMemo(
    () => getActiveGenres(genres),
    [genres]
  );

  // The homepage hero reads the same live books array the Admin forms write.
  // Explicit showInHomepageHero fields win; legacy IDs are used only until
  // those fields have been migrated. An empty selection stays empty.
  const featuredHeroBooks = useMemo(
    () =>
      resolveHomepageHeroBooks(
        books,
        legacyHeroBookIds
      ),
    [books, legacyHeroBookIds]
  );

  const featuredHeroBooksLoading =
    loading || legacyHeroLoading;

  const featuredHeroBooksError =
    booksListenerError || legacyHeroError;

  // ============================================================
  // 5. PUBLIC TRUSTED AUTHORS
  // ============================================================

  useEffect(() => {
    console.log(
      "📸 Starting Trusted Authors listener..."
    );

    const trustedAuthorsRef =
      collection(
        db,
        `users/${FIXED_USER_ID}/trustedAuthorPosts`
      );

    trustedAuthorsUnsubscribeRef.current =
      onSnapshot(
        trustedAuthorsRef,
        (snapshot) => {
          const posts = snapshot.docs
            .map((d) => ({
              id: d.id,
              ...d.data(),
            }))
            // Only active posts appear on Home
            .filter(
              (post) =>
                post.isActive !== false
            )
            // Oldest uploaded first
            .sort((a, b) => {
              const dateA =
                a.createdAt?.toDate
                  ? a.createdAt.toDate()
                  : new Date(
                      a.createdAt || 0
                    );

              const dateB =
                b.createdAt?.toDate
                  ? b.createdAt.toDate()
                  : new Date(
                      b.createdAt || 0
                    );

              return dateA - dateB;
            });

          console.log(
            `📸 LIVE: ${posts.length} trusted author posts from Firestore`
          );

          setTrustedAuthorPosts(posts);
        },
        (error) => {
          console.error(
            "❌ Trusted authors listener error:",
            error
          );

          setTrustedAuthorPosts([]);
        }
      );

    return () => {
      if (
        trustedAuthorsUnsubscribeRef.current
      ) {
        trustedAuthorsUnsubscribeRef.current();

        trustedAuthorsUnsubscribeRef.current =
          null;
      }
    };
  }, []);

  // ============================================================
  // 5b. PUBLIC AUTHOR TESTIMONIALS
  // ============================================================

  useEffect(() => {
    console.log(
      "💬 Starting Author Testimonials listener..."
    );

    const testimonialsRef = collection(
      db,
      `users/${FIXED_USER_ID}/testimonials`
    );

    testimonialsUnsubscribeRef.current =
      onSnapshot(
        testimonialsRef,
        (snapshot) => {
          if (
            firstTestimonialsCountRef.current === undefined
          ) {
            firstTestimonialsCountRef.current =
              snapshot.docs.length;
            notifyFirstSnapshot(
              "testimonials",
              snapshot.docs.length
            );
          }

          const items = snapshot.docs
            .map((d) => ({
              id: d.id,
              ...d.data(),
            }))
            // Display order configured in the Admin Panel
            .sort((a, b) => {
              const orderA = Number(a.order);
              const orderB = Number(b.order);

              const safeA = Number.isFinite(
                orderA
              )
                ? orderA
                : 999;

              const safeB = Number.isFinite(
                orderB
              )
                ? orderB
                : 999;

              if (safeA !== safeB) {
                return safeA - safeB;
              }

              return String(
                a.name || ""
              ).localeCompare(
                String(b.name || "")
              );
            });

          console.log(
            `💬 LIVE: ${items.length} testimonials from Firestore`
          );

          setTestimonials(items);
        },
        (error) => {
          console.error(
            "❌ Testimonials listener error:",
            error
          );

          // Keep whatever is already shown
          // (static seed) instead of blanking
          // the public section.
        }
      );

    return () => {
      if (
        testimonialsUnsubscribeRef.current
      ) {
        testimonialsUnsubscribeRef.current();

        testimonialsUnsubscribeRef.current =
          null;
      }
    };
  }, []);

  // ============================================================
  // 6. SEED DATA ONCE
  // ============================================================

  useEffect(() => {
    if (
      currentUser?.uid &&
      !hasSeededRef.current
    ) {
      const checkAndSeed = async () => {
        try {
          const firstCount = await waitForFirstSnapshot(
            "books",
            () => firstBooksCountRef
          );

          if (
            firstCount === undefined ||
            firstCount !== 0 ||
            hasSeededRef.current
          ) {
            return;
          }

          hasSeededRef.current = true;

          console.log(
            "🌱 Seeding initial data to Firestore..."
          );

          // ------------------------------------------------
          // Seed books
          // ------------------------------------------------

          for (
            const book of initialBooks
          ) {
            const bookData = {
              ...book,
            };

            if (
              typeof bookData.cover !==
                "string" ||
              !bookData.cover.startsWith(
                "http"
              )
            ) {
              delete bookData.cover;
            }

            await setDoc(
              doc(
                db,
                `users/${FIXED_USER_ID}/books`,
                book.id
              ),
              {
                ...bookData,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
              {
                merge: true,
              }
            );
          }

          // ------------------------------------------------
          // Seed authors
          // ------------------------------------------------

          for (
            const author of initialAuthors
          ) {
            const authorData = {
              ...author,
            };

            if (
              typeof authorData.photo !==
                "string" ||
              !authorData.photo.startsWith(
                "http"
              )
            ) {
              delete authorData.photo;
            }

            await setDoc(
              doc(
                db,
                `users/${FIXED_USER_ID}/authors`,
                author.id
              ),
              {
                ...authorData,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
              {
                merge: true,
              }
            );
          }

          console.log(
            "✅ Initial data seeded to Firestore"
          );
        } catch (error) {
          console.error(
            "❌ Seed error:",
            error
          );
        }
      };

      checkAndSeed();
    }
  }, [currentUser]);

  // ============================================================
  // 7. SEED BLOGS ONCE
  // ============================================================

  useEffect(() => {
    if (
      currentUser?.uid &&
      !hasSeededBlogsRef.current
    ) {
      const checkAndSeedBlogs = async () => {
        try {
          const firstCount = await waitForFirstSnapshot(
            "blogs",
            () => firstBlogsCountRef
          );

          if (
            firstCount === undefined ||
            firstCount > 0 ||
            hasSeededBlogsRef.current
          ) {
            return;
          }

          hasSeededBlogsRef.current =
            true;

          console.log(
            "🌱 Seeding blogs to Firestore..."
          );

          const seeds =
            buildSeedBlogs();

          for (
            const seed of seeds
          ) {
            await setDoc(
              blogDocRef(seed.id),
              seed,
              {
                merge: true,
              }
            );
          }

          console.log(
            `✅ ${seeds.length} blogs seeded to Firestore`
          );
        } catch (error) {
          console.error(
            "❌ Blogs seed error:",
            error
          );
        }
      };

      checkAndSeedBlogs();
    }
  }, [currentUser]);

  // ============================================================
  // 7b. SEED TESTIMONIALS ONCE
  // ============================================================

  useEffect(() => {
    if (
      currentUser?.uid &&
      !hasSeededTestimonialsRef.current
    ) {
      hasSeededTestimonialsRef.current = true;

      const checkAndSeedTestimonials =
        async () => {
          try {
            const markerRef = doc(
              db,
              `users/${FIXED_USER_ID}/settings`,
              "testimonialsSeeded"
            );

            // Persistent marker: once seeding has
            // happened, never reseed — otherwise
            // deleting every testimonial in the
            // Admin Panel would resurrect them.
            const marker =
              await getDoc(markerRef);

            if (marker.exists()) {
              return;
            }

            const firstCount =
              await waitForFirstSnapshot(
                "testimonials",
                () => firstTestimonialsCountRef
              );

            if (
              firstCount === undefined
            ) {
              return;
            }

            if (firstCount > 0) {
              // Collection already has content
              // (seeded earlier or created by
              // hand) — just mark it done.
              await setDoc(
                markerRef,
                { seeded: true },
                { merge: true }
              ).catch(() => {});

              return;
            }

            console.log(
              "🌱 Seeding testimonials to Firestore..."
            );

            for (const testimonial of seedTestimonials) {
              const { id, ...data } =
                testimonial;

              await setDoc(
                doc(
                  db,
                  `users/${FIXED_USER_ID}/testimonials`,
                  id
                ),
                {
                  ...data,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                },
                { merge: true }
              );
            }

            await setDoc(
              markerRef,
              { seeded: true },
              { merge: true }
            ).catch(() => {});

            console.log(
              `✅ ${seedTestimonials.length} testimonials seeded to Firestore`
            );
          } catch (error) {
            console.error(
              "❌ Testimonials seed error:",
              error
            );
          }
        };

      checkAndSeedTestimonials();
    }
  }, [currentUser]);

  // ============================================================
  // 8. BOOK CRUD
  // ============================================================

  const addBook = useCallback(
    async (book) => {
      try {
        const docRef = await addDoc(
          collection(
            db,
            `users/${FIXED_USER_ID}/books`
          ),
          {
            ...book,
            createdAt: new Date(),
            updatedAt: new Date(),
          }
        );

        console.log(
          "✅ NEW BOOK ADDED:",
          docRef.id
        );

        return docRef.id;
      } catch (error) {
        console.error(
          "❌ Add book failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  const updateBook = useCallback(
    async (id, updatedBook) => {
      try {
        await updateDoc(
          doc(
            db,
            `users/${FIXED_USER_ID}/books`,
            id
          ),
          {
            ...updatedBook,
            updatedAt: new Date(),
          }
        );

        console.log("✅ Book updated");
      } catch (error) {
        console.error(
          "❌ Update failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  // Migrate the old four-slot hero selection onto the selected book
  // documents the first time an authenticated admin opens the app. The legacy
  // document is left intact; these are field additions only, never new book
  // records. Public visitors keep seeing the legacy selection via the fallback
  // until this write succeeds.
  useEffect(() => {
    if (heroMigrationStartedRef.current) return;
    if (!currentUser) return;
    if (loading || legacyHeroLoading) return;
    if (!Array.isArray(legacyHeroBookIds) || legacyHeroBookIds.length === 0) return;
    if (!Array.isArray(books) || books.length === 0) return;
    if (hasHeroSelectionFields(books)) return;

    heroMigrationStartedRef.current = true;

    const booksById = new Map(
      books
        .filter((book) => book && book.id !== undefined && book.id !== null)
        .map((book) => [String(book.id), book])
    );

    const writes = legacyHeroBookIds
      .map((legacyId, index) => {
        const book = booksById.get(String(legacyId));

        if (!book) return null;

        return updateBook(book.id, {
          showInHomepageHero: true,
          heroDisplayOrder: index + 1,
        });
      })
      .filter(Boolean);

    if (writes.length === 0) {
      console.warn(
        "⚠️ Legacy hero selection had no matching book documents; nothing migrated."
      );
      return;
    }

    Promise.allSettled(writes).then((results) => {
      const failures = results.filter(
        (result) => result.status === "rejected"
      );

      if (failures.length > 0) {
        console.error(
          `❌ Hero migration failed for ${failures.length} of ${writes.length} books.`,
          failures.map((failure) => failure.reason)
        );
      } else {
        console.log(
          `✅ Migrated ${writes.length} legacy hero selection(s) onto book documents.`
        );
      }
    });
  }, [
    currentUser,
    loading,
    legacyHeroLoading,
    legacyHeroBookIds,
    books,
    updateBook,
  ]);

  const deleteBook = useCallback(
    async (id) => {
      try {
        await deleteDoc(
          doc(
            db,
            `users/${FIXED_USER_ID}/books`,
            id
          )
        );

        console.log("✅ Book deleted");
      } catch (error) {
        console.error(
          "❌ Delete failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  // ============================================================
  // 9. AUTHOR CRUD
  // ============================================================

  const addAuthor = useCallback(
    async (author) => {
      try {
        const docRef = await addDoc(
          collection(
            db,
            `users/${FIXED_USER_ID}/authors`
          ),
          {
            ...author,
            createdAt: new Date(),
            updatedAt: new Date(),
          }
        );

        console.log(
          "✅ NEW AUTHOR ADDED:",
          docRef.id
        );

        return docRef.id;
      } catch (error) {
        console.error(
          "❌ Add author failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  const updateAuthor = useCallback(
    async (id, updatedAuthor) => {
      try {
        await updateDoc(
          doc(
            db,
            `users/${FIXED_USER_ID}/authors`,
            id
          ),
          {
            ...updatedAuthor,
            updatedAt: new Date(),
          }
        );

        console.log("✅ Author updated");
      } catch (error) {
        console.error(
          "❌ Update failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  // The retired "Authors Hero Images" manager saved portraits in a separate
  // hero/authorsHero document. Copy each saved portrait onto the matching
  // author document as showInAuthorsHero: true the first time an authenticated
  // admin opens the app, then remove the obsolete document so an author that
  // is later unchecked is never silently re-enabled.
  useEffect(() => {
    if (authorsHeroMigrationStartedRef.current) return;
    if (!currentUser) return;
    if (!auth.currentUser || auth.currentUser.isAnonymous) return;
    if (authorsLoading) return;
    if (!Array.isArray(authors) || authors.length === 0) return;
    if (authors.some((author) => author?.showInAuthorsHero === true)) return;

    authorsHeroMigrationStartedRef.current = true;

    const migrate = async () => {
      try {
        const snapshot = await getDoc(legacyAuthorsHeroDocRef());
        const legacyImages = getLegacyAuthorsHeroImages(snapshot);

        if (legacyImages.length === 0) return;

        const authorsById = new Map(
          authors
            .filter((author) => author && author.id != null)
            .map((author) => [String(author.id), author])
        );

        const targets = new Map();
        let unmatched = 0;

        legacyImages.forEach((image) => {
          // Uploaded/remote URLs match the author's own photo so custom
          // portraits migrate too.
          let author = authors.find(
            (candidate) =>
              candidate?.photo === image || candidate?.image === image
          );

          // The bundled seed portraits map 1:1 onto the static author list:
          // /seed-blog/author1.png → first seeded author, etc.
          if (!author) {
            const match = /^\/seed-blog\/author(\d+)\.png$/i.exec(image);
            const seedAuthor = match
              ? initialAuthors[Number(match[1]) - 1]
              : null;

            author = seedAuthor
              ? authorsById.get(String(seedAuthor.id))
              : null;
          }

          if (author) targets.set(String(author.id), author);
          else unmatched += 1;
        });

        if (targets.size === 0) {
          console.warn(
            "⚠️ Legacy authors hero selection had no matching author documents; nothing migrated.",
            legacyImages
          );
          return;
        }

        const results = await Promise.allSettled(
          Array.from(targets.values()).map((author) =>
            updateAuthor(author.id, {
              showInAuthorsHero: true,
            })
          )
        );

        const failures = results.filter(
          (result) => result.status === "rejected"
        );

        if (failures.length > 0) {
          console.error(
            `❌ Authors hero migration failed for ${failures.length} of ${results.length} authors.`,
            failures.map((failure) => failure.reason)
          );
          return;
        }

        console.log(
          `✅ Migrated ${targets.size} authors hero portrait(s) onto author documents.`
        );

        if (unmatched > 0) {
          console.warn(
            `⚠️ ${unmatched} legacy authors hero portrait(s) had no matching author and were left in the legacy document.`
          );
          return;
        }

        await deleteDoc(legacyAuthorsHeroDocRef());

        console.log(
          "🧹 Removed the retired authors hero document after migration."
        );
      } catch (error) {
        console.error(
          "❌ Authors hero migration failed:",
          error
        );
      }
    };

    migrate();
  }, [currentUser, authorsLoading, authors, updateAuthor]);

  const deleteAuthor = useCallback(
    async (id) => {
      try {
        await deleteDoc(
          doc(
            db,
            `users/${FIXED_USER_ID}/authors`,
            id
          )
        );

        console.log("✅ Author deleted");
      } catch (error) {
        console.error(
          "❌ Delete failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  // ============================================================
  // 10. LEADS CRUD
  // ============================================================

  const addLead = useCallback(
    async (leadData) => {
      try {
        if (!auth.currentUser) {
          await signInAnonymously(
            auth
          ).catch((authError) => {
            console.warn(
              "Anonymous auth failed, trying public Firestore write:",
              authError.message
            );
          });
        }

        const cleanLead = {
          ...leadData,

          name:
            leadData.name?.trim() || "",

          email:
            leadData.email?.trim() || "",

          phone:
            leadData.phone?.trim() || "",

          message:
            leadData.message?.trim() || "",

          type:
            leadData.type || "contact",

          status:
            leadData.status || "new",

          createdAt:
            serverTimestamp(),

          authUid:
            auth.currentUser?.uid || null,
        };

        let docRef;

        try {
          docRef = await addDoc(
            collection(
              db,
              SHARED_LEADS_PATH
            ),
            cleanLead
          );
        } catch (
          sharedPathError
        ) {
          console.warn(
            "Shared leads path failed, trying public leads collection:",
            sharedPathError.message
          );

          docRef = await addDoc(
            collection(db, "leads"),
            cleanLead
          );
        }

        console.log(
          "✅ NEW LEAD ADDED:",
          docRef.id
        );

        return docRef.id;
      } catch (error) {
        console.error(
          "❌ Add lead failed:",
          error.message
        );

        throw error;
      }
    },
    []
  );

  const deleteLead = useCallback(
    async (id) => {
      try {
        await deleteDoc(
          doc(
            db,
            `users/${FIXED_USER_ID}/leads`,
            id
          )
        );

        await deleteDoc(
          doc(db, "leads", id)
        );

        console.log("✅ Lead deleted");
      } catch (error) {
        console.error(
          "❌ Delete lead failed (admin only):",
          error.message
        );

        throw error;
      }
    },
    []
  );

  // ============================================================
  // 11. BLOG CRUD
  // ============================================================

  const createBlogDoc = useCallback(
    async (data) => {
      try {
        const docRef =
          await createBlog(data);

        console.log(
          "✅ NEW BLOG CREATED:",
          docRef.id
        );

        return {
          id: docRef.id,
          error: null,
        };
      } catch (error) {
        console.error(
          "❌ Create blog failed (admin only):",
          error.message
        );

        return {
          id: null,
          error,
        };
      }
    },
    []
  );

  const updateBlogDoc = useCallback(
    async (id, data) => {
      try {
        await updateBlog(
          id,
          data
        );

        console.log(
          "✅ Blog updated:",
          id
        );

        return {
          error: null,
        };
      } catch (error) {
        console.error(
          "❌ Update blog failed (admin only):",
          error.message
        );

        return {
          error,
        };
      }
    },
    []
  );

  const deleteBlogDoc = useCallback(
    async (id) => {
      try {
        await deleteBlog(id);

        console.log(
          "✅ Blog deleted:",
          id
        );

        return {
          error: null,
        };
      } catch (error) {
        console.error(
          "❌ Delete blog failed (admin only):",
          error.message
        );

        return {
          error,
        };
      }
    },
    []
  );

  // ============================================================
  // 12B. GENRES
  // ============================================================

  const updateGenres = useCallback(async (items) => {
    try {
      await saveGenresConfig(items);

      console.log("✅ Genres updated");

      return {
        error: null,
      };
    } catch (error) {
      console.error(
        "❌ Update genres failed (admin only):",
        error.message
      );

      return {
        error,
      };
    }
  }, []);

  // ============================================================
  // 13. TRUSTED AUTHORS CRUD
  // FIRESTORE ONLY
  // PUBLIC IMAGE URL APPROACH
  // ============================================================

  // ------------------------------------------------------------
  // ADD TRUSTED AUTHOR
  // ------------------------------------------------------------

  const addTrustedAuthorPost =
    useCallback(
      async ({
        imageUrl,
        imageUrl2,
        username,
        likes,
        caption,
        instagramUrl,
        isActive = true,
      }) => {
        try {
          // ====================================================
          // VALIDATION
          // ====================================================

          const cleanImageUrl =
            typeof imageUrl === "string"
              ? imageUrl.trim()
              : "";

          const cleanImageUrl2 =
            typeof imageUrl2 === "string"
              ? imageUrl2.trim()
              : "";

          const cleanUsername =
            typeof username === "string"
              ? username.trim()
              : "";

          if (!cleanImageUrl) {
            throw new Error(
              "Please upload an image or paste an image URL."
            );
          }

          if (!cleanUsername) {
            throw new Error(
              "Please enter the username."
            );
          }

          // ====================================================
          // IMAGE VALIDATION (public URL or uploaded data URL)
          // ====================================================

          if (!cleanImageUrl.startsWith("data:image/")) {
            try {
              const parsedUrl =
                new URL(cleanImageUrl);

              if (
                parsedUrl.protocol !==
                  "http:" &&
                parsedUrl.protocol !==
                  "https:"
              ) {
                throw new Error();
              }
            } catch {
              throw new Error(
                "Please enter a valid image URL."
              );
            }
          }

          // ====================================================
          // IMAGE 2 VALIDATION (optional second image)
          // ====================================================

          if (cleanImageUrl2) {
            if (!cleanImageUrl2.startsWith("data:image/")) {
              try {
                const parsedUrl =
                  new URL(cleanImageUrl2);

                if (
                  parsedUrl.protocol !==
                    "http:" &&
                  parsedUrl.protocol !==
                    "https:"
                ) {
                  throw new Error();
                }
              } catch {
                throw new Error(
                  "Please enter a valid image URL for Image 2."
                );
              }
            }
          }

          // ====================================================
          // FIRESTORE REFERENCE
          // ====================================================

          const trustedAuthorsRef =
            collection(
              db,
              `users/${FIXED_USER_ID}/trustedAuthorPosts`
            );

          // ====================================================
          // CREATE FIRESTORE DOCUMENT
          // ====================================================

          const postData = {
            imageUrl:
              cleanImageUrl,

            imageUrl2:
              cleanImageUrl2,

            username:
              cleanUsername,

            likes:
              typeof likes === "string"
                ? likes.trim()
                : "",

            caption:
              typeof caption === "string"
                ? caption.trim()
                : "",

            instagramUrl:
              typeof instagramUrl ===
              "string"
                ? instagramUrl.trim()
                : "",

            isActive:
              isActive !== false,

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp(),
          };

          const docRef =
            await addDoc(
              trustedAuthorsRef,
              postData
            );

          console.log(
            "✅ TRUSTED AUTHOR ADDED:",
            docRef.id
          );

          return {
            id: docRef.id,
            imageUrl:
              cleanImageUrl,
          };
        } catch (error) {
          console.error(
            "❌ Add trusted author failed:",
            error
          );

          throw error;
        }
      },
      []
    );

  // ------------------------------------------------------------
  // UPDATE TRUSTED AUTHOR
  // ------------------------------------------------------------

  const updateTrustedAuthorPost =
    useCallback(
      async (id, data) => {
        try {
          if (!id) {
            throw new Error(
              "Trusted author ID is required."
            );
          }

          // ====================================================
          // FIRESTORE DOCUMENT
          // ====================================================

          const postRef =
            doc(
              db,
              `users/${FIXED_USER_ID}/trustedAuthorPosts`,
              id
            );

          const existingSnapshot =
            await getDoc(postRef);

          if (
            !existingSnapshot.exists()
          ) {
            throw new Error(
              "Trusted author post not found."
            );
          }

          // ====================================================
          // PREPARE UPDATE DATA
          // ====================================================

          const updateData = {
            updatedAt:
              serverTimestamp(),
          };

          // ====================================================
          // IMAGE URL
          // ====================================================

          if (
            data.imageUrl !== undefined
          ) {
            const cleanImageUrl =
              typeof data.imageUrl ===
              "string"
                ? data.imageUrl.trim()
                : "";

            if (!cleanImageUrl) {
              throw new Error(
                "Please upload an image or paste an image URL."
              );
            }

            if (!cleanImageUrl.startsWith("data:image/")) {
              try {
                const parsedUrl =
                  new URL(cleanImageUrl);

                if (
                  parsedUrl.protocol !==
                    "http:" &&
                  parsedUrl.protocol !==
                    "https:"
                ) {
                  throw new Error();
                }
              } catch {
                throw new Error(
                  "Please enter a valid image URL."
                );
              }
            }

            updateData.imageUrl =
              cleanImageUrl;
          }

          // ====================================================
          // IMAGE URL 2 (optional second image)
          // ====================================================

          if (
            data.imageUrl2 !== undefined
          ) {
            const cleanImageUrl2 =
              typeof data.imageUrl2 ===
              "string"
                ? data.imageUrl2.trim()
                : "";

            if (cleanImageUrl2) {
              if (!cleanImageUrl2.startsWith("data:image/")) {
                try {
                  const parsedUrl =
                    new URL(cleanImageUrl2);

                  if (
                    parsedUrl.protocol !==
                      "http:" &&
                    parsedUrl.protocol !==
                      "https:"
                  ) {
                    throw new Error();
                  }
                } catch {
                  throw new Error(
                    "Please enter a valid image URL for Image 2."
                  );
                }
              }
            }

            updateData.imageUrl2 =
              cleanImageUrl2;
          }

          // ====================================================
          // USERNAME
          // ====================================================

          if (
            data.username !== undefined
          ) {
            const cleanUsername =
              typeof data.username ===
              "string"
                ? data.username.trim()
                : "";

            if (!cleanUsername) {
              throw new Error(
                "Please enter the username."
              );
            }

            updateData.username =
              cleanUsername;
          }

          // ====================================================
          // LIKES
          // ====================================================

          if (
            data.likes !== undefined
          ) {
            updateData.likes =
              typeof data.likes ===
              "string"
                ? data.likes.trim()
                : "";
          }

          // ====================================================
          // CAPTION
          // ====================================================

          if (
            data.caption !== undefined
          ) {
            updateData.caption =
              typeof data.caption ===
              "string"
                ? data.caption.trim()
                : "";
          }

          // ====================================================
          // INSTAGRAM URL
          // ====================================================

          if (
            data.instagramUrl !==
            undefined
          ) {
            updateData.instagramUrl =
              typeof data.instagramUrl ===
              "string"
                ? data.instagramUrl.trim()
                : "";
          }

          // ====================================================
          // ACTIVE STATUS
          // ====================================================

          if (
            data.isActive !== undefined
          ) {
            updateData.isActive =
              data.isActive !== false;
          }

          // ====================================================
          // REMOVE UNDEFINED VALUES
          // ====================================================

          Object.keys(
            updateData
          ).forEach((key) => {
            if (
              updateData[key] ===
              undefined
            ) {
              delete updateData[key];
            }
          });

          // ====================================================
          // UPDATE FIRESTORE
          // ====================================================

          await updateDoc(
            postRef,
            updateData
          );

          console.log(
            "✅ Trusted author updated:",
            id
          );

          return {
            success: true,
            id,
          };
        } catch (error) {
          console.error(
            "❌ Update trusted author failed:",
            error
          );

          throw error;
        }
      },
      []
    );

  // ------------------------------------------------------------
  // DELETE TRUSTED AUTHOR
  // ------------------------------------------------------------

  const deleteTrustedAuthorPost =
    useCallback(
      async (post) => {
        try {
          if (!post?.id) {
            throw new Error(
              "Trusted author ID is required."
            );
          }

          // ====================================================
          // DELETE FIRESTORE DOCUMENT ONLY
          // ====================================================

          await deleteDoc(
            doc(
              db,
              `users/${FIXED_USER_ID}/trustedAuthorPosts`,
              post.id
            )
          );

          console.log(
            "✅ Trusted author deleted:",
            post.id
          );

          return {
            success: true,
            id: post.id,
          };
        } catch (error) {
          console.error(
            "❌ Delete trusted author failed:",
            error
          );

          throw error;
        }
      },
      []
    );

  // ============================================================
  // AUTHOR TESTIMONIAL CRUD
  // ============================================================

  const TESTIMONIALS_PATH = `users/${FIXED_USER_ID}/testimonials`;

  const cleanTestimonial = (data) => {
    const cleanName =
      typeof data?.name === "string"
        ? data.name.trim()
        : "";

    const cleanDesignation =
      typeof data?.designation === "string"
        ? data.designation.trim()
        : "";

    const cleanMessage =
      typeof data?.message === "string"
        ? data.message.trim()
        : "";

    const cleanImage =
      typeof data?.image === "string"
        ? data.image.trim()
        : "";

    if (!cleanName) {
      throw new Error("Please enter the author name.");
    }

    if (!cleanDesignation) {
      throw new Error(
        "Please enter the author designation."
      );
    }

    if (!cleanMessage) {
      throw new Error(
        "Please enter the testimonial message."
      );
    }

    if (!cleanImage) {
      throw new Error(
        "Please upload an image or paste an image URL."
      );
    }

    // Image: uploaded data URL, public URL,
    // or a site-relative path like
    // /seed-testimonials/author5.png
    if (
      !cleanImage.startsWith("data:image/") &&
      !cleanImage.startsWith("/") &&
      !/^https?:\/\//i.test(cleanImage)
    ) {
      throw new Error(
        "Please enter a valid image URL."
      );
    }

    const parsedOrder = Number(data?.order);

    const cleanOrder = Number.isFinite(
      parsedOrder
    )
      ? Math.round(parsedOrder)
      : 999;

    return {
      name: cleanName,
      designation: cleanDesignation,
      message: cleanMessage,
      image: cleanImage,
      order: cleanOrder,
    };
  };

  const addTestimonial = useCallback(
    async (data) => {
      try {
        const testimonialData =
          cleanTestimonial(data);

        const docRef = await addDoc(
          collection(db, TESTIMONIALS_PATH),
          {
            ...testimonialData,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );

        console.log(
          "✅ TESTIMONIAL ADDED:",
          docRef.id
        );

        return docRef.id;
      } catch (error) {
        console.error(
          "❌ Add testimonial failed:",
          error
        );

        throw error;
      }
    },
    []
  );

  const updateTestimonial = useCallback(
    async (id, data) => {
      try {
        if (!id) {
          throw new Error(
            "Testimonial ID is required."
          );
        }

        const testimonialData =
          cleanTestimonial(data);

        await updateDoc(
          doc(db, TESTIMONIALS_PATH, id),
          {
            ...testimonialData,
            updatedAt: serverTimestamp(),
          }
        );

        console.log(
          "✅ TESTIMONIAL UPDATED:",
          id
        );
      } catch (error) {
        console.error(
          "❌ Update testimonial failed:",
          error
        );

        throw error;
      }
    },
    []
  );

  const deleteTestimonial = useCallback(
    async (id) => {
      try {
        if (!id) {
          throw new Error(
            "Testimonial ID is required."
          );
        }

        await deleteDoc(
          doc(db, TESTIMONIALS_PATH, id)
        );

        console.log(
          "✅ TESTIMONIAL DELETED:",
          id
        );
      } catch (error) {
        console.error(
          "❌ Delete testimonial failed:",
          error
        );

        throw error;
      }
    },
    []
  );

  // ============================================================
  // CONTEXT VALUE
  // ============================================================

  const value = {
    // ----------------------------------------------------------
    // Data
    // ----------------------------------------------------------

    books,
    authors,
    leads,
    blogs,

    // Homepage hero books (selected on the book documents, in order)
    featuredHeroBooks,

    // Genre filters (admin managed)
    genres,
    activeGenres,

    // Trusted Authors
    trustedAuthorPosts,

    // Author Testimonials
    testimonials,

    // ----------------------------------------------------------
    // Loading
    // ----------------------------------------------------------

    featuredHeroBooksLoading,
    featuredHeroBooksError,
    genresLoading,
    genresError,
    loading,
    authorsLoading,
    blogsLoading,

    // ----------------------------------------------------------
    // Auth
    // ----------------------------------------------------------

    currentUser,

    // ----------------------------------------------------------
    // Books
    // ----------------------------------------------------------

    addBook,
    updateBook,
    deleteBook,

    // ----------------------------------------------------------
    // Authors
    // ----------------------------------------------------------

    addAuthor,
    updateAuthor,
    deleteAuthor,

    // ----------------------------------------------------------
    // Leads
    // ----------------------------------------------------------

    addLead,
    deleteLead,

    // ----------------------------------------------------------
    // Blogs
    // ----------------------------------------------------------

    createBlogDoc,
    updateBlogDoc,
    deleteBlogDoc,

    // ----------------------------------------------------------
    // Genre Filters
    // ----------------------------------------------------------

    updateGenres,

    // ----------------------------------------------------------
    // Trusted Authors
    // ----------------------------------------------------------

    addTrustedAuthorPost,
    updateTrustedAuthorPost,
    deleteTrustedAuthorPost,

    // ----------------------------------------------------------
    // Author Testimonials
    // ----------------------------------------------------------

    addTestimonial,
    updateTestimonial,
    deleteTestimonial,
  };

  // ============================================================
  // BOOK COVER HELPER
  // ============================================================

  const getBookCover = (book) => {
    let result;

    if (
      book.cover &&
      typeof book.cover === "string" &&
      book.cover.startsWith("http")
    ) {
      result = book.cover;
    } else if (
      book.cover &&
      typeof book.cover === "string" &&
      book.cover.startsWith("data:image/")
    ) {
      // Uploaded cover stored inline as a base64 data URL.
      result = book.cover;
    } else if (
      book.cover &&
      typeof book.cover === "string" &&
      book.cover.startsWith("/assets/")
    ) {
      result = book.cover;
    } else {
      const original =
        initialBooks.find(
          (b) =>
            String(b.id) ===
            String(book.id)
        );

      if (
        original &&
        original.cover
      ) {
        result = original.cover;
      } else {
        result = NO_COVER_PLACEHOLDER;
      }
    }

    return result;
  };

  // ============================================================
  // AUTHOR PHOTO HELPER
  // ============================================================

  const getAuthorPhoto = (author) => {
    let result;

    if (
      author.photo &&
      typeof author.photo === "string" &&
      author.photo.startsWith("http")
    ) {
      result = author.photo;
    } else if (
      author.photo &&
      typeof author.photo === "string" &&
      author.photo.startsWith("data:image/")
    ) {
      // Uploaded photo stored inline as a base64 data URL.
      result = author.photo;
    } else if (
      author.image &&
      typeof author.image === "string" &&
      author.image.startsWith("http")
    ) {
      result = author.image;
    } else {
      const original =
        initialAuthors.find(
          (a) =>
            String(a.id) ===
            String(author.id)
        );

      if (
        original &&
        original.photo
      ) {
        result = original.photo;
      } else {
        result = NO_PHOTO_PLACEHOLDER;
      }
    }

    return result;
  };

  // ============================================================
  // ADD HELPERS TO CONTEXT
  // ============================================================

  value.getBookCover =
    getBookCover;

  value.getAuthorPhoto =
    getAuthorPhoto;

  // ============================================================
  // PROVIDER
  // ============================================================

  return (
    <DataContext.Provider
      value={value}
    >
      {children}
    </DataContext.Provider>
  );
}