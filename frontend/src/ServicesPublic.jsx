import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Home, Building2, Paintbrush, Hammer, X, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { mediaUrl, request } from "./api";
import { materialMonogram } from "./MaterialsPublic";

const fallbackIcons = [Home, Building2, Paintbrush, Hammer];

export function ServicesPage({ services = [], loading = false, error = "", onNavigate }) {
  function openService(event, slug) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onNavigate(`/services/${encodeURIComponent(slug)}`);
  }

  return (
    <section className="section dark services-page" id="services">
      <div className="services-header">
        <span className="eyebrow">WHAT WE OFFER</span>
        <h2>Services</h2>
        <p className="services-subtitle">
          Select a service below to explore its related materials and trusted brands.
        </p>
      </div>

      {loading ? (
        <p className="muted" role="status">Loading services…</p>
      ) : error ? (
        <p className="error" role="alert">{error}</p>
      ) : services.length ? (
        <div className="cards services-grid">
          {services.map((s, i) => {
            const Icon = fallbackIcons[i % fallbackIcons.length];
            const routeSlug = s.slug || s.id;
            const matCount = Array.isArray(s.related_material_slugs) ? s.related_material_slugs.length : 0;
            return (
              <a
                key={s.id}
                href={`/services/${encodeURIComponent(routeSlug)}`}
                className={`service-card service-link-card ${s.image_url ? "has-photo" : ""}`}
                onClick={e => openService(e, routeSlug)}
              >
                {s.image_url ? (
                  <div className="service-card-photo">
                    <img src={mediaUrl(s.image_url)} alt={s.title} loading="lazy" />
                  </div>
                ) : (
                  <div className="service-card-icon-wrap">
                    <Icon />
                  </div>
                )}
                <div className="service-card-footer">
                  <h3>{s.title}</h3>
                  <span className="service-card-cta">
                    {matCount > 0
                      ? `${matCount} ${matCount === 1 ? "material" : "materials"} · View brands`
                      : "View details"}
                    <ArrowUpRight size={15} />
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      ) : (
        <p className="muted">Service information will be added by the company.</p>
      )}
    </section>
  );
}

export function ServiceDetailPage({ slug, onNavigate }) {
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
    request(`/public/services/${encodeURIComponent(slug)}`)
      .then(result => {
        if (active) setData(result);
      })
      .catch(err => {
        if (active) setError(err.message || "Service not found.");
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

  function navLink(e, path) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  }

  function openLightbox(src, title) {
    setZoom(1);
    setLightbox({ src, title });
  }

  const service = data?.service;
  const materials = data?.materials || [];

  return (
    <section className="materials-page service-detail-page">
      <a className="materials-back-link" href="/services" onClick={e => navLink(e, "/services")}>
        <ArrowLeft size={16} /> Back to Services
      </a>

      {loading ? (
        <p className="muted materials-status" role="status">Loading service details…</p>
      ) : error || !service ? (
        <div className="materials-empty">
          <h1>Service not found</h1>
          <p className="error" role="alert">{error || "This service could not be found."}</p>
          <a className="gold-btn" href="/services" onClick={e => navLink(e, "/services")}>
            View all services <ArrowUpRight size={16} />
          </a>
        </div>
      ) : (
        <>
          <header className="service-detail-hero">
            {service.image_url && (
              <div className="service-detail-photo">
                <img src={mediaUrl(service.image_url)} alt={service.title} />
              </div>
            )}
            <div className="material-detail-meta">
              <span className="eyebrow">SERVICE</span>
              <h1>{service.title}</h1>
              <p className="material-detail-count">
                {materials.length} {materials.length === 1 ? "Related Material" : "Related Materials"}
              </p>
            </div>
          </header>

          {materials.length ? (
            <div className="service-materials-sections">
              {materials.map(material => {
                const brands = material.brands || [];
                return (
                  <div className="service-material-block" key={material.id}>
                    <div className="service-material-block-head">
                      <a
                        className="service-material-title-link"
                        href={`/materials/${encodeURIComponent(material.slug)}`}
                        onClick={e => navLink(e, `/materials/${encodeURIComponent(material.slug)}`)}
                      >
                        <span className="service-material-mini-circle">
                          {material.image_url ? (
                            <img src={mediaUrl(material.image_url)} alt={material.name} loading="lazy" />
                          ) : (
                            <span>{materialMonogram(material.name)}</span>
                          )}
                        </span>
                        <span>
                          <span className="eyebrow">MATERIAL</span>
                          <h2>{material.name}</h2>
                        </span>
                        <ArrowUpRight size={18} className="service-mat-arrow" />
                      </a>
                      {material.description && <p className="service-material-desc">{material.description}</p>}
                    </div>

                    {brands.length ? (
                      <div className="brands-grid">
                        {brands.map(brand => {
                          const cover = brand.images?.[0]?.image_url || brand.image_url || "";
                          return (
                            <article className="brand-card" key={brand.id}>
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
                              {cover && (
                                <div className="brand-gallery">
                                  <button
                                    type="button"
                                    className="brand-main-image-btn"
                                    onClick={() => openLightbox(mediaUrl(cover), brand.name)}
                                    aria-label={`Enlarge ${brand.name} product image`}
                                  >
                                    <img src={mediaUrl(cover)} alt={`${brand.name} product`} loading="lazy" />
                                    <span className="image-hint">Click to enlarge</span>
                                  </button>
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
                        })}
                      </div>
                    ) : (
                      <p className="muted">No brands added under {material.name} yet.</p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="materials-empty">
              <p className="muted">
                Related materials and brands for <strong>{service.title}</strong> will appear here once linked in the Admin Portal.
              </p>
              <a className="outline-btn materials-enquire-btn" href="/materials" onClick={e => navLink(e, "/materials")}>
                Browse all materials <ArrowUpRight size={16} />
              </a>
            </div>
          )}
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
