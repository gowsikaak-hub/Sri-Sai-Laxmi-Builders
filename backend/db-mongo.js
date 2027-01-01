import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {
  Admin, Company, Service, Material, MaterialBrand,
  MaterialBrandImage, ReviewSettings, getNextId, ensureCounterAtLeast, nowIso
} from "./models.js";

export async function connectMongo(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error("MONGODB_URI is not set in backend/.env");
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  return mongoose.connection;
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

const defaultMaterialBrands = {
  sand: [
    { name: "M-Sand", logo_url: "", description: "Manufactured sand (M-Sand) for concrete and construction work.", details: "Type: Manufactured Sand (M-Sand)", product_images: ["/materials/m-sand.jpg"] },
    { name: "River Sand", logo_url: "", description: "Natural river sand for plastering, masonry, and construction work.", details: "Type: Natural River Sand", product_images: ["/materials/sand.jpg"] }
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
    { name: "Teak Wood Main Door", logo_url: "", description: "Teak wood main door with wooden frame and flush laminated shutters.", details: "Material: Teak wood\nFrame: Wooden frame\nShutters: Flush laminated shutters", product_images: ["/materials/doors.jpg"] }
  ],
  paint: [
    { name: "Asian Paints", logo_url: "/brands/asian-paints.svg", description: "Full putty work, Asian Paints with premium emulsion.", details: "Full putty work\nPremium emulsion finish", product_images: ["/materials/paint.jpg"] }
  ],
  steel: [
    { name: "Jindal 304 (ISI Branded)", logo_url: "/brands/jindal-304.png", description: "ISI-branded Jindal 304.", details: "Grade: Jindal 304\nCertification: ISI branded", product_images: ["/materials/steel.jpg"] }
  ],
  "ss-steel": [
    { name: "Jindal 304", logo_url: "/brands/jindal-304.png", description: "ISI-branded Jindal 304.", details: "Grade: Jindal 304\nCertification: ISI branded", product_images: ["/materials/ss-steel.jpg"] }
  ],
  wpc: [
    { name: "WPC Toilet Doors", logo_url: "", description: "WPC toilet doors.", details: "Application: Toilet doors\nMaterial: Wood Plastic Composite (WPC)", product_images: ["/materials/wpc.jpg"] }
  ],
  "full-interior-work": [
    { name: "Full Interior Work", logo_url: "", description: "Full interior work as per customer satisfaction.", details: "Customized as per customer satisfaction.", product_images: ["/materials/full-interior-work.jpg"] }
  ],
  "quality-cement": [
    { name: "UltraTech", logo_url: "/brands/ultratech.svg" },
    { name: "Ramco Supergrade", logo_url: "/brands/ramco-supergrade.jpg" },
    { name: "Dalmia", logo_url: "/brands/dalmia.svg" },
    { name: "Zuari", logo_url: "/brands/zuari.png" }
  ]
};

const defaultServices = [
  { title: "Civil Contract", slug: "civil-contract", image_url: "/services/civil-contract.jpg", related_material_slugs: ["quality-cement", "steel", "sand", "doors", "wpc", "tiles", "upvc", "ss-steel"] },
  { title: "Painting Work", slug: "painting-work", image_url: "/services/painting-work.jpg", related_material_slugs: ["paint"] },
  { title: "Electrical Work", slug: "electrical-work", image_url: "/services/electrical-work.jpg", related_material_slugs: ["electrical"] },
  { title: "Interior Work", slug: "interior-work", image_url: "/services/interior-work.jpg", related_material_slugs: ["full-interior-work", "doors", "tiles", "paint", "wpc", "upvc"] },
  { title: "Plumbing Work", slug: "plumbing-work", image_url: "/services/plumbing-work.jpg", related_material_slugs: ["pvc", "sanitary", "ss-steel"] }
];

export async function seedMongoDefaults() {
  const companyExists = await Company.findOne({ id: 1 });
  if (!companyExists) {
    await Company.create({
      id: 1,
      name: "Sri Sai Laxmi Builders",
      short_name: "SSL",
      phone1: "73586 16066",
      phone2: "98403 16066",
      email: "srisailaxmi10@gmail.com",
      address: "Opp. DGQA Kendriya Vidyalaya.",
      additional_address: "",
      tagline: "Building your dreams.",
      rate_per_sqft: 2600
    });
  } else {
    await Company.updateOne(
      { id: 1, $or: [{ rate_per_sqft: { $exists: false } }, { rate_per_sqft: null }] },
      { $set: { rate_per_sqft: 2600 } }
    );
  }

  const rsExists = await ReviewSettings.findOne({ id: 1 });
  if (!rsExists) {
    await ReviewSettings.create({ id: 1, google_rating: null, total_review_count: null, google_reviews_url: "" });
  }

  if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
    const existingAdmin = await Admin.findOne({ username: process.env.ADMIN_USERNAME });
    if (!existingAdmin) {
      const id = await getNextId("admins");
      await Admin.create({
        id,
        username: process.env.ADMIN_USERNAME,
        password_hash: bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12)
      });
    }
  }

  const matCount = await Material.countDocuments();
  if (matCount === 0) {
    for (let i = 0; i < defaultMaterialCategories.length; i++) {
      const cat = defaultMaterialCategories[i];
      const id = await getNextId("materials");
      const ts = nowIso();
      await Material.create({
        id,
        name: cat.name,
        slug: cat.slug,
        description: "",
        image_url: `/materials/${cat.slug}.jpg`,
        sort_order: i + 1,
        created_at: ts,
        updated_at: ts
      });
    }
  }

  const elec = await Material.findOne({ slug: "electrical" });
  if (elec) {
    await MaterialBrand.deleteMany({ material_id: elec.id, name: /anchor/i });
  }

  for (const [slug, brands] of Object.entries(defaultMaterialBrands)) {
    const mat = await Material.findOne({ slug });
    if (!mat) continue;
    for (const b of brands) {
      let doc = await MaterialBrand.findOne({
        material_id: mat.id,
        name: new RegExp(`^${b.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i")
      });
      if (!doc) {
        const id = await getNextId("material_brands");
        const ts = nowIso();
        doc = await MaterialBrand.create({
          id,
          material_id: mat.id,
          name: b.name,
          description: b.description || "",
          details: b.details || "",
          logo_url: b.logo_url || "",
          created_at: ts,
          updated_at: ts
        });
      }
      if (b.product_images?.length) {
        const imgCount = await MaterialBrandImage.countDocuments({ brand_id: doc.id });
        if (imgCount === 0) {
          for (let i = 0; i < b.product_images.length; i++) {
            const imgId = await getNextId("material_brand_images");
            await MaterialBrandImage.create({
              id: imgId,
              brand_id: doc.id,
              image_url: b.product_images[i],
              sort_order: i + 1,
              created_at: nowIso()
            });
          }
        }
      }
    }
  }

  for (const svc of defaultServices) {
    const existing = await Service.findOne({
      $or: [{ slug: svc.slug }, { title: new RegExp(`^${svc.title}$`, "i") }]
    });
    if (!existing) {
      const id = await getNextId("services");
      await Service.create({ id, description: "", ...svc });
    }
  }

  for (const [name, Model] of [
    ["admins", Admin],
    ["services", Service],
    ["materials", Material],
    ["material_brands", MaterialBrand],
    ["material_brand_images", MaterialBrandImage]
  ]) {
    const last = await Model.findOne().sort({ id: -1 }).select("id");
    if (last) await ensureCounterAtLeast(name, last.id);
  }
}
