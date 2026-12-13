import {
  FaInstagram,
  FaFacebookF,
  FaLinkedinIn,
  FaShareAlt,
} from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { getVisibleSocialLinks } from "../../utils/socialLinks";
import "./AuthorSocialLinks.css";

const SOCIAL_ICONS = {
  instagram: FaInstagram,
  facebook: FaFacebookF,
  twitter: FaXTwitter,
  linkedin: FaLinkedinIn,
};

// Public "Connect With <author>" block. Renders nothing when the author has no
// enabled profile with a valid platform URL.
export default function AuthorSocialLinks({ author }) {
  const socialLinks = getVisibleSocialLinks(author?.socialLinks);

  if (socialLinks.length === 0) return null;

  return (
    <section
      className="author-social"
      aria-labelledby="author-social-title"
    >
      <div className="author-social-head">
        <span className="author-social-eyebrow">
          <FaShareAlt aria-hidden="true" /> Stay Connected
        </span>
        <h2 id="author-social-title">
          Connect With {author.name}
        </h2>
      </div>

      <div className="author-social-links">
        {socialLinks.map(({ key, label, url }) => {
          const SocialIcon = SOCIAL_ICONS[key];

          return (
            <a
              key={key}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`author-social-link author-social-${key}`}
              aria-label={`${author.name} on ${label} (opens in a new tab)`}
              title={`${author.name} on ${label}`}
            >
              <SocialIcon aria-hidden="true" />
              <span>{label}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
