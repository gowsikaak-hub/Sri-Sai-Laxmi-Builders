import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, X, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { mediaUrl, request } from "./api";

const KNOWN_MONOGRAMS = {
  "quality cement": "QC",
  "steel": "ST",
  "sand": "SD",
  "electrical": "EL",
  "pvc": "PVC",
  "upvc": "UPVC",
  "doors": "DR",
  "wpc": "WPC",
  "tiles": "TL",
  "paint": "PT",
  "ss steel": "SS",
  "full interior work": "FI",
  "sanitary": "SN"
};

export function materialMonogram(name = "") {
  const key = String(name).trim().toLowerCase();
  if (KNOWN_MONOGRAMS[key]) return KNOWN_MONOGRAMS[key];
  const words = key.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, words[0].length <= 4 ? words[0].length : 2).toUpperCase();
  }
  return words.slice(0, 2).map(w => w[0]).join("").toUpperCase();
}

export function MaterialsPage({ onNavigate }) {
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    request("/public/materials")
      .then(data => {
        if (active) setMaterials(Array.isArray(data) ? data : []);
      })
      .catch(err => {
        if (active) setError(err.message || "Unable to load materials.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  function openMaterial(event, slug) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onNavigate(`/materials/${encodeURIComponent(slug)}`);
  }

  return (
    <section className="materials-page" id="materials">
      <div className="materials-header">
        <span className="eyebrow">CURATED CONSTRUCTION SUPPLIES</span>
        <h1>Materials</h1>
        <p className="materials-subtitle">
          Select any category below to explore the brands, specifications, and finishes we supply and work with.
        </p>
      </div>

      {loading ? (
        <p className="muted materials-status" role="status">Loading materials…</p>
      ) : error ? (
        <p className="error materials-status" role="alert">{error}</p>
      ) : materials.length ? (
        <div className="materials-circle-grid">
          {materials.map(material => (
            <a
              key={material.id}
              className="material-circle-card"
              href={`/materials/${encodeURIComponent(material.slug)}`}
              onClick={e => openMaterial(e, material.slug)}
            >
              <div className="material-circle-frame">
                {material.image_url ? (
                  <img
                    src={mediaUrl(material.image_url)}
                    alt={material.name}
                    loading="lazy"
                  />
                ) : (
                  <div className="material-circle-placeholder" aria-hidden="true">
                    <span>{materialMonogram(material.name)}</span>
                  </div>
                )}
              </div>
              <h3>{material.name}</h3>
              {Number(material.brand_count) > 0 && (
                <span className="material-brand-count">
                  {material.brand_count} {Number(material.brand_count) === 1 ? "Brand" : "Brands"}
                </span>
              )}
            </a>
          ))}
        </div>
      ) : (
        <div className="materials-empty">
          <p className="muted">Material categories will appear here once added by the administrator.</p>
        </div>
      )}
    </section>
  );
}

function BrandCard({ brand, onOpenImage }) {
  const images = Array.isArray(brand.images) && brand.images.length
    ? brand.images
    : (brand.image_url ? [{ id: "cover", image_url: brand.image_url }] : []);
  const [activeIndex, setActiveIndex] = useState(0);
  const currentImage = images[activeIndex] || images[0] || null;

  useEffect(() => {
    if (activeIndex >= images.length) setActiveIndex(0);
  }, [images.length, activeIndex]);

  return (
    <article className="brand-card">
      <div className="brand-card-head">
        {brand.logo_url ? (
          <div className="brand-logo-wrap">
            <img src={mediaUrl(brand.logo_url)} alt={`${brand.name} logo`} loading="lazy" />
          </div>
        ) : (
          <div className="brand-logo-wrap brand-logo-monogram" aria-hidden="true">
            <span>{materialMonogram(brand.name)}</span>
          </div>
        )}
        <div className="brand-card-title">
          <h3>{brand.name}</h3>
        </div>
      </div>

      {currentImage && (
        <div className="brand-gallery">
          <button
            type="button"
            className="brand-main-image-btn"
            onClick={() => onOpenImage(mediaUrl(currentImage.image_url), brand.name)}
            aria-label={`Enlarge ${brand.name} product image`}
          >
            <img src={mediaUrl(currentImage.image_url)} alt={`${brand.name} product`} loading="lazy" />
            <span className="image-hint">Click to enlarge</span>
          </button>
          {images.length > 1 && (
            <div className="brand-thumbs" role="list" aria-label={`${brand.name} product images`}>
              {images.map((img, idx) => (
                <button
                  key={img.id || img.image_url}
                  type="button"
                  className={`brand-thumb ${idx === activeIndex ? "active" : ""}`}
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`View image ${idx + 1} of ${brand.name}`}
                  aria-pressed={idx === activeIndex}
                >
                  <img src={mediaUrl(img.image_url)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(brand.description || brand.details) && (
        <div className="brand-card-body">
          {brand.description && <p className="brand-description">{brand.description}</p>}
          {brand.details && (
            <div className="brand-details">
              <span className="brand-details-label">Details &amp; Specifications</span>
              <p>{brand.details}</p>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export function MaterialDetailPage({ slug, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setData(null);
    request(`/public/materials/${encodeURIComponent(slug)}`)
      .then(result => {
        if (active) setData(result);
      })
      .catch(err => {
        if (active) setError(err.message || "Material not found.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!lightbox) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setLightbox(null);
    }
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [lightbox]);

  function backToMaterials(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate("/materials");
  }

  function openLightbox(src, title) {
    setZoom(1);
    setLightbox({ src, title });
  }

  const material = data?.material;
  const brands = data?.brands || [];

  return (
    <section className="materials-page material-detail-page">
      <a className="materials-back-link" href="/materials" onClick={backToMaterials}>
        <ArrowLeft size={16} /> Back to Materials
      </a>

      {loading ? (
        <p className="muted materials-status" role="status">Loading material details…</p>
      ) : error || !material ? (
        <div className="materials-empty">
          <h1>Material not found</h1>
          <p className="error" role="alert">{error || "This material category could not be found."}</p>
          <a className="gold-btn" href="/materials" onClick={backToMaterials}>View all materials <ArrowUpRight size={16} /></a>
        </div>
      ) : (
        <>
          <header className="material-detail-hero">
            <div className="material-detail-circle">
              {material.image_url ? (
                <img src={mediaUrl(material.image_url)} alt={material.name} />
              ) : (
                <div className="material-circle-placeholder" aria-hidden="true">
                  <span>{materialMonogram(material.name)}</span>
                </div>
              )}
            </div>
            <div className="material-detail-meta">
              <span className="eyebrow">MATERIAL CATEGORY</span>
              <h1>{material.name}</h1>
              {material.description && <p className="material-detail-desc">{material.description}</p>}
              <p className="material-detail-count">
                {brands.length} {brands.length === 1 ? "Brand Available" : "Brands Available"}
              </p>
            </div>
          </header>

          <div className="material-brands-section">
            <div className="material-brands-head">
              <span className="eyebrow">AVAILABLE OPTIONS</span>
              <h2>Brands</h2>
            </div>
            {brands.length ? (
              <div className="brands-grid">
                {brands.map(brand => (
                  <BrandCard key={brand.id} brand={brand} onOpenImage={openLightbox} />
                ))}
              </div>
            ) : (
              <div className="materials-empty">
                <p className="muted">
                  Brands and product details for <strong>{material.name}</strong> will appear here once added by our team.
                </p>
                <a
                  className="outline-btn materials-enquire-btn"
                  href="/contact"
                  onClick={e => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onNavigate("/contact");
                  }}
                >
                  Contact us about {material.name} <ArrowUpRight size={16} />
                </a>
              </div>
            )}
          </div>
        </>
      )}

      {lightbox && (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${lightbox.title} image viewer`}
          onMouseDown={e => {
            if (e.target === e.currentTarget) setLightbox(null);
          }}
        >
          <div className="lightbox-toolbar">
            <span>{lightbox.title}</span>
            <div>
              <button type="button" onClick={() => setZoom(z => Math.max(0.75, z - 0.25))} aria-label="Zoom out"><ZoomOut /></button>
              <button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom"><RotateCcw /></button>
              <button type="button" onClick={() => setZoom(z => Math.min(3, z + 0.25))} aria-label="Zoom in"><ZoomIn /></button>
              <button type="button" onClick={() => setLightbox(null)} aria-label="Close image viewer"><X /></button>
            </div>
          </div>
          <div className="lightbox-image-wrap">
            <img src={lightbox.src} alt={lightbox.title} style={{ transform: `scale(${zoom})` }} />
          </div>
        </div>
      )}
    </section>
  );
}
