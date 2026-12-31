import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Star, ArrowUpRight } from "lucide-react";
import { request } from "./api";

const blankReview = { customer_name: "", rating: 5, source: "Google", review_date: "", comment: "" };

export default function ReviewsAdmin({ onError, onSuccess }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [settings, setSettings] = useState({ google_rating: "", total_review_count: "", google_reviews_url: "" });
  const [reviews, setReviews] = useState([]);
  const [newReview, setNewReview] = useState(blankReview);
  const [editingReview, setEditingReview] = useState(null);

  const loadReviews = useCallback(async () => {
    const data = await request("/admin/reviews");
    const s = data?.settings || {};
    setSettings({
      google_rating: s.google_rating ?? "",
      total_review_count: s.total_review_count ?? "",
      google_reviews_url: s.google_reviews_url || ""
    });
    setReviews(Array.isArray(data?.reviews) ? data.reviews : []);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadReviews()
      .catch(err => {
        if (active) onError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadReviews, onError]);

  async function saveSettings(e) {
    e.preventDefault();
    setBusy("settings");
    try {
      await request("/admin/reviews/settings", {
        method: "PUT",
        body: JSON.stringify(settings)
      });
      await loadReviews();
      onSuccess("Google rating settings updated.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function addReview(e) {
    e.preventDefault();
    setBusy("add-review");
    try {
      await request("/admin/reviews", {
        method: "POST",
        body: JSON.stringify({ ...newReview, rating: Number(newReview.rating) })
      });
      setNewReview(blankReview);
      await loadReviews();
      onSuccess("Customer review added.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveReview(e) {
    e.preventDefault();
    if (!editingReview) return;
    setBusy(`edit-review-${editingReview.id}`);
    try {
      await request(`/admin/reviews/${editingReview.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...editingReview, rating: Number(editingReview.rating) })
      });
      setEditingReview(null);
      await loadReviews();
      onSuccess("Customer review updated.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function deleteReview(review) {
    if (!window.confirm(`Delete review from "${review.customer_name}"? This cannot be undone.`)) return;
    setBusy(`delete-review-${review.id}`);
    try {
      await request(`/admin/reviews/${review.id}`, { method: "DELETE" });
      if (editingReview?.id === review.id) setEditingReview(null);
      await loadReviews();
      onSuccess("Customer review deleted.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  if (loading) {
    return (
      <section className="admin-panel">
        <p className="muted" role="status">Loading reviews management…</p>
      </section>
    );
  }

  return (
    <div className="materials-admin-wrap">
      <section className="admin-panel">
        <div className="admin-panel-head-row">
          <h2>Google Rating Summary &amp; Link</h2>
          <a className="outline-btn" href="/about#reviews" target="_blank" rel="noopener noreferrer">
            Preview on About page <ArrowUpRight size={15} />
          </a>
        </div>
        <p className="muted admin-helper-note">
          Enter only your genuine verified rating, review count, and Google Business Profile link. Leave rating or count blank to automatically display the average and count of the real reviews added below.
        </p>
        <form className="admin-form" onSubmit={saveSettings}>
          <div className="form-grid">
            <label className="admin-field">
              <span>Google star rating (1.0 – 5.0, optional)</span>
              <input
                type="number"
                step="0.1"
                min="1"
                max="5"
                placeholder="e.g. 4.8"
                value={settings.google_rating}
                onChange={e => setSettings({ ...settings, google_rating: e.target.value })}
              />
            </label>
            <label className="admin-field">
              <span>Total Google review count (optional)</span>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 42"
                value={settings.total_review_count}
                onChange={e => setSettings({ ...settings, total_review_count: e.target.value })}
              />
            </label>
          </div>
          <label className="admin-field">
            <span>Google Reviews / Maps URL (optional)</span>
            <input
              type="url"
              placeholder="https://g.page/r/... or Google Maps profile link"
              value={settings.google_reviews_url}
              onChange={e => setSettings({ ...settings, google_reviews_url: e.target.value })}
            />
          </label>
          <div className="admin-form-actions">
            <button className="gold-btn" disabled={busy === "settings"}>
              {busy === "settings" ? "Saving…" : "Save Google rating settings"}
            </button>
          </div>
        </form>
      </section>

      <section className="admin-panel">
        <h2>Customer Testimonials &amp; Reviews ({reviews.length})</h2>
        <form className="admin-form" onSubmit={addReview}>
          <div className="form-grid">
            <label className="admin-field">
              <span>Customer name</span>
              <input
                required
                placeholder="Exact reviewer name"
                value={newReview.customer_name}
                onChange={e => setNewReview({ ...newReview, customer_name: e.target.value })}
              />
            </label>
            <label className="admin-field">
              <span>Star rating</span>
              <select
                value={newReview.rating}
                onChange={e => setNewReview({ ...newReview, rating: Number(e.target.value) })}
              >
                {[5, 4, 3, 2, 1].map(n => (
                  <option key={n} value={n}>{n} {n === 1 ? "Star" : "Stars"}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label className="admin-field">
              <span>Source</span>
              <input
                placeholder="Google"
                value={newReview.source}
                onChange={e => setNewReview({ ...newReview, source: e.target.value })}
              />
            </label>
            <label className="admin-field">
              <span>Date (optional)</span>
              <input
                placeholder="e.g. December 2026"
                value={newReview.review_date}
                onChange={e => setNewReview({ ...newReview, review_date: e.target.value })}
              />
            </label>
          </div>
          <label className="admin-field">
            <span>Review text</span>
            <textarea
              required
              placeholder="Paste the genuine customer review"
              value={newReview.comment}
              onChange={e => setNewReview({ ...newReview, comment: e.target.value })}
            />
          </label>
          <div className="admin-form-actions">
            <button className="gold-btn" disabled={busy === "add-review"}>
              <Plus size={16} /> {busy === "add-review" ? "Adding…" : "Add review"}
            </button>
          </div>
        </form>

        {reviews.length ? (
          <ul>
            {reviews.map(review => (
              editingReview?.id === review.id ? (
                <li key={review.id} className="order-edit">
                  <form className="admin-form" onSubmit={saveReview}>
                    <div className="form-grid">
                      <label className="admin-field">
                        <span>Customer name</span>
                        <input
                          required
                          value={editingReview.customer_name || ""}
                          onChange={e => setEditingReview({ ...editingReview, customer_name: e.target.value })}
                        />
                      </label>
                      <label className="admin-field">
                        <span>Star rating</span>
                        <select
                          value={editingReview.rating}
                          onChange={e => setEditingReview({ ...editingReview, rating: Number(e.target.value) })}
                        >
                          {[5, 4, 3, 2, 1].map(n => (
                            <option key={n} value={n}>{n} {n === 1 ? "Star" : "Stars"}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="form-grid">
                      <label className="admin-field">
                        <span>Source</span>
                        <input
                          value={editingReview.source || ""}
                          onChange={e => setEditingReview({ ...editingReview, source: e.target.value })}
                        />
                      </label>
                      <label className="admin-field">
                        <span>Date (optional)</span>
                        <input
                          value={editingReview.review_date || ""}
                          onChange={e => setEditingReview({ ...editingReview, review_date: e.target.value })}
                        />
                      </label>
                    </div>
                    <label className="admin-field">
                      <span>Review text</span>
                      <textarea
                        required
                        value={editingReview.comment || ""}
                        onChange={e => setEditingReview({ ...editingReview, comment: e.target.value })}
                      />
                    </label>
                    <div className="order-actions">
                      <button className="gold-btn" disabled={busy === `edit-review-${review.id}`}>
                        {busy === `edit-review-${review.id}` ? "Saving…" : "Save review"}
                      </button>
                      <button type="button" className="outline-btn" onClick={() => setEditingReview(null)}>Cancel</button>
                    </div>
                  </form>
                </li>
              ) : (
                <li key={review.id} className="order-row">
                  <span className="admin-item-text">
                    <b>{review.customer_name}</b>
                    <small className="admin-review-meta">
                      <Star size={13} fill="currentColor" style={{ color: "var(--gold)", verticalAlign: "-2px", marginRight: 4 }} />
                      {review.rating}/5 · {review.source || "Google"}{review.review_date ? ` · ${review.review_date}` : ""}
                    </small>
                    <small>{review.comment}</small>
                  </span>
                  <div className="order-actions">
                    <button type="button" className="outline-btn" onClick={() => setEditingReview({ ...review })}>
                      <Pencil size={15} /> Edit
                    </button>
                    <button
                      type="button"
                      className="delete"
                      disabled={busy === `delete-review-${review.id}`}
                      onClick={() => deleteReview(review)}
                      aria-label={`Delete review from ${review.customer_name}`}
                      title="Delete review"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </li>
              )
            ))}
          </ul>
        ) : (
          <p className="muted admin-empty">No customer reviews added yet.</p>
        )}
      </section>
    </div>
  );
}
