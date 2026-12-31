import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
dotenv.config();

const db = new Database("data.sqlite");
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS company (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  phone1 TEXT NOT NULL,
  phone2 TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL,
  additional_address TEXT NOT NULL,
  tagline TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL DEFAULT '',
  related_material_slugs TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  service_type TEXT NOT NULL,
  order_details TEXT NOT NULL,
  quantity TEXT NOT NULL DEFAULT '',
  budget TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','in_progress','completed','cancelled')),
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS material_brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS material_brand_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  image_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (brand_id) REFERENCES material_brands(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS review_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  google_rating REAL,
  total_review_count INTEGER,
  google_reviews_url TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Google',
  review_date TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

const reviewSettingsRow = db.prepare("SELECT id FROM review_settings WHERE id = 1").get();
if (!reviewSettingsRow) {
  db.prepare(
    "INSERT INTO review_settings (id, google_rating, total_review_count, google_reviews_url) VALUES (1, NULL, NULL, '')"
  ).run();
}

const defaultMaterialCategories = [
  { name: "Quality Cement", slug: "quality-cement" },
  { name: "Steel", slug: "steel" },
  { name: "Sand", slug: "sand" },
  { name: "Electrical", slug: "electrical" },
  { name: "PVC", slug: "pvc" },
  { name: "UPVC", slug: "upvc" },
  { name: "Main Door", slug: "doors" },
  { name: "WPC", slug: "wpc" },
  { name: "Tiles", slug: "tiles" },
  { name: "Painting", slug: "paint" },
  { name: "SS Steel", slug: "ss-steel" },
  { name: "Full Interior Work", slug: "full-interior-work" },
  { name: "Sanitary", slug: "sanitary" }
];

function makeMaterialSlug(name) {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "material";
}

const serviceColumns = db.prepare("PRAGMA table_info(services)").all();
if (!serviceColumns.some(col => col.name === "image_url")) {
  db.exec("ALTER TABLE services ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
}
if (!serviceColumns.some(col => col.name === "slug")) {
  db.exec("ALTER TABLE services ADD COLUMN slug TEXT NOT NULL DEFAULT ''");
}
if (!serviceColumns.some(col => col.name === "related_material_slugs")) {
  db.exec("ALTER TABLE services ADD COLUMN related_material_slugs TEXT NOT NULL DEFAULT '[]'");
}
db.prepare("UPDATE services SET description = '' WHERE description != ''").run();

const materialCount = db.prepare("SELECT COUNT(*) AS count FROM materials").get().count;
if (materialCount === 0) {
  const insertMaterial = db.prepare(
    "INSERT INTO materials (name, slug, description, image_url, sort_order) VALUES (?, ?, '', ?, ?)"
  );
  const seedMaterials = db.transaction(() => {
    defaultMaterialCategories.forEach((cat, idx) => {
      insertMaterial.run(cat.name, cat.slug, `/materials/${cat.slug}.jpg`, idx + 1);
    });
  });
  seedMaterials();
} else {
  const setDefaultMaterialImage = db.prepare(
    "UPDATE materials SET image_url=? WHERE slug=? AND (image_url IS NULL OR image_url = '' OR image_url = ?)"
  );
  const backfillMaterialImages = db.transaction(() => {
    defaultMaterialCategories.forEach((cat) => {
      setDefaultMaterialImage.run(`/materials/${cat.slug}.jpg`, cat.slug, `/materials/${cat.slug}.png`);
    });
  });
  backfillMaterialImages();
}

const defaultMaterialUpdates = [
  { slug: "doors", oldName: "Doors", name: "Main Door", description: "Teak wood with wooden frame and flush laminated shutters." },
  { slug: "paint", oldName: "Paint", name: "Painting", description: "Full putty work, Asian Paints with premium emulsion." },
  { slug: "steel", oldName: "Steel", name: "Steel", description: "ISI-branded Jindal 304." },
  { slug: "sand", oldName: "Sand", name: "Sand", description: "M-Sand and River Sand for construction." },
  { slug: "wpc", oldName: "WPC", name: "WPC", description: "WPC toilet doors." },
  { slug: "full-interior-work", oldName: "Full Interior Work", name: "Full Interior Work", description: "Full interior work as per customer satisfaction." }
];

const defaultMaterialBrands = {
  sand: [
    {
      name: "M-Sand",
      logo_url: "",
      description: "Manufactured sand (M-Sand) for concrete and construction work.",
      details: "Type: Manufactured Sand (M-Sand)",
      product_images: ["/materials/m-sand.jpg"]
    },
    {
      name: "River Sand",
      logo_url: "",
      description: "Natural river sand for plastering, masonry, and construction work.",
      details: "Type: Natural River Sand",
      product_images: ["/materials/sand.jpg"]
    }
  ],
  electrical: [
    { name: "Havells", logo_url: "/brands/havells.svg" },
    { name: "Finolex", logo_url: "/brands/finolex.svg" },
    { name: "Orbit", logo_url: "/brands/orbit.png" },
    { name: "Polycab", logo_url: "/brands/polycab.jpg" }
  ],
  sanitary: [
    { name: "Parryware", logo_url: "/brands/parryware.png" },
    { name: "Jaquar", logo_url: "/brands/jaquar.png" },
    { name: "Hindware", logo_url: "/brands/hindware.png" }
  ],
  pvc: [
    { name: "Ashirvad", logo_url: "/brands/ashirvad.webp" },
    { name: "Finolex", logo_url: "/brands/finolex.svg" },
    { name: "Astral", logo_url: "/brands/astral.png" }
  ],
  upvc: [
    { name: "Finesta", logo_url: "/brands/finesta.svg" },
    { name: "Fortune", logo_url: "/brands/fortune.svg" }
  ],
  tiles: [
    { name: "Kajaria", logo_url: "/brands/kajaria.svg" },
    { name: "Somany", logo_url: "/brands/somany.svg" },
    { name: "Orient", logo_url: "/brands/orient.svg" }
  ],
  doors: [
    {
      name: "Teak Wood Main Door",
      logo_url: "",
      description: "Teak wood main door with wooden frame and flush laminated shutters.",
      details: "Material: Teak wood\nFrame: Wooden frame\nShutters: Flush laminated shutters",
      product_images: ["/materials/doors.jpg"]
    }
  ],
  paint: [
    {
      name: "Asian Paints",
      logo_url: "/brands/asian-paints.svg",
      description: "Full putty work, Asian Paints with premium emulsion.",
      details: "Full putty work\nPremium emulsion finish",
      product_images: ["/materials/paint.jpg"]
    }
  ],
  steel: [
    {
      name: "Jindal 304 (ISI Branded)",
      logo_url: "/brands/jindal-304.png",
      description: "ISI-branded Jindal 304.",
      details: "Grade: Jindal 304\nCertification: ISI branded",
      product_images: ["/materials/steel.jpg"]
    }
  ],
  "ss-steel": [
    {
      name: "Jindal 304",
      logo_url: "/brands/jindal-304.png",
      description: "ISI-branded Jindal 304.",
      details: "Grade: Jindal 304\nCertification: ISI branded",
      product_images: ["/materials/ss-steel.jpg"]
    }
  ],
  wpc: [
    {
      name: "WPC Toilet Doors",
      logo_url: "",
      description: "WPC toilet doors.",
      details: "Application: Toilet doors\nMaterial: Wood Plastic Composite (WPC)",
      product_images: ["/materials/wpc.jpg"]
    }
  ],
  "full-interior-work": [
    {
      name: "Full Interior Work",
      logo_url: "",
      description: "Full interior work as per customer satisfaction.",
      details: "Customized as per customer satisfaction.",
      product_images: ["/materials/full-interior-work.jpg"]
    }
  ],
  "quality-cement": [
    { name: "UltraTech", logo_url: "/brands/ultratech.svg" },
    { name: "Ramco Supergrade", logo_url: "/brands/ramco-supergrade.jpg" },
    { name: "Dalmia", logo_url: "/brands/dalmia.svg" },
    { name: "Zuari", logo_url: "/brands/zuari.png" }
  ]
};

const findMaterialBySlug = db.prepare("SELECT id, name, description FROM materials WHERE slug=?");
const renameMaterialIfDefault = db.prepare(
  "UPDATE materials SET name=? WHERE id=? AND name=?"
);
const setMaterialDescIfEmpty = db.prepare(
  "UPDATE materials SET description=? WHERE id=? AND (description IS NULL OR description = '')"
);
const removeAnchorFromElectrical = db.prepare(
  "DELETE FROM material_brands WHERE material_id=? AND LOWER(TRIM(name)) LIKE '%anchor%'"
);
const findBrandByName = db.prepare(
  "SELECT id, logo_url, description, details FROM material_brands WHERE material_id=? AND LOWER(TRIM(name))=LOWER(TRIM(?))"
);
const insertBrand = db.prepare(
  "INSERT INTO material_brands (material_id, name, description, details, logo_url) VALUES (?, ?, ?, ?, ?)"
);
const backfillBrandLogo = db.prepare(
  "UPDATE material_brands SET logo_url=? WHERE id=? AND (logo_url IS NULL OR logo_url = '')"
);
const backfillBrandDesc = db.prepare(
  "UPDATE material_brands SET description=? WHERE id=? AND (description IS NULL OR description = '')"
);
const backfillBrandDetails = db.prepare(
  "UPDATE material_brands SET details=? WHERE id=? AND (details IS NULL OR details = '')"
);
const countBrandImages = db.prepare(
  "SELECT COUNT(*) AS count FROM material_brand_images WHERE brand_id=?"
);
const insertBrandImage = db.prepare(
  "INSERT INTO material_brand_images (brand_id, image_url, sort_order) VALUES (?, ?, ?)"
);

const syncBrands = db.transaction(() => {
  for (const upd of defaultMaterialUpdates) {
    const mat = findMaterialBySlug.get(upd.slug);
    if (!mat) continue;
    if (upd.oldName && upd.name !== upd.oldName) {
      renameMaterialIfDefault.run(upd.name, mat.id, upd.oldName);
    }
    if (upd.description) {
      setMaterialDescIfEmpty.run(upd.description, mat.id);
    }
  }

  const electrical = findMaterialBySlug.get("electrical");
  if (electrical) removeAnchorFromElectrical.run(electrical.id);

  for (const [slug, brands] of Object.entries(defaultMaterialBrands)) {
    const material = findMaterialBySlug.get(slug);
    if (!material) continue;
    for (const brand of brands) {
      const existing = findBrandByName.get(material.id, brand.name);
      let brandId;
      if (!existing) {
        const res = insertBrand.run(
          material.id,
          brand.name,
          brand.description || "",
          brand.details || "",
          brand.logo_url || ""
        );
        brandId = res.lastInsertRowid;
      } else {
        brandId = existing.id;
        if (brand.logo_url && !existing.logo_url) {
          backfillBrandLogo.run(brand.logo_url, brandId);
        }
        if (brand.description && !existing.description) {
          backfillBrandDesc.run(brand.description, brandId);
        }
        if (brand.details && !existing.details) {
          backfillBrandDetails.run(brand.details, brandId);
        }
      }
      if (brand.product_images?.length) {
        const imgCount = countBrandImages.get(brandId).count;
        if (imgCount === 0) {
          brand.product_images.forEach((imgUrl, idx) => {
            insertBrandImage.run(brandId, imgUrl, idx + 1);
          });
        }
      }
    }
  }
});
syncBrands();

const defaultServices = [
  {
    title: "Civil Contract",
    slug: "civil-contract",
    image_url: "/services/civil-contract.jpg",
    related_material_slugs: ["quality-cement", "steel", "sand", "doors", "wpc", "tiles", "upvc", "ss-steel"]
  },
  {
    title: "Painting Work",
    slug: "painting-work",
    image_url: "/services/painting-work.jpg",
    related_material_slugs: ["paint"]
  },
  {
    title: "Electrical Work",
    slug: "electrical-work",
    image_url: "/services/electrical-work.jpg",
    related_material_slugs: ["electrical"]
  },
  {
    title: "Interior Work",
    slug: "interior-work",
    image_url: "/services/interior-work.jpg",
    related_material_slugs: ["full-interior-work", "doors", "tiles", "paint", "wpc", "upvc"]
  },
  {
    title: "Plumbing Work",
    slug: "plumbing-work",
    image_url: "/services/plumbing-work.jpg",
    related_material_slugs: ["pvc", "sanitary", "ss-steel"]
  }
];

const findServiceBySlugOrTitle = db.prepare(
  "SELECT id, image_url, slug, related_material_slugs FROM services WHERE slug=? OR LOWER(TRIM(title))=LOWER(TRIM(?))"
);
const insertDefaultService = db.prepare(
  "INSERT INTO services (title, description, image_url, slug, related_material_slugs) VALUES (?, '', ?, ?, ?)"
);
const updateDefaultServiceMeta = db.prepare(
  "UPDATE services SET slug=?, image_url=CASE WHEN image_url IS NULL OR image_url='' OR image_url LIKE '/materials/%' THEN ? ELSE image_url END, related_material_slugs=CASE WHEN related_material_slugs IS NULL OR related_material_slugs='' OR related_material_slugs='[]' THEN ? ELSE related_material_slugs END WHERE id=?"
);

const syncDefaultServices = db.transaction(() => {
  for (const svc of defaultServices) {
    const existing = findServiceBySlugOrTitle.get(svc.slug, svc.title);
    const relJson = JSON.stringify(svc.related_material_slugs);
    if (!existing) {
      insertDefaultService.run(svc.title, svc.image_url, svc.slug, relJson);
    } else {
      updateDefaultServiceMeta.run(svc.slug, svc.image_url, relJson, existing.id);
    }
  }
  const missingSlugs = db.prepare("SELECT id, title FROM services WHERE slug IS NULL OR slug=''").all();
  const setSlug = db.prepare("UPDATE services SET slug=? WHERE id=?");
  for (const row of missingSlugs) {
    setSlug.run(`${makeMaterialSlug(row.title)}-${row.id}`, row.id);
  }
});
syncDefaultServices();

const company = db.prepare("SELECT id FROM company WHERE id = 1").get();
if (!company) {
  db.prepare(`INSERT INTO company
    (id,name,short_name,phone1,phone2,email,address,additional_address,tagline)
    VALUES (1,?,?,?,?,?,?,?,?)`).run(
      "Sri Sai Laxmi Builders",
      "SSL",
      "73586 16066",
      "98403 16066",
      "srisailaxmi10@gmail.com",
      "Opp. DGQA Kendriya Vidyalaya.",
      "",
      "Building your dreams."
    );
}

const existingCompany = db.prepare("SELECT phone1,phone2,email,address FROM company WHERE id=1").get();
if (
  existingCompany &&
  existingCompany.phone1 === "95000 23111" &&
  existingCompany.phone2 === "95433 06600" &&
  existingCompany.email === "srisailaxmi101@gmail.com"
) {
  db.prepare("UPDATE company SET phone1=?, phone2=?, email=?, address=?, additional_address='' WHERE id=1")
    .run("73586 16066", "98403 16066", "srisailaxmi10@gmail.com", "Opp. DGQA Kendriya Vidyalaya.");
}

if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
  const existing = db.prepare("SELECT id FROM admins WHERE username = ?").get(process.env.ADMIN_USERNAME);
  if (!existing) {
    const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12);
    db.prepare("INSERT INTO admins (username,password_hash) VALUES (?,?)")
      .run(process.env.ADMIN_USERNAME, hash);
    console.log("Initial admin account created from environment settings.");
  } else {
    console.log("Admin account already exists. Change password using a future password-management feature.");
  }
} else {
  console.warn("ADMIN_USERNAME / ADMIN_PASSWORD not set. Admin login will not be available.");
}

export default db;
