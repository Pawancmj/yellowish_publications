import { useMemo } from "react";
import {
  useParams,
  useNavigate,
  useLocation,
  Link,
} from "react-router-dom";
import { FaQuoteLeft } from "react-icons/fa";
import { useData } from "../../contexts/DataContext";
import AuthorSocialLinks from "../../components/AuthorSocialLinks/AuthorSocialLinks";
import { bookBelongsToAuthor } from "../../utils/authorBooks";
import { normalizeRichTextHtml } from "../../utils/sanitizeHtml";
import { NO_PHOTO_PLACEHOLDER } from "../../utils/coverPlaceholder";
import "./AuthorDetails.css";

export default function AuthorDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const {
    authors,
    authorsLoading,
    books,
    getAuthorPhoto,
  } = useData();

  const author = useMemo(
    () => authors.find((a) => String(a.id) === id),
    [authors, id]
  );

  // Filter the already-loaded live books array; no extra listeners or
  // per-author Firestore reads. Recomputes only when books/authors change.
  const authorBooks = useMemo(() => {
    if (!author) return [];

    return books.filter((book) =>
      bookBelongsToAuthor(book, author)
    );
  }, [books, author]);

  const bioHtml = useMemo(
    () => normalizeRichTextHtml(author?.bio || ""),
    [author?.bio]
  );

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBookNav = (e, path) => {
    // Preserve normal browser behaviour for new-tab / modified clicks.
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }

    e.preventDefault();

    if (location.pathname === path) {
      scrollToTop();
    } else {
      navigate(path);
      setTimeout(scrollToTop, 300);
    }
  };

  if (!author) {
    if (authorsLoading) {
      return (
        <div className="author-details">
          <div className="author-banner">
            <div style={{ textAlign: 'center', padding: '40px' }}>
              <h2>Loading author...</h2>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="author-details">
        <div className="author-banner">
          <div style={{ textAlign: 'center', padding: '40px' }}>
            <h2>Author not found or loading...</h2>
            <p>Total authors loaded: {authors.length}</p>
            <button 
              onClick={() => navigate("/authors")}
              style={{ 
                background: '#007bff', 
                color: 'white', 
                border: 'none', 
                padding: '10px 20px',
                borderRadius: '5px',
                cursor: 'pointer',
                marginTop: '10px'
              }}
            >
              ← Back to Authors
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleBack = () => {
    navigate("/authors");
    setTimeout(scrollToTop, 200);
  };

  return (
    <div className="author-details">
      {/* Banner */}
      <div className="author-banner">
        <div className="author-photo">
          <img 
            src={getAuthorPhoto(author)} 
            alt={author.name} 
            width={200}
            height={200}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              if (e.currentTarget.dataset.fallback) return;
              e.currentTarget.dataset.fallback = "1";
              e.currentTarget.src = NO_PHOTO_PLACEHOLDER;
            }}
          />
        </div>
        <div className="author-info">
          <h1>{author.name}</h1>
          <p className="genre">{author.genre || "Various Genres"}</p>
          <div className="author-bio rich-text-content">
            {bioHtml ? (
              <div dangerouslySetInnerHTML={{ __html: bioHtml }} />
            ) : (
              <p>No biography available.</p>
            )}
          </div>
          {author.updatedAt && (
            <p className="updated" style={{ fontSize: '14px', color: '#666' }}>
              Last Updated: {new Date(author.updatedAt.seconds * 1000).toLocaleDateString()}
            </p>
          )}
        </div>
      </div>

      {/* Books published by this author, resolved from the live book data */}
      <div className="author-books">
        <h2 className="author-books-title">Published Books</h2>

        {authorBooks.length > 0 ? (
          <ul className="author-books-list">
            {authorBooks.map((book, index) => {
              const title = book.title || "Untitled Book";
              const path =
                book?.id !== undefined && book?.id !== null && String(book.id).trim() !== ""
                  ? `/book/${book.id}`
                  : null;

              return (
                <li
                  key={book.id ?? `${author.id}-book-${index}`}
                  className="author-books-item"
                >
                  {path ? (
                    <Link
                      to={path}
                      className="author-book-link"
                      onClick={(e) => handleBookNav(e, path)}
                    >
                      {title}
                    </Link>
                  ) : (
                    <span className="author-book-title-plain">{title}</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="author-books-empty">
            No books published by this author yet.
          </p>
        )}
      </div>

      {/* Enabled social profiles only; renders nothing when unavailable. */}
      <AuthorSocialLinks author={author} />

      {/* Quote */}
      {author.quote && (
        <div className="author-quote">
          <FaQuoteLeft className="quote-icon" />
          <p>"{author.quote}"</p>
        </div>
      )}

      {/* ✅ ONLY BACK BUTTON - No Delete */}
      <div style={{ textAlign: 'center', margin: '30px 0' }}>
        <button 
          onClick={handleBack} 
          style={{ 
            background: '#6c757d', 
            color: 'white', 
            border: 'none', 
            padding: '12px 24px',
            borderRadius: '5px',
            cursor: 'pointer'
          }}
        >
          ← Back to Authors
        </button>
      </div>
    </div>
  );
}
