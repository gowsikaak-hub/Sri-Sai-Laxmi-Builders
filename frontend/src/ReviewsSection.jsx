import { useEffect, useState } from "react";
import { ArrowUpRight, Star } from "lucide-react";
import { request } from "./api";

function GoogleBadgeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.18 7.18 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.96 11.96 0 0 0 0 12c0 1.92.46 3.74 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

function StarRow({ rating = 0, size = 16 }) {
  const rounded = Math.round(Number(rating) || 0);
  return (
    <span className="review-stars" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map(idx => (
        <Star
          key={idx}
          size={size}
          className={idx <= rounded ? "star-filled" : "star-empty"}
          fill={idx <= rounded ? "currentColor" : "none"}
        />
      ))}
    </span>
  );
}

export default function ReviewsSection({ company }) {
  const [data, setData] = useState({ settings: { effective_rating: null, effective_count: null, google_reviews_url: "" }, reviews: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    request("/public/reviews")
      .then(result => {
        if (active && result) setData(result);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const settings = data.settings || {};
  const reviews = Array.isArray(data.reviews) ? data.reviews : [];
  const hasRating = settings.effective_rating !== null && settings.effective_rating !== undefined;
  const hasCount = settings.effective_count !== null && settings.effective_count !== undefined && Number(settings.effective_count) > 0;
  const fallbackQuery = [company?.name || "Sri Sai Laxmi Builders", company?.address || ""].filter(Boolean).join(", ");
  const googleUrl = settings.google_reviews_url?.trim()
    || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`;

  return (
    <section className="section dark reviews-section" id="reviews" aria-labelledby="reviews-heading">
      <div className="reviews-top">
        <div>
          <span className="eyebrow">CUSTOMER FEEDBACK</span>
          <h2 id="reviews-heading">Google Reviews &amp; Ratings</h2>
        </div>

        <div className="reviews-summary-card">
          <div className="reviews-google-brand">
            <GoogleBadgeIcon />
            <span>Google Reviews</span>
          </div>
          {hasRating ? (
            <div className="reviews-score-row">
              <strong className="reviews-score">{Number(settings.effective_rating).toFixed(1)}</strong>
              <div className="reviews-score-meta">
                <StarRow rating={settings.effective_rating} size={18} />
                <span>
                  {hasCount
                    ? `Based on ${settings.effective_count} ${Number(settings.effective_count) === 1 ? "review" : "reviews"}`
                    : "Verified Google rating"}
                </span>
              </div>
            </div>
          ) : (
            <p className="reviews-pending-note">
              Verified Google rating and review count will appear here once connected in the Admin Portal.
            </p>
          )}
          <a
            className="reviews-google-btn"
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            View more Google reviews <ArrowUpRight size={16} />
          </a>
        </div>
      </div>

      {loading ? (
        <p className="muted" role="status">Loading reviews…</p>
      ) : reviews.length ? (
        <div className="reviews-grid">
          {reviews.map(review => (
            <article className="review-card" key={review.id}>
              <div className="review-card-head">
                <div>
                  <h3>{review.customer_name}</h3>
                  <div className="review-card-meta">
                    <StarRow rating={review.rating} size={15} />
                    {review.review_date && <span className="review-date">{review.review_date}</span>}
                  </div>
                </div>
                <span className="review-source-pill">
                  {String(review.source || "Google").toLowerCase() === "google" && <GoogleBadgeIcon />}
                  <span>{review.source || "Google"}</span>
                </span>
              </div>
              <p className="review-comment">“{review.comment}”</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="reviews-empty-card">
          <p className="muted">
            No customer reviews have been published yet. Verified reviews added through the Admin Portal will appear here automatically.
          </p>
        </div>
      )}
    </section>
  );
}
