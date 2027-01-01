import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Building2, Home, Paintbrush, Hammer, Phone, Mail, MapPin, Menu, X, ShieldCheck, Plus, Trash2, LogOut, ClipboardList, Pencil, ZoomIn, ZoomOut, RotateCcw, Sparkles, Eye, EyeOff } from "lucide-react";
import { mediaUrl, request } from "./api";
import { MaterialsPage, MaterialDetailPage } from "./MaterialsPublic";
import { ServicesPage, ServiceDetailPage } from "./ServicesPublic";
import MaterialsAdmin from "./MaterialsAdmin";
import ReviewsSection from "./ReviewsSection";
import ReviewsAdmin from "./ReviewsAdmin";
import ChatWidget from "./ChatWidget";
import LocationMap, { COMPANY_MAPS_URL } from "./LocationMap";

const heroSlides = [
  {
    image: "/hero/slide-1.jpg",
    subtitle: "Modern Architectural Elevations",
    badge: "Residential Grandeur",
    description: "Striking contemporary multi-storey apartments built with precision engineering, glass balustrades & premium finishes."
  },
  {
    image: "/hero/slide-2.jpg",
    subtitle: "Innovative Living Spaces",
    badge: "Architectural Design",
    description: "Thoughtfully planned residential layouts with elegant facade styling, expansive balconies, and seamless natural ventilation."
  },
  {
    image: "/hero/slide-3.jpg",
    subtitle: "Mastercrafted Construction",
    badge: "Completed Landmark",
    description: "Proven delivery of premium residential developments with intricate gatecraft, composite wood panelling, and enduring quality."
  },
  {
    image: "/hero/slide-4.jpg",
    subtitle: "Engineered For Generations",
    badge: "Structural Integrity",
    description: "Robust foundations, stilt parking planning, and meticulous construction standards trusted across Chennai."
  }
];

const blankCompany = {
  name: "Sri Sai Laxmi Builders", short_name: "SSL", phone1: "",
  phone2: "", email: "",
  address: "",
  additional_address: "",
  tagline: "Building your dreams.",
  rate_per_sqft: 2600
};
const icons = [Home, Building2, Paintbrush, Hammer];

function PublicSite({ page = "home", materialSlug = "", serviceSlug = "", onNavigate }) {
  const [site, setSite] = useState({ company: blankCompany, services: [], projects: [] });
  const [form, setForm] = useState({ name: "", phone: "", email: "", message: "" });
  const [sqFt, setSqFt] = useState("");
  const [orderForm, setOrderForm] = useState({ customer_name: "", phone: "", email: "", address: "", service_type: "", order_details: "", quantity: "", budget: "" });
  const [notice, setNotice] = useState("");
  const [orderNotice, setOrderNotice] = useState("");
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState("");
  const [menu, setMenu] = useState(false);
  const [lightboxProject, setLightboxProject] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [heroIndex, setHeroIndex] = useState(0);
  const [isHeroPaused, setIsHeroPaused] = useState(false);

  useEffect(() => {
    if (isHeroPaused) return;
    const interval = setInterval(() => {
      setHeroIndex(prev => (prev + 1) % heroSlides.length);
    }, 5500);
    return () => clearInterval(interval);
  }, [isHeroPaused]);

  useEffect(() => {
    if (!menu) return;
    function closeMenu(event) {
      if (event.key === "Escape") setMenu(false);
    }
    document.addEventListener("keydown", closeMenu);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeMenu);
      document.body.style.overflow = "";
    };
  }, [menu]);

  useEffect(() => {
    setProjectsLoading(true);
    setProjectsError("");
    request("/public/site")
      .then(data => setSite(data))
      .catch(e => setProjectsError(e.message))
      .finally(() => setProjectsLoading(false));
  }, [page]);
  useEffect(() => {
    if (!lightboxProject) return;
    function closeOnEscape(e) {
      if (e.key === "Escape") setLightboxProject(null);
    }
    document.addEventListener("keydown", closeOnEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = "";
    };
  }, [lightboxProject]);

  async function submit(e) {
    e.preventDefault();
    try {
      await request("/public/enquiries", { method: "POST", body: JSON.stringify(form) });
      setNotice("Thank you! Your enquiry has been received.");
      setForm({ name: "", phone: "", email: "", message: "" });
    } catch (e) { setNotice(e.message); }
  }
  async function submitOrder(e) {
    e.preventDefault();
    try {
      await request("/public/orders", { method: "POST", body: JSON.stringify(orderForm) });
      setOrderNotice("Your order request has been submitted. Our team will contact you soon.");
      setOrderForm({ customer_name: "", phone: "", email: "", address: "", service_type: "", order_details: "", quantity: "", budget: "" });
    } catch (e) { setOrderNotice(e.message); }
  }
  function openLightbox(project) {
    setLightboxProject(project);
    setZoom(1);
  }
  function closeLightbox() {
    setLightboxProject(null);
    setZoom(1);
  }

  const c = site.company || blankCompany;
  const ratePerSqFt = Number(c.rate_per_sqft) > 0 ? Number(c.rate_per_sqft) : 2600;
  const parsedSqFt = Number(sqFt);
  const hasValidSqFt = sqFt.trim() !== "" && Number.isFinite(parsedSqFt) && parsedSqFt > 0;
  const estimatedTotal = hasValidSqFt ? parsedSqFt * ratePerSqFt : 0;
  return <main className={page === "home" ? "public-home" : "public-page"}>
    <header className="nav">
      <a className="logo" href="/home"><img src="/logo.png" alt="Sri Sai Laxmi Builders Logo" className="logo-img" /><span>{c.name}<small>BUILDERS</small></span></a>
      <div className="nav-actions">
        <a className="nav-home" href="/home">Home</a>
        <a className="nav-map" href="/map">Map</a>
        <button className="menu" onClick={() => setMenu(true)} aria-label="Open navigation menu" aria-expanded={menu}>
          <span /><span /><span />
        </button>
      </div>
    </header>

    {menu && <button className="nav-backdrop" type="button" aria-label="Close navigation menu" onClick={() => setMenu(false)} />}
    <aside className={`nav-panel ${menu ? "open" : ""}`} aria-hidden={!menu}>
      <div className="nav-panel-head">
        <span>Navigation</span>
        <button type="button" onClick={() => setMenu(false)} aria-label="Close navigation menu"><X /></button>
      </div>
      <nav>
        {[
          ["About", "/about"],
          ["Services", "/services"],
          ["Projects", "/projects"],
          ["Materials", "/materials"],
          ["Orders", "/orders"],
          ["Contact", "/contact"]
        ].map(([label, route]) => (
          <a key={route} href={route} onClick={() => setMenu(false)}>
            <span>{label}</span><ArrowUpRight size={18}/>
          </a>
        ))}
      </nav>
    </aside>

    {page === "home" && <section
      className="hero"
      id="home"
      onMouseEnter={() => setIsHeroPaused(true)}
      onMouseLeave={() => setIsHeroPaused(false)}
      aria-label="Sri Sai Laxmi Builders Hero Showcase"
    >
      {/* Background Slides with smooth transition and subtle moving zoom animation */}
      <div className="hero-slider-bg">
        {heroSlides.map((slide, index) => (
          <div
            key={index}
            className={`hero-slide ${index === heroIndex ? "active" : ""}`}
            aria-hidden={index !== heroIndex}
          >
            <div
              className="hero-slide-img"
              style={{ backgroundImage: `url(${slide.image})` }}
            />
          </div>
        ))}
      </div>

      {/* Multi-layered cinematic dark overlays for depth and high contrast readability */}
      <div className="hero-overlay-dark"></div>
      <div className="hero-overlay-gradient"></div>
      <div className="hero-overlay-vignette"></div>

      {/* Central hero content */}
      <div className="hero-main-container">
        <div className="hero-content">
          <div className="hero-badge">
            <span className="badge-pulse"></span>
            <Sparkles size={14} className="gold-icon" />
            <span>CHENNAI’S PREMIUM BUILDERS & DEVELOPERS</span>
          </div>

          <h1 className="hero-title">
            <span className="hero-title-main">SRI SAI LAXMI</span>
            <span className="hero-title-sub">BUILDERS</span>
          </h1>

          <p className="hero-tagline">
            Thoughtful Spaces. <em>Strong Foundations.</em> Built to Last.
          </p>

          <p className="hero-description">
            From modern multi-storey residential elevations to custom structural builds, we deliver architectural elegance and turnkey excellence with unmatched dedication and enduring quality.
          </p>

        </div>
      </div>
    </section>}

    {page === "about" && <ReviewsSection company={c} />}

    {page === "services" && (
      <ServicesPage
        services={site.services}
        loading={projectsLoading}
        error={projectsError}
        onNavigate={onNavigate}
      />
    )}

    {page === "service-detail" && <ServiceDetailPage slug={serviceSlug} onNavigate={onNavigate} />}

    {page === "materials" && <MaterialsPage onNavigate={onNavigate} />}

    {page === "material-detail" && <MaterialDetailPage slug={materialSlug} onNavigate={onNavigate} />}

    {page === "projects" && <section className="section" id="projects">
      <span className="eyebrow">OUR WORK</span><h2>Projects</h2>
      {projectsLoading ? <p className="muted" role="status">Loading projects...</p> :
      projectsError ? <p className="error" role="alert">{projectsError}</p> :
      site.projects.length ? <div className="cards">{site.projects.map(p => <article className="project-card" key={p.id}>
        {p.image_url && <button className="project-image-button" type="button" onClick={() => openLightbox(p)} aria-label={`Open ${p.title} image`}>
          <img src={mediaUrl(p.image_url)} alt={p.title}/><span className="image-hint">Click to enlarge</span>
        </button>}<span>{p.category}</span><h3>{p.title}</h3><p>{p.description}</p>
      </article>)}</div> : <p className="muted">Project details and photographs will appear here when added by the company.</p>}
    </section>}

    {page === "projects" && lightboxProject && <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${lightboxProject.title} project image`} onMouseDown={e => {
      if (e.target === e.currentTarget) closeLightbox();
    }}>
      <div className="lightbox-toolbar">
        <span>{lightboxProject.title}</span>
        <div>
          <button type="button" onClick={() => setZoom(Math.max(0.75, zoom - 0.25))} aria-label="Zoom out"><ZoomOut/></button>
          <button type="button" onClick={() => setZoom(1)} aria-label="Reset zoom"><RotateCcw/></button>
          <button type="button" onClick={() => setZoom(Math.min(3, zoom + 0.25))} aria-label="Zoom in"><ZoomIn/></button>
          <button type="button" onClick={closeLightbox} aria-label="Close image viewer"><X/></button>
        </div>
      </div>
      <div className="lightbox-image-wrap">
        <img src={mediaUrl(lightboxProject.image_url)} alt={lightboxProject.title} style={{ transform: `scale(${zoom})` }}/>
      </div>
    </div>}

    {page === "orders" && <section className="section order-section" id="orders">
      <div><span className="eyebrow">START YOUR PROJECT</span><h2>Place an<br/><em>order request.</em></h2>
        <p>Share your requirements and our team will review them and get back to you with the next steps.</p>
      </div>
      <form className="contact-form" onSubmit={submitOrder}>
        <h3>Customer order details</h3>
        <div className="form-grid">
          <input required placeholder="Full name" value={orderForm.customer_name} onChange={e=>setOrderForm({...orderForm,customer_name:e.target.value})}/>
          <input required placeholder="Phone number" value={orderForm.phone} onChange={e=>setOrderForm({...orderForm,phone:e.target.value})}/>
        </div>
        <input type="email" placeholder="Email (optional)" value={orderForm.email} onChange={e=>setOrderForm({...orderForm,email:e.target.value})}/>
        <input placeholder="Address / project location" value={orderForm.address} onChange={e=>setOrderForm({...orderForm,address:e.target.value})}/>
        <input required placeholder="Service required" value={orderForm.service_type} onChange={e=>setOrderForm({...orderForm,service_type:e.target.value})}/>
        <textarea required placeholder="Describe your order or construction requirements" value={orderForm.order_details} onChange={e=>setOrderForm({...orderForm,order_details:e.target.value})}/>
        <div className="form-grid">
          <input placeholder="Quantity / size (optional)" value={orderForm.quantity} onChange={e=>setOrderForm({...orderForm,quantity:e.target.value})}/>
          <input placeholder="Budget (optional)" value={orderForm.budget} onChange={e=>setOrderForm({...orderForm,budget:e.target.value})}/>
        </div>
        <button className="gold-btn"><ClipboardList size={17}/> Submit order request</button>
        {orderNotice && <p className="notice" role="status">{orderNotice}</p>}
      </form>
    </section>}

    {page === "contact" && <section className="section dark contact" id="contact">
      <div><span className="eyebrow">CONTACT SRI SAI LAXMI BUILDERS</span><h2>Let's discuss<br/><em>your requirements.</em></h2>
        <div className="details">
          <p><Phone/> <a href={`tel:${c.phone1.replace(/\s/g,"")}`}>{c.phone1}</a> · <a href={`tel:${c.phone2.replace(/\s/g,"")}`}>{c.phone2}</a></p>
          <p><Mail/> <a href={`mailto:${c.email}`}>{c.email}</a></p>
          <p><MapPin/> <a href={COMPANY_MAPS_URL} target="_blank" rel="noopener noreferrer">{c.address}</a></p>
          {c.additional_address && <p><MapPin/> <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.additional_address)}`} target="_blank" rel="noopener noreferrer">{c.additional_address}</a></p>}
        </div>
      </div>
      <div className="contact-form sqft-estimator" aria-label="Construction Cost Estimator">
        <h3>Estimate your cost</h3>
        <label className="admin-field" htmlFor="contact-sqft">
          <span>Square Feet (sq. ft.)</span>
          <input
            id="contact-sqft"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="Enter total square feet"
            value={sqFt}
            onChange={e => setSqFt(e.target.value)}
          />
        </label>
        <div className="sqft-summary">
          <div className="sqft-row">
            <span>Rate</span>
            <strong>₹{ratePerSqFt.toLocaleString("en-IN")} / sq. ft.</strong>
          </div>
          <div className="sqft-row sqft-total" aria-live="polite">
            <span>Estimated Total</span>
            <strong>{hasValidSqFt ? `₹${estimatedTotal.toLocaleString("en-IN")}` : "₹0"}</strong>
          </div>
        </div>
      </div>
    </section>}
    {page === "map" && <section className="map-page" id="map">
      <div className="map-page-head">
        <span className="eyebrow">VISIT OUR OFFICE</span>
        <h1>Sri Sai Laxmi Builders</h1>
        <p><MapPin size={18}/> {c.address}</p>
        {c.additional_address && <p className="map-additional-address">{c.additional_address}</p>}
        <a
          className="map-directions"
          href={COMPANY_MAPS_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Get directions <ArrowUpRight size={18}/>
        </a>
      </div>
      <div className="map-frame-wrap">
        <LocationMap companyName={c.name} address={c.address} />
      </div>
    </section>}
    {page !== "home" && <footer>
      <a className="logo" href="#home"><img src="/logo.png" alt="Sri Sai Laxmi Builders Logo" className="logo-img" /><span>{c.name}<small>BUILDERS</small></span></a>
      <span>© {new Date().getFullYear()} {c.name}. All rights reserved.</span>
    </footer>}
  </main>;
}

const ORDER_STATUS_LABELS = {
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled"
};
const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABELS);

function formatTimestamp(value) {
  if (!value) return "";
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Admin() {
  const [authChecking, setAuthChecking] = useState(true);
  const [logged, setLogged] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [adminTab, setAdminTab] = useState("site");
  const [services, setServices] = useState([]);
  const [materialCategories, setMaterialCategories] = useState([]);
  const [projects, setProjects] = useState([]);
  const [enquiries, setEnquiries] = useState([]);
  const [orders, setOrders] = useState([]);
  const [editingOrder, setEditingOrder] = useState(null);
  const [contact, setContact] = useState(null);
  const [rateInput, setRateInput] = useState("2600");
  const [service, setService] = useState({ title: "", image: null, related_material_slugs: [] });
  const [editingService, setEditingService] = useState(null);
  const [servicePreviewUrl, setServicePreviewUrl] = useState("");
  const [editingServicePreviewUrl, setEditingServicePreviewUrl] = useState("");
  const [project, setProject] = useState({ title: "", category: "", description: "", image_url: "", image: null });
  const serviceFileRef = useRef(null);
  const editServiceFileRef = useRef(null);
  const projectFileRef = useRef(null);
  const noticeTimerRef = useRef(null);

  useEffect(() => {
    if (!service.image) {
      setServicePreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(service.image);
    setServicePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [service.image]);

  useEffect(() => {
    if (!editingService?.newImage) {
      setEditingServicePreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(editingService.newImage);
    setEditingServicePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [editingService?.newImage]);

  const showNotice = useCallback((message) => {
    setError("");
    setNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(""), 4000);
  }, []);

  const clearSessionState = useCallback(() => {
    setLogged(false);
    setAdminTab("site");
    setServices([]);
    setMaterialCategories([]);
    setProjects([]);
    setEnquiries([]);
    setOrders([]);
    setEditingOrder(null);
    setContact(null);
    setService({ title: "", image: null, related_material_slugs: [] });
    setEditingService(null);
    if (serviceFileRef.current) serviceFileRef.current.value = "";
    if (editServiceFileRef.current) editServiceFileRef.current.value = "";
    setProject({ title: "", category: "", description: "", image_url: "", image: null });
    if (projectFileRef.current) projectFileRef.current.value = "";
    setNotice("");
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
  }, []);

  const handleActionError = useCallback((err) => {
    setNotice("");
    if (err?.status === 401) {
      clearSessionState();
      setError("Your session expired. Please sign in again.");
      return;
    }
    setError(err?.message || "Something went wrong. Please try again.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [clearSessionState]);

  async function load() {
    const [site, enq, orderList, mats] = await Promise.all([
      request("/public/site"), request("/admin/enquiries"), request("/admin/orders"), request("/public/materials")
    ]);
    setServices(site.services || []);
    setMaterialCategories(Array.isArray(mats) ? mats : []);
    setProjects(site.projects || []);
    setEnquiries(enq || []);
    setOrders(orderList || []);
    if (site.company) {
      setContact({ ...blankCompany, ...site.company });
      setRateInput(String(Number(site.company.rate_per_sqft) > 0 ? site.company.rate_per_sqft : 2600));
    }
    setLogged(true);
  }

  useEffect(() => {
    let active = true;
    request("/admin/me")
      .then(() => load())
      .catch(err => {
        if (!active) return;
        if (err?.status && err.status !== 401) {
          setError(err.message);
        } else if (!err?.status && err?.message) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!editingOrder) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setEditingOrder(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [editingOrder]);

  async function login(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy("login");
    try {
      await request("/admin/login", { method: "POST", body: JSON.stringify({ username, password }) });
      setPassword("");
      setShowPassword(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function toggleMaterialSlug(currentList, slug) {
    const list = Array.isArray(currentList) ? currentList : [];
    return list.includes(slug) ? list.filter(s => s !== slug) : [...list, slug];
  }

  async function addService(e) {
    e.preventDefault();
    setBusy("service");
    try {
      const body = new FormData();
      body.append("title", service.title);
      body.append("related_material_slugs", JSON.stringify(service.related_material_slugs || []));
      if (service.image) body.append("image", service.image);
      await request("/admin/services", { method: "POST", body });
      setService({ title: "", image: null, related_material_slugs: [] });
      if (serviceFileRef.current) serviceFileRef.current.value = "";
      await load();
      showNotice("Service added.");
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveService(e) {
    e.preventDefault();
    if (!editingService) return;
    setBusy(`edit-service-${editingService.id}`);
    try {
      const body = new FormData();
      body.append("title", editingService.title);
      body.append("related_material_slugs", JSON.stringify(editingService.related_material_slugs || []));
      if (editingService.remove_image) body.append("remove_image", "true");
      if (editingService.newImage) body.append("image", editingService.newImage);
      await request(`/admin/services/${editingService.id}`, { method: "PUT", body });
      setEditingService(null);
      if (editServiceFileRef.current) editServiceFileRef.current.value = "";
      await load();
      showNotice("Service updated.");
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function addProject(e) {
    e.preventDefault();
    setBusy("project");
    try {
      const body = new FormData();
      body.append("title", project.title);
      body.append("category", project.category);
      body.append("description", project.description);
      if (project.image) body.append("image", project.image);
      await request("/admin/projects", { method: "POST", body });
      setProject({ title: "", category: "", description: "", image_url: "", image: null });
      if (projectFileRef.current) projectFileRef.current.value = "";
      await load();
      showNotice("Project added.");
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function remove(path, label) {
    if (!window.confirm(`Delete this ${label}? This cannot be undone.`)) return;
    setBusy(path);
    try {
      await request(path, { method: "DELETE" });
      if (editingService && path === `/admin/services/${editingService.id}`) setEditingService(null);
      if (editingOrder && path === `/admin/orders/${editingOrder.id}`) setEditingOrder(null);
      await load();
      showNotice(`${label.charAt(0).toUpperCase()}${label.slice(1)} deleted.`);
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveRate(e) {
    e.preventDefault();
    setBusy("rate");
    try {
      const res = await request("/admin/rate", {
        method: "PUT",
        body: JSON.stringify({ rate_per_sqft: Number(rateInput) })
      });
      await load();
      showNotice(res.message || "Construction rate updated.");
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveContact(e) {
    e.preventDefault();
    setBusy("contact");
    try {
      await request("/admin/company", { method: "PUT", body: JSON.stringify(contact) });
      await load();
      showNotice("Company and contact details updated.");
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveOrder(e) {
    e.preventDefault();
    setBusy(`order-${editingOrder.id}`);
    try {
      await request(`/admin/orders/${editingOrder.id}`, { method: "PUT", body: JSON.stringify(editingOrder) });
      setEditingOrder(null);
      await load();
      showNotice("Order updated.");
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusy("");
    }
  }

  async function logout() {
    setBusy("logout");
    try {
      await request("/admin/logout", { method: "POST" });
    } catch {
      // Clear local session state even if logout request fails
    } finally {
      clearSessionState();
      setUsername("");
      setPassword("");
      setShowPassword(false);
      setError("");
      setBusy("");
    }
  }

  if (authChecking) {
    return (
      <main className="admin-page admin-loading-wrap">
        <p className="muted" role="status">Checking admin session…</p>
      </main>
    );
  }

  if (!logged) return (
    <main className="admin-page">
      <form className="login-box" onSubmit={login}>
        <a className="logo" href="/">
          <img src="/logo.png" alt="Sri Sai Laxmi Builders Logo" className="logo-img" />
          <span>SRI SAI LAXMI<small>BUILDERS ADMIN</small></span>
        </a>
        <div className="login-heading">
          <ShieldCheck size={32} aria-hidden="true" />
          <div>
            <h1>Admin login</h1>
            <p>Sign in to manage website content.</p>
          </div>
        </div>
        <label className="admin-field">
          <span>Username</span>
          <input required placeholder="Enter username" autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} />
        </label>
        <label className="admin-field">
          <span>Password</span>
          <span className="password-input-wrap">
            <input
              required
              type={showPassword ? "text" : "password"}
              placeholder="Enter password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword(v => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
        <button className="gold-btn" disabled={busy === "login"}>
          {busy === "login" ? "Signing in…" : "Login securely"}
        </button>
        {error && <p className="admin-alert admin-alert-error" role="alert">{error}</p>}
        <a className="login-back-link" href="/">← Back to website</a>
      </form>
    </main>
  );

  return (
    <main className="admin-page">
      <div className="dashboard">
        <header className="admin-head">
          <div>
            <span className="eyebrow">SSL WEBSITE CONTROL</span>
            <h1>Admin dashboard</h1>
          </div>
          <div className="admin-head-actions">
            <a className="outline-btn" href="/home">View website <ArrowUpRight size={15} /></a>
            <button type="button" className="outline-btn" onClick={logout} disabled={busy === "logout"}>
              <LogOut size={16} /> {busy === "logout" ? "Logging out…" : "Logout"}
            </button>
          </div>
        </header>

        {error && (
          <div className="admin-alert admin-alert-error" role="alert">
            <span>{error}</span>
            <button type="button" className="alert-dismiss" onClick={() => setError("")} aria-label="Dismiss error"><X size={16} /></button>
          </div>
        )}
        {notice && (
          <div className="admin-alert admin-alert-success" role="status">
            <span>{notice}</span>
            <button type="button" className="alert-dismiss" onClick={() => setNotice("")} aria-label="Dismiss message"><X size={16} /></button>
          </div>
        )}

        <nav className="admin-tabs" aria-label="Admin sections">
          <button
            type="button"
            className={`admin-tab ${adminTab === "site" ? "active" : ""}`}
            aria-current={adminTab === "site" ? "page" : undefined}
            onClick={() => setAdminTab("site")}
          >
            Site Management
          </button>
          <button
            type="button"
            className={`admin-tab ${adminTab === "materials" ? "active" : ""}`}
            aria-current={adminTab === "materials" ? "page" : undefined}
            onClick={() => setAdminTab("materials")}
          >
            Materials Management
          </button>
          <button
            type="button"
            className={`admin-tab ${adminTab === "reviews" ? "active" : ""}`}
            aria-current={adminTab === "reviews" ? "page" : undefined}
            onClick={() => setAdminTab("reviews")}
          >
            Reviews &amp; Ratings
          </button>
        </nav>

        {adminTab === "materials" ? (
          <MaterialsAdmin onError={handleActionError} onSuccess={showNotice} />
        ) : adminTab === "reviews" ? (
          <ReviewsAdmin onError={handleActionError} onSuccess={showNotice} />
        ) : (
        <>
        {contact && (
          <section className="admin-panel">
            <h2>Construction Rate (per sq. ft.)</h2>
            <p className="muted admin-helper-note">
              This rate is used automatically by the Contact page cost calculator and the AI chatbot.
            </p>
            <form onSubmit={saveRate} className="admin-form">
              <div className="form-grid">
                <label className="admin-field">
                  <span>Rate per sq. ft. (₹)</span>
                  <input
                    required
                    type="number"
                    min="1"
                    max="1000000"
                    step="any"
                    placeholder="e.g. 2600"
                    value={rateInput}
                    onChange={e => setRateInput(e.target.value)}
                  />
                </label>
              </div>
              <div className="admin-form-actions">
                <button className="gold-btn" disabled={busy === "rate"}>
                  {busy === "rate" ? "Saving…" : "Save Rate"}
                </button>
              </div>
            </form>
          </section>
        )}

        {contact && (
          <section className="admin-panel">
            <h2>Company &amp; Contact Information</h2>
            <form onSubmit={saveContact} className="admin-form contact-info-form">
              <div className="form-grid">
                <label className="admin-field">
                  <span>Company name</span>
                  <input required placeholder="Company name" value={contact.name || ""} onChange={e => setContact({ ...contact, name: e.target.value })} />
                </label>
                <label className="admin-field">
                  <span>Short name</span>
                  <input required placeholder="e.g. SSL" value={contact.short_name || ""} onChange={e => setContact({ ...contact, short_name: e.target.value })} />
                </label>
              </div>
              <label className="admin-field">
                <span>Tagline</span>
                <input required placeholder="Company tagline" value={contact.tagline || ""} onChange={e => setContact({ ...contact, tagline: e.target.value })} />
              </label>
              <div className="form-grid">
                <label className="admin-field">
                  <span>Phone number 1</span>
                  <input required type="tel" placeholder="Phone Number 1" value={contact.phone1 || ""} onChange={e => setContact({ ...contact, phone1: e.target.value })} />
                </label>
                <label className="admin-field">
                  <span>Phone number 2</span>
                  <input required type="tel" placeholder="Phone Number 2" value={contact.phone2 || ""} onChange={e => setContact({ ...contact, phone2: e.target.value })} />
                </label>
              </div>
              <label className="admin-field">
                <span>Email address</span>
                <input required type="email" placeholder="Email Address" value={contact.email || ""} onChange={e => setContact({ ...contact, email: e.target.value })} />
              </label>
              <label className="admin-field">
                <span>Office address</span>
                <textarea required placeholder="Office Address" value={contact.address || ""} onChange={e => setContact({ ...contact, address: e.target.value })} />
              </label>
              <label className="admin-field">
                <span>Additional address (optional)</span>
                <textarea placeholder="Additional office or landmark address" value={contact.additional_address || ""} onChange={e => setContact({ ...contact, additional_address: e.target.value })} />
              </label>
              <div className="admin-form-actions">
                <button className="gold-btn" disabled={busy === "contact"}>
                  {busy === "contact" ? "Saving…" : "Save & Update Contact Information"}
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="admin-panel">
          <h2>Services ({services.length})</h2>
          <form onSubmit={addService} className="admin-form">
            <label className="admin-field">
              <span>Service title</span>
              <input required placeholder="e.g. Residential Construction" value={service.title} onChange={e => setService({ ...service, title: e.target.value })} />
            </label>
            <label className="admin-field file-field">
              <span>Service photo (optional)</span>
              <input
                ref={serviceFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={e => setService({ ...service, image: e.target.files?.[0] || null })}
              />
              <small className="file-meta">
                <span>{service.image ? `${service.image.name} selected` : "JPEG, PNG or WebP up to 5 MB"}</span>
                {service.image && (
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => {
                      setService({ ...service, image: null });
                      if (serviceFileRef.current) serviceFileRef.current.value = "";
                    }}
                  >
                    Remove file
                  </button>
                )}
              </small>
            </label>
            {servicePreviewUrl && (
              <div className="service-admin-preview">
                <img src={servicePreviewUrl} alt="New service preview" />
              </div>
            )}
            {materialCategories.length > 0 && (
              <div className="admin-field">
                <span>Related materials (shown when customers click this service)</span>
                <div className="admin-checkbox-grid">
                  {materialCategories.map(mat => (
                    <label key={mat.slug} className="admin-chip-check">
                      <input
                        type="checkbox"
                        checked={(service.related_material_slugs || []).includes(mat.slug)}
                        onChange={() => setService({ ...service, related_material_slugs: toggleMaterialSlug(service.related_material_slugs, mat.slug) })}
                      />
                      <span>{mat.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="admin-form-actions">
              <button className="gold-btn" disabled={busy === "service"}>
                <Plus size={16} /> {busy === "service" ? "Uploading…" : "Add service"}
              </button>
            </div>
          </form>
          {services.length ? (
            <ul>
              {services.map(s => editingService?.id === s.id ? (
                <li key={s.id} className="order-edit">
                  <form className="admin-form" onSubmit={saveService}>
                    <label className="admin-field">
                      <span>Service title</span>
                      <input
                        required
                        placeholder="Service title"
                        value={editingService.title || ""}
                        onChange={e => setEditingService({ ...editingService, title: e.target.value })}
                      />
                    </label>
                    {(editingServicePreviewUrl || (editingService.image_url && !editingService.remove_image)) && (
                      <div className="service-admin-preview">
                        <img
                          src={editingServicePreviewUrl || mediaUrl(editingService.image_url)}
                          alt={editingService.title || "Service photo preview"}
                        />
                      </div>
                    )}
                    <label className="admin-field file-field">
                      <span>{editingService.image_url ? "Replace service photo" : "Upload service photo"}</span>
                      <input
                        ref={editServiceFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={e => setEditingService({ ...editingService, newImage: e.target.files?.[0] || null, remove_image: false })}
                      />
                      <small className="file-meta">
                        <span>{editingService.newImage ? `${editingService.newImage.name} selected` : "JPEG, PNG or WebP up to 5 MB"}</span>
                        {editingService.newImage ? (
                          <button
                            type="button"
                            className="text-link-btn"
                            onClick={() => {
                              setEditingService({ ...editingService, newImage: null });
                              if (editServiceFileRef.current) editServiceFileRef.current.value = "";
                            }}
                          >
                            Cancel new photo
                          </button>
                        ) : editingService.image_url ? (
                          <label className="inline-check">
                            <input
                              type="checkbox"
                              checked={Boolean(editingService.remove_image)}
                              onChange={e => setEditingService({ ...editingService, remove_image: e.target.checked })}
                            />
                            Delete current photo
                          </label>
                        ) : null}
                      </small>
                    </label>
                    {materialCategories.length > 0 && (
                      <div className="admin-field">
                        <span>Related materials</span>
                        <div className="admin-checkbox-grid">
                          {materialCategories.map(mat => (
                            <label key={mat.slug} className="admin-chip-check">
                              <input
                                type="checkbox"
                                checked={(editingService.related_material_slugs || []).includes(mat.slug)}
                                onChange={() => setEditingService({
                                  ...editingService,
                                  related_material_slugs: toggleMaterialSlug(editingService.related_material_slugs, mat.slug)
                                })}
                              />
                              <span>{mat.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="order-actions">
                      <button className="gold-btn" disabled={busy === `edit-service-${s.id}`}>
                        {busy === `edit-service-${s.id}` ? "Saving…" : "Save service"}
                      </button>
                      <button
                        type="button"
                        className="outline-btn"
                        onClick={() => {
                          setEditingService(null);
                          if (editServiceFileRef.current) editServiceFileRef.current.value = "";
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </li>
              ) : (
                <li key={s.id}>
                  <span className="project-admin-item service-admin-item">
                    {s.image_url ? (
                      <img src={mediaUrl(s.image_url)} alt={s.title} />
                    ) : (
                      <span className="service-admin-no-photo" aria-hidden="true">No photo</span>
                    )}
                    <span className="admin-item-text">
                      <b>{s.title}</b>
                      <small>
                        {s.image_url ? "Photo uploaded" : "No photo uploaded yet"}
                        {Array.isArray(s.related_material_slugs) && s.related_material_slugs.length > 0
                          ? ` · ${s.related_material_slugs.length} linked ${s.related_material_slugs.length === 1 ? "material" : "materials"}`
                          : " · No linked materials"}
                      </small>
                    </span>
                  </span>
                  <div className="order-actions">
                    <button
                      type="button"
                      className="outline-btn"
                      onClick={() => setEditingService({ ...s, newImage: null, remove_image: false })}
                      aria-label={`Edit service ${s.title}`}
                    >
                      <Pencil size={15} /> Edit
                    </button>
                    <button
                      type="button"
                      className="delete"
                      disabled={busy === `/admin/services/${s.id}`}
                      aria-label={`Delete service ${s.title}`}
                      title="Delete service"
                      onClick={() => remove(`/admin/services/${s.id}`, "service")}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="muted admin-empty">No services added yet.</p>}
        </section>

        <section className="admin-panel">
          <h2>Projects ({projects.length})</h2>
          <form onSubmit={addProject} className="admin-form">
            <div className="form-grid">
              <label className="admin-field">
                <span>Project title</span>
                <input required placeholder="Project title" value={project.title} onChange={e => setProject({ ...project, title: e.target.value })} />
              </label>
              <label className="admin-field">
                <span>Category</span>
                <input required placeholder="e.g. Residential" value={project.category} onChange={e => setProject({ ...project, category: e.target.value })} />
              </label>
            </div>
            <label className="admin-field">
              <span>Project description</span>
              <textarea required placeholder="Project description" value={project.description} onChange={e => setProject({ ...project, description: e.target.value })} />
            </label>
            <label className="admin-field file-field">
              <span>Project photo (optional)</span>
              <input
                ref={projectFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={e => setProject({ ...project, image: e.target.files?.[0] || null })}
              />
              <small className="file-meta">
                <span>{project.image ? `${project.image.name} selected` : "JPEG, PNG or WebP up to 5 MB"}</span>
                {project.image && (
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => {
                      setProject({ ...project, image: null });
                      if (projectFileRef.current) projectFileRef.current.value = "";
                    }}
                  >
                    Remove file
                  </button>
                )}
              </small>
            </label>
            <div className="admin-form-actions">
              <button className="gold-btn" disabled={busy === "project"}>
                <Plus size={16} /> {busy === "project" ? "Uploading…" : "Add project"}
              </button>
            </div>
          </form>
          {projects.length ? (
            <ul>
              {projects.map(p => (
                <li key={p.id}>
                  <span className="project-admin-item">
                    {p.image_url && <img src={mediaUrl(p.image_url)} alt={p.title} />}
                    <span className="admin-item-text">
                      <b>{p.title}</b>
                      <small>{p.category} — {p.description}</small>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="delete"
                    disabled={busy === `/admin/projects/${p.id}`}
                    aria-label={`Delete project ${p.title}`}
                    title="Delete project"
                    onClick={() => remove(`/admin/projects/${p.id}`, "project")}
                  >
                    <Trash2 size={18} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted admin-empty">No projects added yet.</p>}
        </section>

        <section className="admin-panel">
          <h2>Customer enquiries ({enquiries.length})</h2>
          {enquiries.length ? (
            <ul>
              {enquiries.map(e => (
                <li key={e.id}>
                  <span className="admin-item-text">
                    <b>{e.name} · {e.phone}</b>
                    <small>{e.email ? `${e.email} — ` : ""}{e.message}</small>
                    {e.created_at && <small className="admin-meta-time">Submitted {formatTimestamp(e.created_at)}</small>}
                  </span>
                  <button
                    type="button"
                    className="delete"
                    disabled={busy === `/admin/enquiries/${e.id}`}
                    aria-label={`Delete enquiry from ${e.name}`}
                    title="Delete enquiry"
                    onClick={() => remove(`/admin/enquiries/${e.id}`, "enquiry")}
                  >
                    <Trash2 size={18} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted admin-empty">No enquiries received yet.</p>}
        </section>

        <section className="admin-panel">
          <h2>Customer orders ({orders.length})</h2>
          {orders.length ? (
            <ul>
              {orders.map(order => {
                const detailsMeta = [
                  order.address && `Location: ${order.address}`,
                  order.quantity && `Quantity: ${order.quantity}`,
                  order.budget && `Budget: ${order.budget}`
                ].filter(Boolean).join(" · ");
                const statusLabel = ORDER_STATUS_LABELS[order.status] || String(order.status || "pending").replaceAll("_", " ");

                return editingOrder?.id === order.id ? (
                  <li key={order.id} className="order-edit">
                    <form className="admin-form" onSubmit={saveOrder}>
                      <div className="form-grid">
                        <label className="admin-field">
                          <span>Customer name</span>
                          <input required placeholder="Customer name" value={editingOrder.customer_name || ""} onChange={e => setEditingOrder({ ...editingOrder, customer_name: e.target.value })} />
                        </label>
                        <label className="admin-field">
                          <span>Phone</span>
                          <input required placeholder="Phone" value={editingOrder.phone || ""} onChange={e => setEditingOrder({ ...editingOrder, phone: e.target.value })} />
                        </label>
                      </div>
                      <div className="form-grid">
                        <label className="admin-field">
                          <span>Email</span>
                          <input type="email" placeholder="Email (optional)" value={editingOrder.email || ""} onChange={e => setEditingOrder({ ...editingOrder, email: e.target.value })} />
                        </label>
                        <label className="admin-field">
                          <span>Service</span>
                          <input required placeholder="Service" value={editingOrder.service_type || ""} onChange={e => setEditingOrder({ ...editingOrder, service_type: e.target.value })} />
                        </label>
                      </div>
                      <label className="admin-field">
                        <span>Address / project location</span>
                        <input placeholder="Address / project location" value={editingOrder.address || ""} onChange={e => setEditingOrder({ ...editingOrder, address: e.target.value })} />
                      </label>
                      <label className="admin-field">
                        <span>Order details</span>
                        <textarea required placeholder="Order details" value={editingOrder.order_details || ""} onChange={e => setEditingOrder({ ...editingOrder, order_details: e.target.value })} />
                      </label>
                      <div className="form-grid">
                        <label className="admin-field">
                          <span>Quantity / size</span>
                          <input placeholder="Quantity / size" value={editingOrder.quantity || ""} onChange={e => setEditingOrder({ ...editingOrder, quantity: e.target.value })} />
                        </label>
                        <label className="admin-field">
                          <span>Budget</span>
                          <input placeholder="Budget" value={editingOrder.budget || ""} onChange={e => setEditingOrder({ ...editingOrder, budget: e.target.value })} />
                        </label>
                      </div>
                      <label className="admin-field">
                        <span>Status</span>
                        <select value={editingOrder.status || "pending"} onChange={e => setEditingOrder({ ...editingOrder, status: e.target.value })}>
                          {ORDER_STATUSES.map(status => <option key={status} value={status}>{ORDER_STATUS_LABELS[status]}</option>)}
                        </select>
                      </label>
                      <label className="admin-field">
                        <span>Admin note</span>
                        <textarea placeholder="Internal notes about this order" value={editingOrder.admin_note || ""} onChange={e => setEditingOrder({ ...editingOrder, admin_note: e.target.value })} />
                      </label>
                      <div className="order-actions">
                        <button className="gold-btn" disabled={busy === `order-${order.id}`}>
                          {busy === `order-${order.id}` ? "Saving…" : "Save order"}
                        </button>
                        <button type="button" className="outline-btn" onClick={() => setEditingOrder(null)}>Cancel</button>
                      </div>
                    </form>
                  </li>
                ) : (
                  <li key={order.id} className="order-row">
                    <span className="admin-item-text">
                      <b>#{order.id} · {order.customer_name}</b>
                      <small>{[order.phone, order.email, order.service_type].filter(Boolean).join(" · ")}</small>
                      <small>{order.order_details}</small>
                      {detailsMeta && <small>{detailsMeta}</small>}
                      {order.admin_note && <small className="order-note">Note: {order.admin_note}</small>}
                      {order.created_at && <small className="admin-meta-time">Submitted {formatTimestamp(order.created_at)}</small>}
                    </span>
                    <div className="order-side">
                      <span className={`status status-${order.status}`}>{statusLabel}</span>
                      <div className="order-actions">
                        <button type="button" className="outline-btn" onClick={() => setEditingOrder({ ...order })} aria-label={`Edit order #${order.id}`}>
                          <Pencil size={15} /> Edit
                        </button>
                        <button
                          type="button"
                          className="delete"
                          disabled={busy === `/admin/orders/${order.id}`}
                          aria-label={`Delete order #${order.id}`}
                          title="Delete order"
                          onClick={() => remove(`/admin/orders/${order.id}`, `order #${order.id}`)}
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="muted admin-empty">No customer orders received yet.</p>}
        </section>
        </>
        )}

        <a className="admin-footer-link" href="/home">← View public website</a>
      </div>
    </main>
  );
}

function WelcomeLanding() {
  function exploreHomes() {
    window.history.pushState({}, "", "/home");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  return (
    <main className="welcome-page">
      <div className="welcome-bg" aria-hidden="true" />
      <div className="welcome-overlay" aria-hidden="true" />
      <header className="welcome-brand">
        <img src="/logo.png" alt="Sri Sai Laxmi Builders" />
      </header>
      <section className="welcome-content" aria-labelledby="welcome-title">
        <p className="welcome-kicker">Sri Sai Laxmi Builders</p>
        <h1 id="welcome-title">Building Dreams.<br /><em>Creating Legacies.</em></h1>
        <p className="welcome-quote">Your Dream Home Begins With a Vision.<br />We Turn That Vision Into Reality.</p>
        <button className="welcome-cta" type="button" onClick={exploreHomes}>
          <span>Explore Our Homes</span>
          <ArrowUpRight size={20} />
        </button>
      </section>
      <div className="welcome-scroll" aria-hidden="true"><span /></div>
    </main>
  );
}

export default function App() {
  const [pathname, setPathname] = useState(window.location.pathname.replace(/\/+$/, "") || "/");

  const navigate = useCallback((nextPath) => {
    const clean = (nextPath || "/").replace(/\/+$/, "") || "/";
    if (window.location.pathname !== clean) {
      window.history.pushState({}, "", clean);
    }
    setPathname(clean);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    function updateRoute() {
      setPathname(window.location.pathname.replace(/\/+$/, "") || "/");
      window.scrollTo(0, 0);
    }
    window.addEventListener("popstate", updateRoute);
    return () => window.removeEventListener("popstate", updateRoute);
  }, []);

  if (pathname === "/admin") return <Admin />;
  let view;
  if (pathname === "/" || pathname === "/welcome") {
    view = <WelcomeLanding />;
  } else if (pathname === "/materials") {
    view = <PublicSite page="materials" onNavigate={navigate} />;
  } else if (pathname.startsWith("/materials/")) {
    const slug = decodeURIComponent(pathname.slice("/materials/".length));
    view = <PublicSite page="material-detail" materialSlug={slug} onNavigate={navigate} />;
  } else if (pathname === "/services") {
    view = <PublicSite page="services" onNavigate={navigate} />;
  } else if (pathname.startsWith("/services/")) {
    const slug = decodeURIComponent(pathname.slice("/services/".length));
    view = <PublicSite page="service-detail" serviceSlug={slug} onNavigate={navigate} />;
  } else {
    const publicPages = ["home", "about", "projects", "orders", "contact", "map"];
    const page = publicPages.includes(pathname.slice(1)) ? pathname.slice(1) : "home";
    view = <PublicSite page={page} onNavigate={navigate} />;
  }
  return (
    <>
      {view}
      <ChatWidget onNavigate={navigate} />
    </>
  );
}
