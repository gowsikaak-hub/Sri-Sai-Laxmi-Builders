import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Pencil, Trash2, X, Layers, ArrowUpRight } from "lucide-react";
import { mediaUrl, request } from "./api";
import { materialMonogram } from "./MaterialsPublic";

const blankMaterial = { name: "", description: "", sort_order: "", image: null };
const blankBrand = { name: "", description: "", details: "", logo: null, images: [] };

export default function MaterialsAdmin({ onError, onSuccess }) {
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [selectedMaterialId, setSelectedMaterialId] = useState(null);

  const [newMaterial, setNewMaterial] = useState(blankMaterial);
  const [editingMaterial, setEditingMaterial] = useState(null);
  const [newMatPreview, setNewMatPreview] = useState("");
  const [editMatPreview, setEditMatPreview] = useState("");

  useEffect(() => {
    if (!newMaterial.image) {
      setNewMatPreview("");
      return;
    }
    const url = URL.createObjectURL(newMaterial.image);
    setNewMatPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [newMaterial.image]);

  useEffect(() => {
    if (!editingMaterial?.newImage) {
      setEditMatPreview("");
      return;
    }
    const url = URL.createObjectURL(editingMaterial.newImage);
    setEditMatPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [editingMaterial?.newImage]);

  const [newBrand, setNewBrand] = useState(blankBrand);
  const [editingBrand, setEditingBrand] = useState(null);
  const [newBrandLogoPreview, setNewBrandLogoPreview] = useState("");
  const [editBrandLogoPreview, setEditBrandLogoPreview] = useState("");

  useEffect(() => {
    if (!newBrand.logo) {
      setNewBrandLogoPreview("");
      return;
    }
    const url = URL.createObjectURL(newBrand.logo);
    setNewBrandLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [newBrand.logo]);

  useEffect(() => {
    if (!editingBrand?.newLogo) {
      setEditBrandLogoPreview("");
      return;
    }
    const url = URL.createObjectURL(editingBrand.newLogo);
    setEditBrandLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [editingBrand?.newLogo]);

  const newMatFileRef = useRef(null);
  const editMatFileRef = useRef(null);
  const newBrandLogoRef = useRef(null);
  const newBrandImagesRef = useRef(null);
  const editBrandLogoRef = useRef(null);
  const editBrandImagesRef = useRef(null);
  const brandsPanelRef = useRef(null);

  const loadMaterials = useCallback(async () => {
    const data = await request("/admin/materials");
    const list = Array.isArray(data) ? data : [];
    setMaterials(list);
    setSelectedMaterialId(prev => {
      if (prev && list.some(m => m.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadMaterials()
      .catch(err => {
        if (active) onError(err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadMaterials, onError]);

  const selectedMaterial = materials.find(m => m.id === selectedMaterialId) || null;
  const selectedBrands = selectedMaterial?.brands || [];

  async function handleAddMaterial(e) {
    e.preventDefault();
    setBusy("add-material");
    try {
      const body = new FormData();
      body.append("name", newMaterial.name);
      body.append("description", newMaterial.description);
      if (String(newMaterial.sort_order).trim() !== "") {
        body.append("sort_order", String(newMaterial.sort_order).trim());
      }
      if (newMaterial.image) body.append("image", newMaterial.image);
      const created = await request("/admin/materials", { method: "POST", body });
      setNewMaterial(blankMaterial);
      if (newMatFileRef.current) newMatFileRef.current.value = "";
      await loadMaterials();
      if (created?.id) setSelectedMaterialId(created.id);
      onSuccess("Material category added.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function handleUpdateMaterial(e) {
    e.preventDefault();
    if (!editingMaterial) return;
    setBusy(`edit-material-${editingMaterial.id}`);
    try {
      const body = new FormData();
      body.append("name", editingMaterial.name);
      body.append("description", editingMaterial.description || "");
      body.append("sort_order", String(editingMaterial.sort_order ?? 0));
      if (editingMaterial.remove_image) body.append("remove_image", "true");
      if (editingMaterial.newImage) body.append("image", editingMaterial.newImage);
      await request(`/admin/materials/${editingMaterial.id}`, { method: "PUT", body });
      setEditingMaterial(null);
      if (editMatFileRef.current) editMatFileRef.current.value = "";
      await loadMaterials();
      onSuccess("Material category updated.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function handleDeleteMaterial(material) {
    const brandCount = material.brands?.length || 0;
    const msg = brandCount
      ? `Delete "${material.name}" and its ${brandCount} ${brandCount === 1 ? "brand" : "brands"} (including all uploaded images)? This cannot be undone.`
      : `Delete material category "${material.name}"? This cannot be undone.`;
    if (!window.confirm(msg)) return;
    setBusy(`delete-material-${material.id}`);
    try {
      await request(`/admin/materials/${material.id}`, { method: "DELETE" });
      if (editingMaterial?.id === material.id) setEditingMaterial(null);
      if (editingBrand?.material_id === material.id) setEditingBrand(null);
      await loadMaterials();
      onSuccess(`Deleted "${material.name}".`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function handleAddBrand(e) {
    e.preventDefault();
    if (!selectedMaterial) return;
    setBusy("add-brand");
    try {
      const body = new FormData();
      body.append("name", newBrand.name);
      body.append("description", newBrand.description);
      body.append("details", newBrand.details);
      if (newBrand.logo) body.append("logo", newBrand.logo);
      for (const file of newBrand.images) body.append("images", file);
      await request(`/admin/materials/${selectedMaterial.id}/brands`, { method: "POST", body });
      setNewBrand(blankBrand);
      if (newBrandLogoRef.current) newBrandLogoRef.current.value = "";
      if (newBrandImagesRef.current) newBrandImagesRef.current.value = "";
      await loadMaterials();
      onSuccess(`Brand added under "${selectedMaterial.name}".`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function handleUpdateBrand(e) {
    e.preventDefault();
    if (!editingBrand) return;
    setBusy(`edit-brand-${editingBrand.id}`);
    try {
      const body = new FormData();
      body.append("name", editingBrand.name);
      body.append("description", editingBrand.description || "");
      body.append("details", editingBrand.details || "");
      if (editingBrand.remove_logo) body.append("remove_logo", "true");
      if (editingBrand.newLogo) body.append("logo", editingBrand.newLogo);
      for (const file of editingBrand.newImages || []) body.append("images", file);
      await request(`/admin/brands/${editingBrand.id}`, { method: "PUT", body });
      setEditingBrand(null);
      if (editBrandLogoRef.current) editBrandLogoRef.current.value = "";
      if (editBrandImagesRef.current) editBrandImagesRef.current.value = "";
      await loadMaterials();
      onSuccess("Brand details updated.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function handleDeleteBrand(brand) {
    if (!window.confirm(`Delete brand "${brand.name}" and its uploaded images? This cannot be undone.`)) return;
    setBusy(`delete-brand-${brand.id}`);
    try {
      await request(`/admin/brands/${brand.id}`, { method: "DELETE" });
      if (editingBrand?.id === brand.id) setEditingBrand(null);
      await loadMaterials();
      onSuccess(`Deleted brand "${brand.name}".`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  async function handleDeleteBrandImage(imageId) {
    if (!window.confirm("Remove this product image?")) return;
    setBusy(`delete-img-${imageId}`);
    try {
      await request(`/admin/brand-images/${imageId}`, { method: "DELETE" });
      await loadMaterials();
      setEditingBrand(prev => prev ? { ...prev, images: (prev.images || []).filter(i => i.id !== imageId) } : null);
      onSuccess("Product image removed.");
    } catch (err) {
      onError(err);
    } finally {
      setBusy("");
    }
  }

  function manageBrandsFor(material) {
    setSelectedMaterialId(material.id);
    setEditingBrand(null);
    setNewBrand(blankBrand);
    if (newBrandLogoRef.current) newBrandLogoRef.current.value = "";
    if (newBrandImagesRef.current) newBrandImagesRef.current.value = "";
    setTimeout(() => brandsPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  if (loading) {
    return (
      <section className="admin-panel">
        <p className="muted" role="status">Loading materials management…</p>
      </section>
    );
  }

  return (
    <div className="materials-admin-wrap">
      <section className="admin-panel">
        <div className="admin-panel-head-row">
          <h2>Material Categories ({materials.length})</h2>
          <a className="outline-btn" href="/materials" target="_blank" rel="noopener noreferrer">
            Preview public page <ArrowUpRight size={15} />
          </a>
        </div>

        <form onSubmit={handleAddMaterial} className="admin-form">
          <div className="form-grid">
            <label className="admin-field">
              <span>Material name</span>
              <input
                required
                placeholder="e.g. Roofing Sheets"
                value={newMaterial.name}
                onChange={e => setNewMaterial({ ...newMaterial, name: e.target.value })}
              />
            </label>
            <label className="admin-field">
              <span>Display order (optional)</span>
              <input
                type="number"
                min="0"
                max="9999"
                placeholder="Auto"
                value={newMaterial.sort_order}
                onChange={e => setNewMaterial({ ...newMaterial, sort_order: e.target.value })}
              />
            </label>
          </div>
          <label className="admin-field">
            <span>Description (optional)</span>
            <textarea
              placeholder="Short description shown on the material detail page"
              value={newMaterial.description}
              onChange={e => setNewMaterial({ ...newMaterial, description: e.target.value })}
            />
          </label>
          <label className="admin-field file-field">
            <span>Material circular image (optional)</span>
            <input
              ref={newMatFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e => setNewMaterial({ ...newMaterial, image: e.target.files?.[0] || null })}
            />
            <small className="file-meta">
              <span>{newMaterial.image ? `${newMaterial.image.name} selected` : "Square image recommended · JPEG, PNG or WebP up to 5 MB"}</span>
              {newMaterial.image && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => {
                    setNewMaterial({ ...newMaterial, image: null });
                    if (newMatFileRef.current) newMatFileRef.current.value = "";
                  }}
                >
                  Remove file
                </button>
              )}
            </small>
          </label>
          {newMatPreview && (
            <div className="material-admin-circle material-admin-preview-lg">
              <img src={newMatPreview} alt="New material preview" />
            </div>
          )}
          <div className="admin-form-actions">
            <button className="gold-btn" disabled={busy === "add-material"}>
              <Plus size={16} /> {busy === "add-material" ? "Adding…" : "Add material category"}
            </button>
          </div>
        </form>

        {materials.length ? (
          <ul className="materials-admin-list">
            {materials.map(material => (
              editingMaterial?.id === material.id ? (
                <li key={material.id} className="order-edit">
                  <form className="admin-form" onSubmit={handleUpdateMaterial}>
                    <div className="form-grid">
                      <label className="admin-field">
                        <span>Material name</span>
                        <input
                          required
                          value={editingMaterial.name || ""}
                          onChange={e => setEditingMaterial({ ...editingMaterial, name: e.target.value })}
                        />
                      </label>
                      <label className="admin-field">
                        <span>Display order</span>
                        <input
                          type="number"
                          min="0"
                          max="9999"
                          value={editingMaterial.sort_order ?? 0}
                          onChange={e => setEditingMaterial({ ...editingMaterial, sort_order: e.target.value })}
                        />
                      </label>
                    </div>
                    <label className="admin-field">
                      <span>Description (optional)</span>
                      <textarea
                        value={editingMaterial.description || ""}
                        onChange={e => setEditingMaterial({ ...editingMaterial, description: e.target.value })}
                      />
                    </label>
                    {(editMatPreview || (editingMaterial.image_url && !editingMaterial.remove_image)) && (
                      <div className="material-admin-circle material-admin-preview-lg">
                        <img
                          src={editMatPreview || mediaUrl(editingMaterial.image_url)}
                          alt={editingMaterial.name || "Material preview"}
                        />
                      </div>
                    )}
                    <label className="admin-field file-field">
                      <span>{editingMaterial.image_url ? "Replace material image" : "Upload material image"}</span>
                      <input
                        ref={editMatFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={e => setEditingMaterial({ ...editingMaterial, newImage: e.target.files?.[0] || null, remove_image: false })}
                      />
                      <small className="file-meta">
                        <span>{editingMaterial.newImage ? `${editingMaterial.newImage.name} selected` : "JPEG, PNG or WebP up to 5 MB"}</span>
                        {editingMaterial.image_url && !editingMaterial.newImage && (
                          <label className="inline-check">
                            <input
                              type="checkbox"
                              checked={Boolean(editingMaterial.remove_image)}
                              onChange={e => setEditingMaterial({ ...editingMaterial, remove_image: e.target.checked })}
                            />
                            Remove current image
                          </label>
                        )}
                      </small>
                    </label>
                    <div className="order-actions">
                      <button className="gold-btn" disabled={busy === `edit-material-${material.id}`}>
                        {busy === `edit-material-${material.id}` ? "Saving…" : "Save material"}
                      </button>
                      <button type="button" className="outline-btn" onClick={() => setEditingMaterial(null)}>Cancel</button>
                    </div>
                  </form>
                </li>
              ) : (
                <li
                  key={material.id}
                  className={`material-admin-row ${selectedMaterialId === material.id ? "is-selected" : ""}`}
                >
                  <span className="material-admin-item">
                    <span className="material-admin-circle">
                      {material.image_url ? (
                        <img src={mediaUrl(material.image_url)} alt={material.name} />
                      ) : (
                        <span>{materialMonogram(material.name)}</span>
                      )}
                    </span>
                    <span className="admin-item-text">
                      <b>{material.name}</b>
                      <small>
                        Order #{material.sort_order} · {material.brands?.length || 0} {(material.brands?.length || 0) === 1 ? "brand" : "brands"}
                        {!material.image_url ? " · No image uploaded" : ""}
                      </small>
                      {material.description && <small>{material.description}</small>}
                    </span>
                  </span>
                  <div className="order-actions">
                    <button
                      type="button"
                      className={`outline-btn ${selectedMaterialId === material.id ? "is-active-btn" : ""}`}
                      onClick={() => manageBrandsFor(material)}
                    >
                      <Layers size={15} /> Brands ({material.brands?.length || 0})
                    </button>
                    <button
                      type="button"
                      className="outline-btn"
                      onClick={() => setEditingMaterial({ ...material, newImage: null, remove_image: false })}
                      aria-label={`Edit material ${material.name}`}
                    >
                      <Pencil size={15} /> Edit
                    </button>
                    <button
                      type="button"
                      className="delete"
                      disabled={busy === `delete-material-${material.id}`}
                      onClick={() => handleDeleteMaterial(material)}
                      aria-label={`Delete material ${material.name}`}
                      title="Delete material"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </li>
              )
            ))}
          </ul>
        ) : (
          <p className="muted admin-empty">No material categories yet. Add one above to get started.</p>
        )}
      </section>

      <section className="admin-panel" ref={brandsPanelRef}>
        <div className="admin-panel-head-row">
          <h2>Manage Brands {selectedMaterial ? `— ${selectedMaterial.name}` : ""}</h2>
          {materials.length > 0 && (
            <label className="admin-inline-select">
              <span>Category</span>
              <select
                value={selectedMaterialId || ""}
                onChange={e => {
                  setSelectedMaterialId(Number(e.target.value));
                  setEditingBrand(null);
                  setNewBrand(blankBrand);
                  if (newBrandLogoRef.current) newBrandLogoRef.current.value = "";
                  if (newBrandImagesRef.current) newBrandImagesRef.current.value = "";
                }}
              >
                {materials.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.brands?.length || 0})</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {!selectedMaterial ? (
          <p className="muted">Add a material category above to start adding brands.</p>
        ) : (
          <>
            <form onSubmit={handleAddBrand} className="admin-form">
              <label className="admin-field">
                <span>Brand name</span>
                <input
                  required
                  placeholder={`e.g. brand available for ${selectedMaterial.name}`}
                  value={newBrand.name}
                  onChange={e => setNewBrand({ ...newBrand, name: e.target.value })}
                />
              </label>
              <label className="admin-field">
                <span>Description (optional)</span>
                <textarea
                  placeholder="Overview of this brand and its offerings"
                  value={newBrand.description}
                  onChange={e => setNewBrand({ ...newBrand, description: e.target.value })}
                />
              </label>
              <label className="admin-field">
                <span>Details &amp; specifications (optional)</span>
                <textarea
                  placeholder="Grades, sizes, finishes, warranty or application notes (one per line works well)"
                  value={newBrand.details}
                  onChange={e => setNewBrand({ ...newBrand, details: e.target.value })}
                />
              </label>
              <div className="form-grid">
                <label className="admin-field file-field">
                  <span>Brand logo (optional)</span>
                  <input
                    ref={newBrandLogoRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={e => setNewBrand({ ...newBrand, logo: e.target.files?.[0] || null })}
                  />
                  <small className="file-meta">
                    <span>{newBrand.logo ? `${newBrand.logo.name} selected` : "JPEG, PNG or WebP up to 5 MB"}</span>
                    {newBrand.logo && (
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => {
                          setNewBrand({ ...newBrand, logo: null });
                          if (newBrandLogoRef.current) newBrandLogoRef.current.value = "";
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </small>
                  {newBrandLogoPreview && (
                    <span className="brand-admin-logo brand-admin-logo-preview">
                      <img src={newBrandLogoPreview} alt="New brand logo preview" />
                    </span>
                  )}
                </label>
                <label className="admin-field file-field">
                  <span>Product images (optional, up to 10)</span>
                  <input
                    ref={newBrandImagesRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={e => setNewBrand({ ...newBrand, images: Array.from(e.target.files || []).slice(0, 10) })}
                  />
                  <small className="file-meta">
                    <span>
                      {newBrand.images.length
                        ? `${newBrand.images.length} ${newBrand.images.length === 1 ? "image" : "images"} selected`
                        : "Select one or multiple photos"}
                    </span>
                    {newBrand.images.length > 0 && (
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => {
                          setNewBrand({ ...newBrand, images: [] });
                          if (newBrandImagesRef.current) newBrandImagesRef.current.value = "";
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </small>
                </label>
              </div>
              <div className="admin-form-actions">
                <button className="gold-btn" disabled={busy === "add-brand"}>
                  <Plus size={16} /> {busy === "add-brand" ? "Uploading…" : `Add brand to ${selectedMaterial.name}`}
                </button>
              </div>
            </form>

            {selectedBrands.length ? (
              <ul className="brands-admin-list">
                {selectedBrands.map(brand => (
                  editingBrand?.id === brand.id ? (
                    <li key={brand.id} className="order-edit">
                      <form className="admin-form" onSubmit={handleUpdateBrand}>
                        <label className="admin-field">
                          <span>Brand name</span>
                          <input
                            required
                            value={editingBrand.name || ""}
                            onChange={e => setEditingBrand({ ...editingBrand, name: e.target.value })}
                          />
                        </label>
                        <label className="admin-field">
                          <span>Description (optional)</span>
                          <textarea
                            value={editingBrand.description || ""}
                            onChange={e => setEditingBrand({ ...editingBrand, description: e.target.value })}
                          />
                        </label>
                        <label className="admin-field">
                          <span>Details &amp; specifications (optional)</span>
                          <textarea
                            value={editingBrand.details || ""}
                            onChange={e => setEditingBrand({ ...editingBrand, details: e.target.value })}
                          />
                        </label>
                        <div className="form-grid">
                          <label className="admin-field file-field">
                            <span>{editingBrand.logo_url ? "Replace brand logo" : "Upload brand logo"}</span>
                            <input
                              ref={editBrandLogoRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={e => setEditingBrand({ ...editingBrand, newLogo: e.target.files?.[0] || null, remove_logo: false })}
                            />
                            <small className="file-meta">
                              <span>{editingBrand.newLogo ? `${editingBrand.newLogo.name} selected` : "JPEG, PNG or WebP up to 5 MB"}</span>
                              {editingBrand.logo_url && !editingBrand.newLogo && (
                                <label className="inline-check">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(editingBrand.remove_logo)}
                                    onChange={e => setEditingBrand({ ...editingBrand, remove_logo: e.target.checked })}
                                  />
                                  Remove logo
                                </label>
                              )}
                            </small>
                            {(editBrandLogoPreview || (editingBrand.logo_url && !editingBrand.remove_logo)) && (
                              <span className="brand-admin-logo brand-admin-logo-preview">
                                <img src={editBrandLogoPreview || mediaUrl(editingBrand.logo_url)} alt={editingBrand.name || "Brand logo preview"} />
                              </span>
                            )}
                          </label>
                          <label className="admin-field file-field">
                            <span>Add more product images (up to 10)</span>
                            <input
                              ref={editBrandImagesRef}
                              type="file"
                              multiple
                              accept="image/jpeg,image/png,image/webp"
                              onChange={e => setEditingBrand({ ...editingBrand, newImages: Array.from(e.target.files || []).slice(0, 10) })}
                            />
                            <small className="file-meta">
                              <span>
                                {editingBrand.newImages?.length
                                  ? `${editingBrand.newImages.length} new image(s) queued`
                                  : "Appends to existing gallery"}
                              </span>
                            </small>
                          </label>
                        </div>

                        {editingBrand.images?.length > 0 && (
                          <div className="admin-field">
                            <span>Existing product images</span>
                            <div className="admin-brand-thumb-grid">
                              {editingBrand.images.map(img => (
                                <div key={img.id} className="admin-brand-thumb-box">
                                  <img src={mediaUrl(img.image_url)} alt="" />
                                  <button
                                    type="button"
                                    className="thumb-remove-btn"
                                    disabled={busy === `delete-img-${img.id}`}
                                    aria-label="Remove product image"
                                    onClick={() => handleDeleteBrandImage(img.id)}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="order-actions">
                          <button className="gold-btn" disabled={busy === `edit-brand-${brand.id}`}>
                            {busy === `edit-brand-${brand.id}` ? "Saving…" : "Save brand"}
                          </button>
                          <button type="button" className="outline-btn" onClick={() => setEditingBrand(null)}>Cancel</button>
                        </div>
                      </form>
                    </li>
                  ) : (
                    <li key={brand.id} className="order-row">
                      <div className="brand-admin-summary">
                        <span className="brand-admin-logo">
                          {brand.logo_url ? (
                            <img src={mediaUrl(brand.logo_url)} alt={`${brand.name} logo`} />
                          ) : (
                            <span>{materialMonogram(brand.name)}</span>
                          )}
                        </span>
                        <span className="admin-item-text">
                          <b>{brand.name}</b>
                          {brand.description && <small>{brand.description}</small>}
                          {brand.details && <small className="brand-admin-details">{brand.details}</small>}
                          {brand.images?.length > 0 && (
                            <div className="admin-brand-thumb-grid">
                              {brand.images.map(img => (
                                <div key={img.id} className="admin-brand-thumb-box">
                                  <img src={mediaUrl(img.image_url)} alt={`${brand.name} product`} />
                                  <button
                                    type="button"
                                    className="thumb-remove-btn"
                                    disabled={busy === `delete-img-${img.id}`}
                                    aria-label={`Remove image from ${brand.name}`}
                                    onClick={() => handleDeleteBrandImage(img.id)}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </span>
                      </div>
                      <div className="order-actions">
                        <button
                          type="button"
                          className="outline-btn"
                          onClick={() => setEditingBrand({ ...brand, newLogo: null, newImages: [], remove_logo: false })}
                          aria-label={`Edit brand ${brand.name}`}
                        >
                          <Pencil size={15} /> Edit
                        </button>
                        <button
                          type="button"
                          className="delete"
                          disabled={busy === `delete-brand-${brand.id}`}
                          onClick={() => handleDeleteBrand(brand)}
                          aria-label={`Delete brand ${brand.name}`}
                          title="Delete brand"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </li>
                  )
                ))}
              </ul>
            ) : (
              <p className="muted admin-empty">No brands added under {selectedMaterial.name} yet.</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
