import { useMemo } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useData } from "../../contexts/DataContext";
import { FaWhatsapp } from "react-icons/fa";
import { resolveBookAuthors } from "../../utils/authorBooks";
import { normalizeRichTextHtml } from "../../utils/sanitizeHtml";
import {
  NO_COVER_PLACEHOLDER,
  NO_PHOTO_PLACEHOLDER,
} from "../../utils/coverPlaceholder";
import "./BookDetails.css";

// Same business WhatsApp number used in the Footer and Contact page
const WHATSAPP_NUMBER = "919871569192";

export default function BookDetails() {
  const { id } = useParams();
  const navigate = useNavigate();

  // ✅ USE LIVE FIRESTORE DATA (read-only for public)
  const { books, authors, getBookCover, getAuthorPhoto } = useData();

  // ✅ FIND BOOK FROM LIVE DATA
  const book = books.find((b) => b.id === id);

  // Resolve the book's author name(s) against the already-loaded authors.
  // Linked authors open /author/:id; missing records stay as plain text.
  const bookAuthors = useMemo(
    () => (book ? resolveBookAuthors(book, authors) : []),
    [book, authors]
  );

  const descriptionHtml = useMemo(
    () => normalizeRichTextHtml(book?.description || ""),
    [book?.description]
  );

  // Loading state while data loads
  if (!book) {
    return (
      <div className="book-details">
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <h2>Book not found or loading...</h2>
          <p>Total books loaded: {books.length}</p>
          <button
            onClick={() => navigate("/store")}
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
            ← Back to Store
          </button>
        </div>
      </div>
    );
  }

  // Smooth scroll to top
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBack = () => {
    navigate("/store");
    setTimeout(scrollToTop, 200);
  };

  const handleAuthorNav = (e, path) => {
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
    navigate(path);
    setTimeout(scrollToTop, 300);
  };

  const authorLabel =
    bookAuthors.length > 0
      ? bookAuthors.map((author) => author.name).join(", ")
      : book.author || book.authorsName || "Unknown";

  const whatsappMessage = [
    "Hello Yellowish Publication, I would like to buy this book:",
    "",
    `Book: ${book.title || "This book"}`,
    `Author: ${authorLabel}`,
    `Price: ₹${book.price || 0}`,
    `Book ID: ${book.id}`,
    "",
    "Please share the purchase details.",
  ].join("\n");

  const whatsappLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(whatsappMessage)}`;

  const customBadge =
    typeof book.customBadge === "string"
      ? book.customBadge.trim()
      : "";

  return (
    <div className="book-details">
      <div className="book-details-cover-wrap">
        <img
          src={getBookCover ? getBookCover(book) : (book.cover || book.image || NO_COVER_PLACEHOLDER)}
          width={600}
          height={900}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          onError={(e) => {
            if (e.currentTarget.dataset.fallback) return;
            e.currentTarget.dataset.fallback = "1";
            e.currentTarget.src = NO_COVER_PLACEHOLDER;
          }}
          alt={book.title}
          className="book-details-cover"
        />
        {customBadge ? (
          <span className="book-details-badge">{customBadge}</span>
        ) : null}
      </div>

      <div className="book-details-info">
        <h1>{book.title}</h1>
        {book.subtitle && <h3 className="subtitle">{book.subtitle}</h3>}

        <div className="author book-authors">
          <span className="book-authors-label">By</span>
          {" "}

          {bookAuthors.length > 0 ? (
            <span className="book-authors-list">
              {bookAuthors.map((entry) =>
                entry.id ? (
                  <Link
                    key={entry.key}
                    to={`/author/${entry.id}`}
                    className="book-author-link"
                    onClick={(e) =>
                      handleAuthorNav(e, `/author/${entry.id}`)
                    }
                    title={`View ${entry.name}'s profile`}
                  >
                    <img
                      src={getAuthorPhoto(entry.author)}
                      alt=""
                      className="book-author-avatar"
                      width={30}
                      height={30}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        if (e.currentTarget.dataset.fallback) return;
                        e.currentTarget.dataset.fallback = "1";
                        e.currentTarget.src = NO_PHOTO_PLACEHOLDER;
                      }}
                    />
                    <span className="book-author-name">
                      {entry.name}
                    </span>
                  </Link>
                ) : (
                  <span key={entry.key} className="book-author-static">
                    {entry.name}
                  </span>
                )
              )}
            </span>
          ) : (
            <span className="book-author-static">Unknown</span>
          )}
        </div>

        <p className="genre">Genre: {book.genre || "Uncategorized"}</p>
        {book.year && <p className="year">Published: {book.year}</p>}

        <div className="description">
          {descriptionHtml ? (
            <div
              className="rich-text-content"
              dangerouslySetInnerHTML={{ __html: descriptionHtml }}
            />
          ) : (
            <p>No description available.</p>
          )}
        </div>

        <p className="price">₹{book.price || 0}</p>

        {/* ✅ ONLY PUBLIC BUTTONS - No Delete */}
        <div className="details-buttons">
          <a
            href={whatsappLink}
            target="_blank"
            rel="noopener noreferrer"
            className="book-action-btn whatsapp-buy-btn"
            title="Buy on WhatsApp"
          >
            Buy Now
          </a>
          <button onClick={handleBack} className="book-action-btn back-btn">
            ← Back to Store
          </button>
        </div>
      </div>
    </div>
  );
}
