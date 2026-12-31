import dotenv from "dotenv";
import Database from "better-sqlite3";
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Admin, Company, Service, Project, Enquiry, Order,
  Material, MaterialBrand, MaterialBrandImage, ReviewSettings, Review,
  ensureCounterAtLeast
} from "./models.js";
import { isCloudinaryConfigured, uploadImageToCloud } from "./cloudinary.js";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlitePath = path.join(__dirname, "data.sqlite");
const uploadsDir = path.join(__dirname, "uploads");
const frontendPublicDir = path.resolve(__dirname, "..", "frontend", "public");

if (!process.env.MONGODB_URI) {
  console.error("Set MONGODB_URI in backend/.env first.");
  process.exit(1);
}

const cloudUrlCache = new Map();
async function resolveAndUploadAsset(url, folder) {
  if (!url || typeof url !== "string") return "";
  if (url.startsWith("https://res.cloudinary.com/") || url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  if (!isCloudinaryConfigured()) return url;
  if (cloudUrlCache.has(url)) return cloudUrlCache.get(url);

  let localPath = null;
  if (url.startsWith("/uploads/")) {
    localPath = path.join(uploadsDir, path.basename(url));
  } else if (url.startsWith("/")) {
    localPath = path.join(frontendPublicDir, url.slice(1));
  }
  if (!localPath || !fs.existsSync(localPath)) return url;

  const cloudUrl = await uploadImageToCloud(localPath, folder, { deleteLocal: false });
  if (cloudUrl) {
    cloudUrlCache.set(url, cloudUrl);
    console.log(`  Uploaded ${url} -> ${cloudUrl}`);
    return cloudUrl;
  }
  return url;
}

await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
console.log("Connected to MongoDB:", mongoose.connection.name);
console.log("Cloudinary uploads enabled:", isCloudinaryConfigured());

const sqlite = new Database(sqlitePath, { readonly: true });

// 1. Admins
const admins = sqlite.prepare("SELECT * FROM admins").all();
for (const row of admins) {
  await Admin.updateOne({ id: row.id }, { $set: row }, { upsert: true });
}
if (admins.length) await ensureCounterAtLeast("admins", Math.max(...admins.map(r => r.id)));
console.log(`Migrated admins: ${admins.length}`);

// 2. Company
const company = sqlite.prepare("SELECT * FROM company WHERE id=1").get();
if (company) {
  await Company.updateOne({ id: 1 }, { $set: company }, { upsert: true });
  console.log("Migrated company profile");
}

// 3. Services
const services = sqlite.prepare("SELECT * FROM services").all();
for (const row of services) {
  const image_url = await resolveAndUploadAsset(row.image_url, "sri-sai-laxmi/services");
  let rel = [];
  try { rel = JSON.parse(row.related_material_slugs || "[]"); } catch { rel = []; }
  await Service.updateOne(
    { id: row.id },
    { $set: { ...row, image_url, related_material_slugs: Array.isArray(rel) ? rel : [] } },
    { upsert: true }
  );
}
if (services.length) await ensureCounterAtLeast("services", Math.max(...services.map(r => r.id)));
console.log(`Migrated services: ${services.length}`);

// 4. Projects
const projects = sqlite.prepare("SELECT * FROM projects").all();
for (const row of projects) {
  const image_url = await resolveAndUploadAsset(row.image_url, "sri-sai-laxmi/projects");
  await Project.updateOne({ id: row.id }, { $set: { ...row, image_url } }, { upsert: true });
}
if (projects.length) await ensureCounterAtLeast("projects", Math.max(...projects.map(r => r.id)));
console.log(`Migrated projects: ${projects.length}`);

// 5. Enquiries
const enquiries = sqlite.prepare("SELECT * FROM enquiries").all();
for (const row of enquiries) {
  await Enquiry.updateOne({ id: row.id }, { $set: row }, { upsert: true });
}
if (enquiries.length) await ensureCounterAtLeast("enquiries", Math.max(...enquiries.map(r => r.id)));
console.log(`Migrated enquiries: ${enquiries.length}`);

// 6. Orders
const orders = sqlite.prepare("SELECT * FROM orders").all();
for (const row of orders) {
  await Order.updateOne({ id: row.id }, { $set: row }, { upsert: true });
}
if (orders.length) await ensureCounterAtLeast("orders", Math.max(...orders.map(r => r.id)));
console.log(`Migrated orders: ${orders.length}`);

// 7. Materials
const materials = sqlite.prepare("SELECT * FROM materials").all();
for (const row of materials) {
  const image_url = await resolveAndUploadAsset(row.image_url, "sri-sai-laxmi/materials");
  await Material.updateOne({ id: row.id }, { $set: { ...row, image_url } }, { upsert: true });
}
if (materials.length) await ensureCounterAtLeast("materials", Math.max(...materials.map(r => r.id)));
console.log(`Migrated materials: ${materials.length}`);

// 8. Material Brands
const brands = sqlite.prepare("SELECT * FROM material_brands").all();
for (const row of brands) {
  const logo_url = await resolveAndUploadAsset(row.logo_url, "sri-sai-laxmi/brands");
  await MaterialBrand.updateOne({ id: row.id }, { $set: { ...row, logo_url } }, { upsert: true });
}
if (brands.length) await ensureCounterAtLeast("material_brands", Math.max(...brands.map(r => r.id)));
console.log(`Migrated material_brands: ${brands.length}`);

// 9. Material Brand Images
const brandImages = sqlite.prepare("SELECT * FROM material_brand_images").all();
for (const row of brandImages) {
  const image_url = await resolveAndUploadAsset(row.image_url, "sri-sai-laxmi/brand-products");
  await MaterialBrandImage.updateOne({ id: row.id }, { $set: { ...row, image_url } }, { upsert: true });
}
if (brandImages.length) await ensureCounterAtLeast("material_brand_images", Math.max(...brandImages.map(r => r.id)));
console.log(`Migrated material_brand_images: ${brandImages.length}`);

// 10. Review Settings & Reviews
const rs = sqlite.prepare("SELECT * FROM review_settings WHERE id=1").get();
if (rs) {
  await ReviewSettings.updateOne({ id: 1 }, { $set: rs }, { upsert: true });
  console.log("Migrated review_settings");
}
const reviews = sqlite.prepare("SELECT * FROM reviews").all();
for (const row of reviews) {
  await Review.updateOne({ id: row.id }, { $set: row }, { upsert: true });
}
if (reviews.length) await ensureCounterAtLeast("reviews", Math.max(...reviews.map(r => r.id)));
console.log(`Migrated reviews: ${reviews.length}`);

sqlite.close();
await mongoose.disconnect();
console.log("MIGRATION COMPLETE!");
