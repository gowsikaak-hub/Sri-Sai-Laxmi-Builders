import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { connectMongo, seedMongoDefaults } from "./db-mongo.js";
import {
  Admin, Company, Service, Project, Enquiry, Order,
  Material, MaterialBrand, MaterialBrandImage, ReviewSettings, Review,
  getNextId, nowIso
} from "./models.js";
import { isCloudinaryConfigured, uploadImageToCloud, deleteCloudImage } from "./cloudinary.js";
import { requireAdmin } from "./auth.js";
import { isMailerConfigured, sendEnquiryNotification, sendOrderNotification } from "./mailer.js";
import { answerWebsiteQuestion } from "./chatbot.js";

dotenv.config();
const app = express();
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
const PORT = process.env.PORT || 5000;
const uploadsDir = path.join(process.cwd(), "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("Set JWT_SECRET in backend/.env to a random value of at least 32 characters.");
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error("Set MONGODB_URI in backend/.env.");
  process.exit(1);
}

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use("/uploads", express.static(uploadsDir, { dotfiles: "deny", index: false }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_req, res) => res.status(429).json({
    error: "Too many login attempts. Please wait 15 minutes and try again."
  })
});

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 80,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    error: "Too many messages sent. Please wait a moment and try again."
  })
});

const cookieIsSecure = process.env.NODE_ENV === "production" || Boolean(process.env.RENDER);
const cookieOptions = {
  httpOnly: true,
  secure: cookieIsSecure,
  sameSite: cookieIsSecure ? "none" : "lax",
  maxAge: 8 * 60 * 60 * 1000
};

const imageExtensions = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${imageExtensions[file.mimetype] || ".img"}`)
});
const fileFilter = (_req, file, cb) => {
  if (!imageExtensions[file.mimetype]) return cb(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
  cb(null, true);
};
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter });
const materialUpload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 11 }, fileFilter });

function isValidImageSignature(buffer, mimetype) {
  if (mimetype === "image/jpeg") return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === "image/png") return buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return mimetype === "image/webp" && buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
}

function collectMulterFiles(req) {
  if (req.file) return [req.file];
  if (!req.files) return [];
  if (Array.isArray(req.files)) return req.files;
  return Object.values(req.files).flat();
}

async function verifyUploadedImages(files) {
  for (const file of files) {
    const handle = await fs.promises.open(file.path, "r");
    try {
      const header = Buffer.alloc(16);
      const { bytesRead } = await handle.read(header, 0, 16, 0);
      if (!isValidImageSignature(header.subarray(0, bytesRead), file.mimetype)) {
        return false;
      }
    } finally {
      await handle.close();
    }
  }
  return true;
}

function removeLocalFile(imageUrl) {
  if (!imageUrl?.startsWith("/uploads/")) return;
  const filename = path.basename(imageUrl);
  if (filename !== imageUrl.slice("/uploads/".length)) return;
  const filePath = path.join(uploadsDir, filename);
  if (filePath.startsWith(uploadsDir + path.sep)) fs.rmSync(filePath, { force: true });
}

async function removeStoredImage(imageUrl) {
  if (!imageUrl) return;
  if (imageUrl.includes("res.cloudinary.com/")) {
    await deleteCloudImage(imageUrl);
  } else if (imageUrl.startsWith("/uploads/")) {
    removeLocalFile(imageUrl);
  }
}

async function removeStoredImages(urls = []) {
  for (const url of urls) await removeStoredImage(url);
}

async function persistUploadedFile(file, folder) {
  if (!file) return "";
  if (isCloudinaryConfigured()) {
    const cloudUrl = await uploadImageToCloud(file.path, folder, { deleteLocal: true });
    if (cloudUrl) return cloudUrl;
  }
  return `/uploads/${file.filename}`;
}

function parseRelatedMaterialSlugs(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map(s => String(s || "").trim()).filter(Boolean))];
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return [...new Set(parsed.map(s => String(s || "").trim()).filter(Boolean))];
        }
      } catch {
        return [];
      }
    }
    return [...new Set(trimmed.split(",").map(s => s.trim()).filter(Boolean))];
  }
  return [];
}

function slugify(name, fallback = "item") {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || fallback;
}

async function generateUniqueServiceSlug(title, excludeId = null) {
  const base = slugify(title, "service");
  let slug = base;
  let suffix = 2;
  while (true) {
    const filter = excludeId ? { slug, id: { $ne: excludeId } } : { slug };
    if (!(await Service.exists(filter))) return slug;
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
}

async function generateUniqueMaterialSlug(name, excludeId = null) {
  const base = slugify(name, "material");
  let slug = base;
  let suffix = 2;
  while (true) {
    const filter = excludeId ? { slug, id: { $ne: excludeId } } : { slug };
    if (!(await Material.exists(filter))) return slug;
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
}

async function hydrateBrands(materialId) {
  const brands = await MaterialBrand.find({ material_id: materialId }).sort({ id: 1 }).select("-_id").lean();
  if (!brands.length) return [];
  const brandIds = brands.map(b => b.id);
  const allImages = await MaterialBrandImage.find({ brand_id: { $in: brandIds } })
    .sort({ sort_order: 1, id: 1 })
    .select("-_id")
    .lean();
  const byBrand = new Map();
  for (const img of allImages) {
    if (!byBrand.has(img.brand_id)) byBrand.set(img.brand_id, []);
    byBrand.get(img.brand_id).push(img);
  }
  return brands.map(brand => {
    const images = byBrand.get(brand.id) || [];
    return { ...brand, images, image_url: images[0]?.image_url || "" };
  });
}

async function buildReviewsPayload() {
  const settings = (await ReviewSettings.findOne({ id: 1 }).select("-_id").lean()) || {
    id: 1,
    google_rating: null,
    total_review_count: null,
    google_reviews_url: ""
  };
  const reviews = await Review.find().sort({ id: -1 }).select("-_id").lean();
  const hasStoredRating = settings.google_rating !== null && settings.google_rating !== undefined;
  const hasStoredCount = settings.total_review_count !== null && settings.total_review_count !== undefined;
  const avgRating = reviews.length
    ? Math.round((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length) * 10) / 10
    : null;
  return {
    settings: {
      ...settings,
      effective_rating: hasStoredRating ? Number(settings.google_rating) : avgRating,
      effective_count: hasStoredCount ? Number(settings.total_review_count) : (reviews.length || null)
    },
    reviews
  };
}

const orderStatuses = ["pending", "accepted", "rejected", "in_progress", "completed", "cancelled"];
const orderFields = ["customer_name", "phone", "email", "address", "service_type", "order_details", "quantity", "budget", "status", "admin_note"];

function validateOrder(body, partial = false) {
  const required = ["customer_name", "phone", "service_type", "order_details"];
  if (!partial && required.some(field => typeof body?.[field] !== "string" || !body[field].trim())) {
    return "Customer name, phone, service type and order details are required.";
  }
  for (const field of orderFields) {
    if (body?.[field] !== undefined && typeof body[field] !== "string") return `${field} must be text.`;
  }
  const limits = { customer_name: 100, phone: 30, email: 120, address: 300, service_type: 100, order_details: 3000, quantity: 50, budget: 50, admin_note: 2000 };
  for (const [field, limit] of Object.entries(limits)) {
    if (typeof body?.[field] === "string" && body[field].length > limit) return `${field} is too long.`;
  }
  if (body?.status !== undefined && !orderStatuses.includes(body.status)) return "Invalid order status.";
  return null;
}

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get("/api/health", (_req, res) => res.json({ status: "ok", db: "mongodb", cloudinary: isCloudinaryConfigured() }));

app.get("/api/public/site", wrap(async (_req, res) => {
  const [company, services, projects] = await Promise.all([
    Company.findOne({ id: 1 }).select("-_id").lean(),
    Service.find().sort({ id: 1 }).select("-_id").lean(),
    Project.find().sort({ id: -1 }).select("-_id").lean()
  ]);
  res.json({ company, services, projects });
}));

app.get("/api/public/services/:slugOrId", wrap(async (req, res) => {
  const param = String(req.params.slugOrId || "").trim();
  const isNumeric = /^\d+$/.test(param);
  const service = await Service.findOne(isNumeric ? { id: Number(param) } : { slug: param }).select("-_id").lean();
  if (!service) return res.status(404).json({ error: "Service not found." });
  const slugs = Array.isArray(service.related_material_slugs) ? service.related_material_slugs : [];
  const materials = [];
  if (slugs.length) {
    const found = await Material.find({ slug: { $in: slugs } }).select("-_id").lean();
    const bySlug = new Map(found.map(m => [m.slug, m]));
    for (const slug of slugs) {
      const m = bySlug.get(slug);
      if (m) materials.push({ ...m, brands: await hydrateBrands(m.id) });
    }
  }
  res.json({ service, materials });
}));

app.post("/api/public/enquiries", wrap(async (req, res) => {
  const { name, phone, email = "", message } = req.body || {};
  if (!name?.trim() || !phone?.trim() || !message?.trim()) {
    return res.status(400).json({ error: "Name, phone and message are required." });
  }
  if (name.length > 100 || phone.length > 30 || email.length > 120 || message.length > 2000) {
    return res.status(400).json({ error: "Please shorten the submitted details." });
  }
  const id = await getNextId("enquiries");
  const cleanEnquiry = {
    id,
    name: name.trim(),
    phone: phone.trim(),
    email: email.trim(),
    message: message.trim(),
    created_at: nowIso()
  };
  await Enquiry.create(cleanEnquiry);
  const mailResult = await sendEnquiryNotification(cleanEnquiry);
  res.status(201).json({
    message: "Thank you! Your enquiry has been submitted successfully.",
    id,
    email_sent: mailResult.sent
  });
}));

app.post("/api/public/orders", wrap(async (req, res) => {
  const error = validateOrder(req.body || {});
  if (error) return res.status(400).json({ error });
  const body = req.body;
  const id = await getNextId("orders");
  const ts = nowIso();
  const cleanOrder = {
    id,
    customer_name: body.customer_name.trim(),
    phone: body.phone.trim(),
    email: (body.email || "").trim(),
    address: (body.address || "").trim(),
    service_type: body.service_type.trim(),
    order_details: body.order_details.trim(),
    quantity: (body.quantity || "").trim(),
    budget: (body.budget || "").trim(),
    status: "pending",
    admin_note: "",
    created_at: ts,
    updated_at: ts
  };
  await Order.create(cleanOrder);
  const mailResult = await sendOrderNotification(cleanOrder);
  res.status(201).json({
    message: "Your order request has been submitted successfully. Our team will contact you soon.",
    id,
    email_sent: mailResult.sent
  });
}));

app.post("/api/admin/login", loginLimiter, wrap(async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Username and password are required." });
  }
  const admin = await Admin.findOne({ username: username.trim() }).lean();
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ error: "Invalid username or password." });
  }
  const token = jwt.sign({ id: admin.id, username: admin.username }, process.env.JWT_SECRET, { expiresIn: "8h" });
  res.cookie("admin_token", token, cookieOptions);
  res.json({ message: "Logged in.", username: admin.username });
}));

app.post("/api/admin/logout", (_req, res) => {
  res.clearCookie("admin_token", {
    httpOnly: true,
    secure: cookieIsSecure,
    sameSite: cookieIsSecure ? "none" : "lax"
  });
  res.json({ message: "Logged out." });
});

app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ username: req.admin.username }));

app.put("/api/admin/company", requireAdmin, wrap(async (req, res) => {
  const fields = ["name", "short_name", "phone1", "phone2", "email", "address", "additional_address", "tagline"];
  const requiredFields = ["name", "short_name", "phone1", "phone2", "email", "address", "tagline"];
  const limits = { name: 120, short_name: 20, phone1: 30, phone2: 30, email: 120, address: 300, additional_address: 300, tagline: 200 };
  const body = req.body || {};
  const cleaned = {};
  for (const field of fields) {
    const raw = body[field];
    if (field === "additional_address" && (raw === undefined || raw === null)) {
      cleaned[field] = "";
      continue;
    }
    if (typeof raw !== "string") {
      return res.status(400).json({ error: `${field.replaceAll("_", " ")} must be text.` });
    }
    const trimmed = raw.trim();
    if (requiredFields.includes(field) && !trimmed) {
      return res.status(400).json({ error: "Company name, short name, phones, email, address and tagline are required." });
    }
    if (trimmed.length > limits[field]) {
      return res.status(400).json({ error: `${field.replaceAll("_", " ")} is too long.` });
    }
    cleaned[field] = trimmed;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned.email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (body.rate_per_sqft !== undefined && body.rate_per_sqft !== null && String(body.rate_per_sqft).trim() !== "") {
    const parsedRate = Number(body.rate_per_sqft);
    if (!Number.isFinite(parsedRate) || parsedRate < 1 || parsedRate > 1000000) {
      return res.status(400).json({ error: "Rate per sq. ft. must be between 1 and 1,000,000." });
    }
    cleaned.rate_per_sqft = Math.round(parsedRate * 100) / 100;
  }
  await Company.updateOne({ id: 1 }, { $set: { id: 1, ...cleaned } }, { upsert: true });
  res.json({ message: "Company details updated." });
}));

app.put("/api/admin/rate", requireAdmin, wrap(async (req, res) => {
  const parsedRate = Number(req.body?.rate_per_sqft);
  if (!Number.isFinite(parsedRate) || parsedRate < 1 || parsedRate > 1000000) {
    return res.status(400).json({ error: "Rate per sq. ft. must be a valid amount between ₹1 and ₹10,00,000." });
  }
  const cleanRate = Math.round(parsedRate * 100) / 100;
  await Company.updateOne({ id: 1 }, { $set: { rate_per_sqft: cleanRate } }, { upsert: true });
  const company = await Company.findOne({ id: 1 }).select("-_id").lean();
  res.json({ message: `Construction rate updated to ₹${cleanRate.toLocaleString("en-IN")} per sq. ft.`, rate_per_sqft: cleanRate, company });
}));

app.post("/api/admin/services", requireAdmin, upload.single("image"), wrap(async (req, res) => {
  const files = collectMulterFiles(req);
  const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
  const { title } = req.body || {};
  if (typeof title !== "string" || !title.trim()) {
    cleanupLocal();
    return res.status(400).json({ error: "Service title is required." });
  }
  if (title.trim().length > 120) {
    cleanupLocal();
    return res.status(400).json({ error: "Service title is too long." });
  }
  if (files.length && !(await verifyUploadedImages(files))) {
    cleanupLocal();
    return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
  }
  const image_url = req.file ? await persistUploadedFile(req.file, "sri-sai-laxmi/services") : "";
  const id = await getNextId("services");
  const slug = await generateUniqueServiceSlug(title);
  const related_material_slugs = parseRelatedMaterialSlugs(req.body?.related_material_slugs);
  const doc = { id, title: title.trim(), description: "", image_url, slug, related_material_slugs };
  await Service.create(doc);
  res.status(201).json(doc);
}));

app.put("/api/admin/services/:id", requireAdmin, upload.single("image"), wrap(async (req, res) => {
  const files = collectMulterFiles(req);
  const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    cleanupLocal();
    return res.status(400).json({ error: "Invalid service id." });
  }
  const existing = await Service.findOne({ id }).select("-_id").lean();
  if (!existing) {
    cleanupLocal();
    return res.status(404).json({ error: "Service not found." });
  }
  const { title, remove_image } = req.body || {};
  if (typeof title !== "string" || !title.trim()) {
    cleanupLocal();
    return res.status(400).json({ error: "Service title is required." });
  }
  if (title.trim().length > 120) {
    cleanupLocal();
    return res.status(400).json({ error: "Service title is too long." });
  }
  if (files.length && !(await verifyUploadedImages(files))) {
    cleanupLocal();
    return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
  }
  let nextImageUrl = existing.image_url || "";
  const shouldRemoveOld = Boolean(req.file) || remove_image === "true";
  if (req.file) {
    nextImageUrl = await persistUploadedFile(req.file, "sri-sai-laxmi/services");
  } else if (remove_image === "true") {
    nextImageUrl = "";
  }
  const nextSlug = existing.slug || (await generateUniqueServiceSlug(title, id));
  const nextRelated = req.body?.related_material_slugs !== undefined
    ? parseRelatedMaterialSlugs(req.body.related_material_slugs)
    : (existing.related_material_slugs || []);
  await Service.updateOne(
    { id },
    { $set: { title: title.trim(), description: "", image_url: nextImageUrl, slug: nextSlug, related_material_slugs: nextRelated } }
  );
  if (shouldRemoveOld && existing.image_url) await removeStoredImage(existing.image_url);
  const updated = await Service.findOne({ id }).select("-_id").lean();
  res.json(updated);
}));

app.delete("/api/admin/services/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid service id." });
  const existing = await Service.findOneAndDelete({ id }).lean();
  if (!existing) return res.status(404).json({ error: "Service not found." });
  await removeStoredImage(existing.image_url);
  res.json({ message: "Service deleted." });
}));

app.post("/api/admin/projects", requireAdmin, upload.single("image"), wrap(async (req, res) => {
  const files = collectMulterFiles(req);
  const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
  const { title, category, description, image_url = "" } = req.body || {};
  if (
    typeof title !== "string" || typeof category !== "string" || typeof description !== "string" ||
    !title.trim() || !category.trim() || !description.trim()
  ) {
    cleanupLocal();
    return res.status(400).json({ error: "Title, category and description are required." });
  }
  if (title.trim().length > 120 || category.trim().length > 80 || description.trim().length > 2000) {
    cleanupLocal();
    return res.status(400).json({ error: "Project details are too long." });
  }
  if (!req.file && typeof image_url !== "string") {
    return res.status(400).json({ error: "Invalid image URL." });
  }
  const safeImageUrl = !req.file ? image_url.trim() : "";
  if (safeImageUrl && !/^(\/uploads\/|https?:\/\/)/.test(safeImageUrl)) {
    return res.status(400).json({ error: "Invalid image URL." });
  }
  if (files.length && !(await verifyUploadedImages(files))) {
    cleanupLocal();
    return res.status(400).json({ error: "The uploaded file is not a valid supported image." });
  }
  const storedImageUrl = req.file ? await persistUploadedFile(req.file, "sri-sai-laxmi/projects") : safeImageUrl;
  const id = await getNextId("projects");
  const doc = { id, title: title.trim(), category: category.trim(), description: description.trim(), image_url: storedImageUrl };
  await Project.create(doc);
  res.status(201).json(doc);
}));

app.delete("/api/admin/projects/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid project id." });
  const existing = await Project.findOneAndDelete({ id }).lean();
  if (!existing) return res.status(404).json({ error: "Project not found." });
  await removeStoredImage(existing.image_url);
  res.json({ message: "Project deleted." });
}));

app.get("/api/admin/enquiries", requireAdmin, wrap(async (_req, res) => {
  const rows = await Enquiry.find().sort({ id: -1 }).select("-_id").lean();
  res.json(rows);
}));

app.delete("/api/admin/enquiries/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid enquiry id." });
  const deleted = await Enquiry.findOneAndDelete({ id }).lean();
  if (!deleted) return res.status(404).json({ error: "Enquiry not found." });
  res.json({ message: "Enquiry deleted." });
}));

app.get("/api/admin/orders", requireAdmin, wrap(async (_req, res) => {
  const rows = await Order.find().sort({ id: -1 }).select("-_id").lean();
  res.json(rows);
}));

app.put("/api/admin/orders/:id", requireAdmin, wrap(async (req, res) => {
  const error = validateOrder(req.body || {});
  if (error) return res.status(400).json({ error });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid order id." });
  const body = req.body;
  const result = await Order.updateOne(
    { id },
    {
      $set: {
        customer_name: body.customer_name.trim(),
        phone: body.phone.trim(),
        email: (body.email || "").trim(),
        address: (body.address || "").trim(),
        service_type: body.service_type.trim(),
        order_details: body.order_details.trim(),
        quantity: (body.quantity || "").trim(),
        budget: (body.budget || "").trim(),
        status: body.status || "pending",
        admin_note: (body.admin_note || "").trim(),
        updated_at: nowIso()
      }
    }
  );
  if (!result.matchedCount) return res.status(404).json({ error: "Order not found." });
  res.json({ message: "Order updated." });
}));

app.delete("/api/admin/orders/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid order id." });
  const deleted = await Order.findOneAndDelete({ id }).lean();
  if (!deleted) return res.status(404).json({ error: "Order not found." });
  res.json({ message: "Order deleted." });
}));

// ---- Materials & Brands ----
app.get("/api/public/materials", wrap(async (_req, res) => {
  const [materials, counts] = await Promise.all([
    Material.find().sort({ sort_order: 1, id: 1 }).select("-_id").lean(),
    MaterialBrand.aggregate([{ $group: { _id: "$material_id", count: { $sum: 1 } } }])
  ]);
  const countMap = new Map(counts.map(c => [c._id, c.count]));
  res.json(materials.map(m => ({ ...m, brand_count: countMap.get(m.id) || 0 })));
}));

app.get("/api/public/materials/:slugOrId", wrap(async (req, res) => {
  const param = String(req.params.slugOrId || "").trim();
  const isNumeric = /^\d+$/.test(param);
  const material = await Material.findOne(isNumeric ? { id: Number(param) } : { slug: param }).select("-_id").lean();
  if (!material) return res.status(404).json({ error: "Material category not found." });
  const brands = await hydrateBrands(material.id);
  res.json({ material, brands });
}));

app.get("/api/admin/materials", requireAdmin, wrap(async (_req, res) => {
  const materials = await Material.find().sort({ sort_order: 1, id: 1 }).select("-_id").lean();
  const hydrated = [];
  for (const m of materials) {
    hydrated.push({ ...m, brands: await hydrateBrands(m.id) });
  }
  res.json(hydrated);
}));

app.post("/api/admin/materials", requireAdmin, materialUpload.single("image"), wrap(async (req, res) => {
  const files = collectMulterFiles(req);
  const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
  const { name, description = "", sort_order } = req.body || {};
  if (typeof name !== "string" || !name.trim()) {
    cleanupLocal();
    return res.status(400).json({ error: "Material name is required." });
  }
  if (typeof description !== "string" || name.trim().length > 100 || description.trim().length > 1500) {
    cleanupLocal();
    return res.status(400).json({ error: "Material name or description is too long." });
  }
  let sortOrder;
  if (sort_order !== undefined && String(sort_order).trim() !== "") {
    const parsed = Number(sort_order);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) {
      cleanupLocal();
      return res.status(400).json({ error: "Display order must be a number between 0 and 9999." });
    }
    sortOrder = parsed;
  } else {
    const last = await Material.findOne().sort({ sort_order: -1 }).select("sort_order").lean();
    sortOrder = (last?.sort_order || 0) + 1;
  }
  if (files.length && !(await verifyUploadedImages(files))) {
    cleanupLocal();
    return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
  }
  const id = await getNextId("materials");
  const slug = await generateUniqueMaterialSlug(name);
  const image_url = req.file ? await persistUploadedFile(req.file, "sri-sai-laxmi/materials") : "";
  const ts = nowIso();
  const doc = { id, name: name.trim(), slug, description: description.trim(), image_url, sort_order: sortOrder, created_at: ts, updated_at: ts };
  await Material.create(doc);
  res.status(201).json({ ...doc, brands: [] });
}));

app.put("/api/admin/materials/:id", requireAdmin, materialUpload.single("image"), wrap(async (req, res) => {
  const files = collectMulterFiles(req);
  const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    cleanupLocal();
    return res.status(400).json({ error: "Invalid material id." });
  }
  const existing = await Material.findOne({ id }).select("-_id").lean();
  if (!existing) {
    cleanupLocal();
    return res.status(404).json({ error: "Material category not found." });
  }
  const { name, description = "", sort_order, remove_image } = req.body || {};
  if (typeof name !== "string" || !name.trim()) {
    cleanupLocal();
    return res.status(400).json({ error: "Material name is required." });
  }
  if (typeof description !== "string" || name.trim().length > 100 || description.trim().length > 1500) {
    cleanupLocal();
    return res.status(400).json({ error: "Material name or description is too long." });
  }
  let sortOrder = existing.sort_order;
  if (sort_order !== undefined && String(sort_order).trim() !== "") {
    const parsed = Number(sort_order);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) {
      cleanupLocal();
      return res.status(400).json({ error: "Display order must be a number between 0 and 9999." });
    }
    sortOrder = parsed;
  }
  if (files.length && !(await verifyUploadedImages(files))) {
    cleanupLocal();
    return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
  }
  let nextImageUrl = existing.image_url || "";
  const shouldRemoveOld = Boolean(req.file) || remove_image === "true";
  if (req.file) {
    nextImageUrl = await persistUploadedFile(req.file, "sri-sai-laxmi/materials");
  } else if (remove_image === "true") {
    nextImageUrl = "";
  }
  await Material.updateOne(
    { id },
    { $set: { name: name.trim(), description: description.trim(), image_url: nextImageUrl, sort_order: sortOrder, updated_at: nowIso() } }
  );
  if (shouldRemoveOld && existing.image_url) await removeStoredImage(existing.image_url);
  const updated = await Material.findOne({ id }).select("-_id").lean();
  res.json({ ...updated, brands: await hydrateBrands(id) });
}));

app.delete("/api/admin/materials/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid material id." });
  const existing = await Material.findOne({ id }).lean();
  if (!existing) return res.status(404).json({ error: "Material category not found." });
  const brands = await MaterialBrand.find({ material_id: id }).lean();
  const brandIds = brands.map(b => b.id);
  const imgs = brandIds.length ? await MaterialBrandImage.find({ brand_id: { $in: brandIds } }).lean() : [];
  const filesToDelete = [existing.image_url, ...brands.map(b => b.logo_url), ...imgs.map(i => i.image_url)].filter(Boolean);
  if (brandIds.length) {
    await MaterialBrandImage.deleteMany({ brand_id: { $in: brandIds } });
    await MaterialBrand.deleteMany({ material_id: id });
  }
  await Material.deleteOne({ id });
  await removeStoredImages(filesToDelete);
  res.json({ message: "Material deleted." });
}));

app.post(
  "/api/admin/materials/:materialId/brands",
  requireAdmin,
  materialUpload.fields([{ name: "logo", maxCount: 1 }, { name: "images", maxCount: 10 }]),
  wrap(async (req, res) => {
    const files = collectMulterFiles(req);
    const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
    const materialId = Number(req.params.materialId);
    if (!Number.isInteger(materialId) || materialId < 1) {
      cleanupLocal();
      return res.status(400).json({ error: "Invalid material id." });
    }
    if (!(await Material.exists({ id: materialId }))) {
      cleanupLocal();
      return res.status(404).json({ error: "Material category not found." });
    }
    const { name, description = "", details = "" } = req.body || {};
    if (typeof name !== "string" || !name.trim()) {
      cleanupLocal();
      return res.status(400).json({ error: "Brand name is required." });
    }
    if (
      typeof description !== "string" || typeof details !== "string" ||
      name.trim().length > 120 || description.trim().length > 2000 || details.trim().length > 3000
    ) {
      cleanupLocal();
      return res.status(400).json({ error: "Brand details are too long." });
    }
    if (files.length && !(await verifyUploadedImages(files))) {
      cleanupLocal();
      return res.status(400).json({ error: "All uploaded files must be valid JPEG, PNG or WebP images." });
    }
    const logoFile = req.files?.logo?.[0] || null;
    const productFiles = req.files?.images || [];
    const logo_url = logoFile ? await persistUploadedFile(logoFile, "sri-sai-laxmi/brands") : "";
    const brandId = await getNextId("material_brands");
    const ts = nowIso();
    const doc = { id: brandId, material_id: materialId, name: name.trim(), description: description.trim(), details: details.trim(), logo_url, created_at: ts, updated_at: ts };
    await MaterialBrand.create(doc);
    const images = [];
    for (let i = 0; i < productFiles.length; i++) {
      const url = await persistUploadedFile(productFiles[i], "sri-sai-laxmi/brand-products");
      const imgId = await getNextId("material_brand_images");
      const imgDoc = { id: imgId, brand_id: brandId, image_url: url, sort_order: i + 1, created_at: nowIso() };
      await MaterialBrandImage.create(imgDoc);
      images.push(imgDoc);
    }
    res.status(201).json({ ...doc, images, image_url: images[0]?.image_url || "" });
  })
);

app.put(
  "/api/admin/brands/:id",
  requireAdmin,
  materialUpload.fields([{ name: "logo", maxCount: 1 }, { name: "images", maxCount: 10 }]),
  wrap(async (req, res) => {
    const files = collectMulterFiles(req);
    const cleanupLocal = () => files.forEach(f => removeLocalFile(`/uploads/${f.filename}`));
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      cleanupLocal();
      return res.status(400).json({ error: "Invalid brand id." });
    }
    const existing = await MaterialBrand.findOne({ id }).select("-_id").lean();
    if (!existing) {
      cleanupLocal();
      return res.status(404).json({ error: "Brand not found." });
    }
    const { name, description = "", details = "", remove_logo } = req.body || {};
    if (typeof name !== "string" || !name.trim()) {
      cleanupLocal();
      return res.status(400).json({ error: "Brand name is required." });
    }
    if (
      typeof description !== "string" || typeof details !== "string" ||
      name.trim().length > 120 || description.trim().length > 2000 || details.trim().length > 3000
    ) {
      cleanupLocal();
      return res.status(400).json({ error: "Brand details are too long." });
    }
    if (files.length && !(await verifyUploadedImages(files))) {
      cleanupLocal();
      return res.status(400).json({ error: "All uploaded files must be valid JPEG, PNG or WebP images." });
    }
    const logoFile = req.files?.logo?.[0] || null;
    const productFiles = req.files?.images || [];
    let nextLogoUrl = existing.logo_url || "";
    const shouldRemoveOldLogo = Boolean(logoFile) || remove_logo === "true";
    if (logoFile) {
      nextLogoUrl = await persistUploadedFile(logoFile, "sri-sai-laxmi/brands");
    } else if (remove_logo === "true") {
      nextLogoUrl = "";
    }
    await MaterialBrand.updateOne(
      { id },
      { $set: { name: name.trim(), description: description.trim(), details: details.trim(), logo_url: nextLogoUrl, updated_at: nowIso() } }
    );
    if (productFiles.length) {
      const lastImg = await MaterialBrandImage.findOne({ brand_id: id }).sort({ sort_order: -1 }).select("sort_order").lean();
      let order = lastImg?.sort_order || 0;
      for (const file of productFiles) {
        order += 1;
        const url = await persistUploadedFile(file, "sri-sai-laxmi/brand-products");
        const imgId = await getNextId("material_brand_images");
        await MaterialBrandImage.create({ id: imgId, brand_id: id, image_url: url, sort_order: order, created_at: nowIso() });
      }
    }
    if (shouldRemoveOldLogo && existing.logo_url) await removeStoredImage(existing.logo_url);
    const updated = await MaterialBrand.findOne({ id }).select("-_id").lean();
    const images = await MaterialBrandImage.find({ brand_id: id }).sort({ sort_order: 1, id: 1 }).select("-_id").lean();
    res.json({ ...updated, images, image_url: images[0]?.image_url || "" });
  })
);

app.delete("/api/admin/brands/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid brand id." });
  const existing = await MaterialBrand.findOne({ id }).lean();
  if (!existing) return res.status(404).json({ error: "Brand not found." });
  const imgs = await MaterialBrandImage.find({ brand_id: id }).lean();
  const filesToDelete = [existing.logo_url, ...imgs.map(i => i.image_url)].filter(Boolean);
  await MaterialBrandImage.deleteMany({ brand_id: id });
  await MaterialBrand.deleteOne({ id });
  await removeStoredImages(filesToDelete);
  res.json({ message: "Brand deleted." });
}));

app.delete("/api/admin/brand-images/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid image id." });
  const existing = await MaterialBrandImage.findOneAndDelete({ id }).lean();
  if (!existing) return res.status(404).json({ error: "Image not found." });
  await removeStoredImage(existing.image_url);
  res.json({ message: "Product image deleted." });
}));

// ---- Reviews & Chatbot ----
app.get("/api/public/reviews", wrap(async (_req, res) => {
  res.json(await buildReviewsPayload());
}));

app.post("/api/public/chat", chatLimiter, wrap(async (req, res) => {
  const message = req.body?.message;
  const history = req.body?.history;
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Please enter a question." });
  }
  if (message.trim().length > 500) {
    return res.status(400).json({ error: "Please keep your question under 500 characters." });
  }
  const result = await answerWebsiteQuestion(message.trim(), history);
  res.json(result);
}));

app.get("/api/admin/reviews", requireAdmin, wrap(async (_req, res) => {
  res.json(await buildReviewsPayload());
}));

app.put("/api/admin/reviews/settings", requireAdmin, wrap(async (req, res) => {
  const { google_rating, total_review_count, google_reviews_url = "" } = req.body || {};
  let ratingValue = null;
  if (google_rating !== null && google_rating !== undefined && String(google_rating).trim() !== "") {
    const parsed = Number(google_rating);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
      return res.status(400).json({ error: "Google star rating must be between 1.0 and 5.0." });
    }
    ratingValue = Math.round(parsed * 10) / 10;
  }
  let countValue = null;
  if (total_review_count !== null && total_review_count !== undefined && String(total_review_count).trim() !== "") {
    const parsed = Number(total_review_count);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000000) {
      return res.status(400).json({ error: "Total review count must be a non-negative whole number." });
    }
    countValue = parsed;
  }
  if (typeof google_reviews_url !== "string" || google_reviews_url.length > 500) {
    return res.status(400).json({ error: "Invalid Google reviews URL." });
  }
  const cleanUrl = google_reviews_url.trim();
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    return res.status(400).json({ error: "Google reviews URL must start with http:// or https://." });
  }
  await ReviewSettings.updateOne(
    { id: 1 },
    { $set: { id: 1, google_rating: ratingValue, total_review_count: countValue, google_reviews_url: cleanUrl } },
    { upsert: true }
  );
  res.json(await buildReviewsPayload());
}));

app.post("/api/admin/reviews", requireAdmin, wrap(async (req, res) => {
  const { customer_name, rating, comment, source = "Google", review_date = "" } = req.body || {};
  if (typeof customer_name !== "string" || !customer_name.trim() || typeof comment !== "string" || !comment.trim()) {
    return res.status(400).json({ error: "Customer name and review comment are required." });
  }
  if (customer_name.trim().length > 100 || comment.trim().length > 2000) {
    return res.status(400).json({ error: "Customer name or review comment is too long." });
  }
  const parsedRating = Number(rating);
  if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
    return res.status(400).json({ error: "Rating must be a whole number between 1 and 5." });
  }
  if (typeof source !== "string" || source.trim().length > 40 || typeof review_date !== "string" || review_date.trim().length > 60) {
    return res.status(400).json({ error: "Source or review date is invalid." });
  }
  const id = await getNextId("reviews");
  const ts = nowIso();
  const doc = {
    id,
    customer_name: customer_name.trim(),
    rating: parsedRating,
    comment: comment.trim(),
    source: source.trim() || "Google",
    review_date: review_date.trim(),
    created_at: ts,
    updated_at: ts
  };
  await Review.create(doc);
  res.status(201).json(doc);
}));

app.put("/api/admin/reviews/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid review id." });
  const { customer_name, rating, comment, source = "Google", review_date = "" } = req.body || {};
  if (typeof customer_name !== "string" || !customer_name.trim() || typeof comment !== "string" || !comment.trim()) {
    return res.status(400).json({ error: "Customer name and review comment are required." });
  }
  if (customer_name.trim().length > 100 || comment.trim().length > 2000) {
    return res.status(400).json({ error: "Customer name or review comment is too long." });
  }
  const parsedRating = Number(rating);
  if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
    return res.status(400).json({ error: "Rating must be a whole number between 1 and 5." });
  }
  if (typeof source !== "string" || source.trim().length > 40 || typeof review_date !== "string" || review_date.trim().length > 60) {
    return res.status(400).json({ error: "Source or review date is invalid." });
  }
  const result = await Review.updateOne(
    { id },
    {
      $set: {
        customer_name: customer_name.trim(),
        rating: parsedRating,
        comment: comment.trim(),
        source: source.trim() || "Google",
        review_date: review_date.trim(),
        updated_at: nowIso()
      }
    }
  );
  if (!result.matchedCount) return res.status(404).json({ error: "Review not found." });
  const updated = await Review.findOne({ id }).select("-_id").lean();
  res.json(updated);
}));

app.delete("/api/admin/reviews/:id", requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid review id." });
  const deleted = await Review.findOneAndDelete({ id }).lean();
  if (!deleted) return res.status(404).json({ error: "Review not found." });
  res.json({ message: "Review deleted." });
}));

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: "Each image must be 5 MB or smaller." });
    if (err.code === "LIMIT_FILE_COUNT") return res.status(400).json({ error: "You can upload up to 10 product images and 1 logo at a time." });
    return res.status(400).json({ error: "Upload valid JPEG, PNG or WebP images." });
  }
  res.status(500).json({ error: "Something went wrong on the server." });
});

async function start() {
  const conn = await connectMongo();
  console.log(`Connected to MongoDB Atlas database: ${conn.name}`);
  await seedMongoDefaults();
  app.listen(PORT, () => {
    console.log(`Backend running at http://localhost:${PORT}`);
    if (!isCloudinaryConfigured()) {
      console.warn("Cloudinary not fully configured (set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET). Using local /uploads fallback.");
    }
    if (!isMailerConfigured()) {
      console.warn("Email notifications disabled: set SMTP_USER and SMTP_PASS (Gmail App Password) in backend/.env to notify srisailaxmi10@gmail.com.");
    }
  });
}

start().catch(err => {
  console.error("Failed to start backend:", err);
  process.exit(1);
});
