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
import db from "./db.js";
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
const cookieIsSecure = process.env.NODE_ENV === "production" || Boolean(process.env.RENDER);
const cookieOptions = {
  httpOnly: true,
  secure: cookieIsSecure,
  sameSite: cookieIsSecure ? "none" : "lax",
  maxAge: 8 * 60 * 60 * 1000
};
const imageExtensions = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${imageExtensions[file.mimetype] || ".img"}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!imageExtensions[file.mimetype]) return cb(new multer.MulterError("LIMIT_UNEXPECTED_FILE", "image"));
    cb(null, true);
  }
});

const materialUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${imageExtensions[file.mimetype] || ".img"}`)
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 11 },
  fileFilter: (_req, file, cb) => {
    if (!imageExtensions[file.mimetype]) return cb(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
    cb(null, true);
  }
});

function isValidImageSignature(buffer, mimetype) {
  if (mimetype === "image/jpeg") return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === "image/png") return buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return mimetype === "image/webp" && buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
}

function removeStoredImage(imageUrl) {
  if (!imageUrl?.startsWith("/uploads/")) return;
  const filename = path.basename(imageUrl);
  if (filename !== imageUrl.slice("/uploads/".length)) return;
  const filePath = path.join(uploadsDir, filename);
  if (filePath.startsWith(uploadsDir + path.sep)) fs.rmSync(filePath, { force: true });
}

function removeStoredImages(urls = []) {
  for (const url of urls) removeStoredImage(url);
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

function generateUniqueMaterialSlug(name, excludeId = null) {
  const base = String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "material";
  let slug = base;
  let suffix = 2;
  while (true) {
    const existing = excludeId
      ? db.prepare("SELECT id FROM materials WHERE slug=? AND id!=?").get(slug, excludeId)
      : db.prepare("SELECT id FROM materials WHERE slug=?").get(slug);
    if (!existing) return slug;
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
}

function hydrateBrands(materialId) {
  const brands = db.prepare(
    "SELECT * FROM material_brands WHERE material_id=? ORDER BY id ASC"
  ).all(materialId);
  const imageStmt = db.prepare(
    "SELECT id, brand_id, image_url, sort_order, created_at FROM material_brand_images WHERE brand_id=? ORDER BY sort_order ASC, id ASC"
  );
  return brands.map(brand => {
    const images = imageStmt.all(brand.id);
    return {
      ...brand,
      images,
      image_url: images[0]?.image_url || ""
    };
  });
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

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

function serializeService(row) {
  if (!row) return row;
  return {
    ...row,
    related_material_slugs: parseRelatedMaterialSlugs(row.related_material_slugs)
  };
}

function generateUniqueServiceSlug(title, excludeId = null) {
  const base = String(title || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "service";
  let slug = base;
  let suffix = 2;
  while (true) {
    const existing = excludeId
      ? db.prepare("SELECT id FROM services WHERE slug=? AND id!=?").get(slug, excludeId)
      : db.prepare("SELECT id FROM services WHERE slug=?").get(slug);
    if (!existing) return slug;
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
}

app.get("/api/public/site", (_req, res) => {
  const company = db.prepare("SELECT * FROM company WHERE id=1").get();
  const services = db.prepare("SELECT * FROM services ORDER BY id ASC").all().map(serializeService);
  const projects = db.prepare("SELECT * FROM projects ORDER BY id DESC").all();
  res.json({ company, services, projects });
});

app.get("/api/public/services/:slugOrId", (req, res) => {
  const param = String(req.params.slugOrId || "").trim();
  const isNumeric = /^\d+$/.test(param);
  const row = isNumeric
    ? db.prepare("SELECT * FROM services WHERE id=?").get(Number(param))
    : db.prepare("SELECT * FROM services WHERE slug=?").get(param);
  if (!row) return res.status(404).json({ error: "Service not found." });
  const service = serializeService(row);
  const materials = [];
  const matStmt = db.prepare("SELECT * FROM materials WHERE slug=?");
  for (const slug of service.related_material_slugs) {
    const material = matStmt.get(slug);
    if (material) {
      materials.push({ ...material, brands: hydrateBrands(material.id) });
    }
  }
  res.json({ service, materials });
});

app.post("/api/public/enquiries", async (req, res) => {
  const { name, phone, email = "", message } = req.body || {};
  if (!name?.trim() || !phone?.trim() || !message?.trim()) {
    return res.status(400).json({ error: "Name, phone and message are required." });
  }
  if (name.length > 100 || phone.length > 30 || email.length > 120 || message.length > 2000) {
    return res.status(400).json({ error: "Please shorten the submitted details." });
  }
  const cleanEnquiry = {
    name: name.trim(),
    phone: phone.trim(),
    email: email.trim(),
    message: message.trim()
  };
  const result = db.prepare(
    "INSERT INTO enquiries (name,phone,email,message) VALUES (?,?,?,?)"
  ).run(cleanEnquiry.name, cleanEnquiry.phone, cleanEnquiry.email, cleanEnquiry.message);
  const mailResult = await sendEnquiryNotification({ id: result.lastInsertRowid, ...cleanEnquiry });
  res.status(201).json({
    message: "Thank you! Your enquiry has been submitted successfully.",
    id: result.lastInsertRowid,
    email_sent: mailResult.sent
  });
});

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

app.post("/api/public/orders", async (req, res) => {
  const error = validateOrder(req.body || {});
  if (error) return res.status(400).json({ error });
  const body = req.body;
  const cleanOrder = {
    customer_name: body.customer_name.trim(),
    phone: body.phone.trim(),
    email: (body.email || "").trim(),
    address: (body.address || "").trim(),
    service_type: body.service_type.trim(),
    order_details: body.order_details.trim(),
    quantity: (body.quantity || "").trim(),
    budget: (body.budget || "").trim()
  };
  const result = db.prepare(`
    INSERT INTO orders (customer_name,phone,email,address,service_type,order_details,quantity,budget)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(
    cleanOrder.customer_name, cleanOrder.phone, cleanOrder.email, cleanOrder.address,
    cleanOrder.service_type, cleanOrder.order_details, cleanOrder.quantity, cleanOrder.budget
  );
  const mailResult = await sendOrderNotification({ id: result.lastInsertRowid, ...cleanOrder });
  res.status(201).json({
    message: "Your order request has been submitted successfully. Our team will contact you soon.",
    id: result.lastInsertRowid,
    email_sent: mailResult.sent
  });
});

app.post("/api/admin/login", loginLimiter, (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Username and password are required." });
  }
  const admin = db.prepare("SELECT * FROM admins WHERE username=?").get(username.trim());
  if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ error: "Invalid username or password." });
  }
  const token = jwt.sign({ id: admin.id, username: admin.username }, process.env.JWT_SECRET, { expiresIn: "8h" });
  res.cookie("admin_token", token, cookieOptions);
  res.json({ message: "Logged in.", username: admin.username });
});

app.post("/api/admin/logout", (_req, res) => {
  res.clearCookie("admin_token", {
    httpOnly: true,
    secure: cookieIsSecure,
    sameSite: cookieIsSecure ? "none" : "lax"
  });
  res.json({ message: "Logged out." });
});

app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ username: req.admin.username }));

app.put("/api/admin/company", requireAdmin, (req, res) => {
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
  const values = fields.map(k => cleaned[k]);
  db.prepare(`UPDATE company SET ${fields.map(k => `${k}=?`).join(",")} WHERE id=1`).run(...values);
  res.json({ message: "Company details updated." });
});

app.post("/api/admin/services", requireAdmin, upload.single("image"), async (req, res, next) => {
  const files = collectMulterFiles(req);
  const cleanup = () => removeStoredImages(files.map(f => `/uploads/${f.filename}`));
  const { title } = req.body || {};
  if (typeof title !== "string" || !title.trim()) {
    cleanup();
    return res.status(400).json({ error: "Service title is required." });
  }
  if (title.trim().length > 120) {
    cleanup();
    return res.status(400).json({ error: "Service title is too long." });
  }
  if (files.length) {
    try {
      if (!(await verifyUploadedImages(files))) {
        cleanup();
        return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
      }
    } catch (error) {
      cleanup();
      return next(error);
    }
  }
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : "";
  const slug = generateUniqueServiceSlug(title);
  const relatedSlugs = parseRelatedMaterialSlugs(req.body?.related_material_slugs);
  try {
    const result = db.prepare("INSERT INTO services(title,description,image_url,slug,related_material_slugs) VALUES (?,?,?,?,?)")
      .run(title.trim(), "", imageUrl, slug, JSON.stringify(relatedSlugs));
    const created = db.prepare("SELECT * FROM services WHERE id=?").get(result.lastInsertRowid);
    res.status(201).json(serializeService(created));
  } catch (error) {
    cleanup();
    next(error);
  }
});

app.put("/api/admin/services/:id", requireAdmin, upload.single("image"), async (req, res, next) => {
  const files = collectMulterFiles(req);
  const cleanup = () => removeStoredImages(files.map(f => `/uploads/${f.filename}`));
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    cleanup();
    return res.status(400).json({ error: "Invalid service id." });
  }
  const existing = db.prepare("SELECT * FROM services WHERE id=?").get(id);
  if (!existing) {
    cleanup();
    return res.status(404).json({ error: "Service not found." });
  }
  const { title, remove_image } = req.body || {};
  if (typeof title !== "string" || !title.trim()) {
    cleanup();
    return res.status(400).json({ error: "Service title is required." });
  }
  if (title.trim().length > 120) {
    cleanup();
    return res.status(400).json({ error: "Service title is too long." });
  }
  if (files.length) {
    try {
      if (!(await verifyUploadedImages(files))) {
        cleanup();
        return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
      }
    } catch (error) {
      cleanup();
      return next(error);
    }
  }
  let nextImageUrl = existing.image_url || "";
  const shouldRemoveOld = Boolean(req.file) || remove_image === "true";
  if (req.file) {
    nextImageUrl = `/uploads/${req.file.filename}`;
  } else if (remove_image === "true") {
    nextImageUrl = "";
  }
  const nextSlug = existing.slug || generateUniqueServiceSlug(title, id);
  const nextRelated = req.body?.related_material_slugs !== undefined
    ? JSON.stringify(parseRelatedMaterialSlugs(req.body.related_material_slugs))
    : (existing.related_material_slugs || "[]");
  try {
    db.prepare("UPDATE services SET title=?, description='', image_url=?, slug=?, related_material_slugs=? WHERE id=?")
      .run(title.trim(), nextImageUrl, nextSlug, nextRelated, id);
    if (shouldRemoveOld && existing.image_url) removeStoredImage(existing.image_url);
    const updated = db.prepare("SELECT * FROM services WHERE id=?").get(id);
    res.json(serializeService(updated));
  } catch (error) {
    cleanup();
    next(error);
  }
});

app.delete("/api/admin/services/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid service id." });
  const existing = db.prepare("SELECT image_url FROM services WHERE id=?").get(id);
  if (!existing) return res.status(404).json({ error: "Service not found." });
  db.prepare("DELETE FROM services WHERE id=?").run(id);
  removeStoredImage(existing.image_url);
  res.json({ message: "Service deleted." });
});

app.post("/api/admin/projects", requireAdmin, upload.single("image"), async (req, res, next) => {
  const { title, category, description, image_url = "" } = req.body || {};
  if (
    typeof title !== "string" || typeof category !== "string" || typeof description !== "string" ||
    !title.trim() || !category.trim() || !description.trim()
  ) {
    if (req.file) removeStoredImage(`/uploads/${req.file.filename}`);
    return res.status(400).json({ error: "Title, category and description are required." });
  }
  if (title.trim().length > 120 || category.trim().length > 80 || description.trim().length > 2000) {
    if (req.file) removeStoredImage(`/uploads/${req.file.filename}`);
    return res.status(400).json({ error: "Project details are too long." });
  }
  if (!req.file && typeof image_url !== "string") {
    return res.status(400).json({ error: "Invalid image URL." });
  }
  const safeImageUrl = !req.file ? image_url.trim() : "";
  if (safeImageUrl && !/^(\/uploads\/|https?:\/\/)/.test(safeImageUrl)) {
    return res.status(400).json({ error: "Invalid image URL." });
  }
  if (req.file) {
    try {
      const signature = await fs.promises.readFile(req.file.path);
      if (!isValidImageSignature(signature.subarray(0, 16), req.file.mimetype)) {
        removeStoredImage(`/uploads/${req.file.filename}`);
        return res.status(400).json({ error: "The uploaded file is not a valid supported image." });
      }
    } catch (error) {
      removeStoredImage(`/uploads/${req.file.filename}`);
      return next(error);
    }
  }
  const storedImageUrl = req.file ? `/uploads/${req.file.filename}` : safeImageUrl;
  try {
    const result = db.prepare("INSERT INTO projects(title,category,description,image_url) VALUES (?,?,?,?)")
      .run(title.trim(), category.trim(), description.trim(), storedImageUrl);
    res.status(201).json({ id: result.lastInsertRowid, title: title.trim(), category: category.trim(), description: description.trim(), image_url: storedImageUrl });
  } catch (error) {
    if (req.file) removeStoredImage(storedImageUrl);
    next(error);
  }
});
app.delete("/api/admin/projects/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid project id." });
  const project = db.prepare("SELECT image_url FROM projects WHERE id=?").get(id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  db.prepare("DELETE FROM projects WHERE id=?").run(id);
  removeStoredImage(project.image_url);
  res.json({ message: "Project deleted." });
});

app.get("/api/admin/enquiries", requireAdmin, (_req, res) => {
  res.json(db.prepare("SELECT * FROM enquiries ORDER BY id DESC").all());
});
app.delete("/api/admin/enquiries/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid enquiry id." });
  const result = db.prepare("DELETE FROM enquiries WHERE id=?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Enquiry not found." });
  res.json({ message: "Enquiry deleted." });
});

app.get("/api/admin/orders", requireAdmin, (_req, res) => {
  res.json(db.prepare("SELECT * FROM orders ORDER BY id DESC").all());
});

app.put("/api/admin/orders/:id", requireAdmin, (req, res) => {
  const error = validateOrder(req.body || {});
  if (error) return res.status(400).json({ error });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid order id." });
  const body = req.body;
  const result = db.prepare(`
    UPDATE orders SET customer_name=?, phone=?, email=?, address=?, service_type=?,
      order_details=?, quantity=?, budget=?, status=?, admin_note=?, updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(
    body.customer_name.trim(), body.phone.trim(), (body.email || "").trim(), (body.address || "").trim(),
    body.service_type.trim(), body.order_details.trim(), (body.quantity || "").trim(), (body.budget || "").trim(),
    (body.status || "pending"), (body.admin_note || "").trim(), id
  );
  if (!result.changes) return res.status(404).json({ error: "Order not found." });
  res.json({ message: "Order updated." });
});

app.delete("/api/admin/orders/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid order id." });
  const result = db.prepare("DELETE FROM orders WHERE id=?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Order not found." });
  res.json({ message: "Order deleted." });
});

app.get("/api/public/materials", (_req, res) => {
  const materials = db.prepare(`
    SELECT m.*, COUNT(b.id) AS brand_count
    FROM materials m
    LEFT JOIN material_brands b ON b.material_id = m.id
    GROUP BY m.id
    ORDER BY m.sort_order ASC, m.id ASC
  `).all();
  res.json(materials);
});

app.get("/api/public/materials/:slugOrId", (req, res) => {
  const param = String(req.params.slugOrId || "").trim();
  const isNumeric = /^\d+$/.test(param);
  const material = isNumeric
    ? db.prepare("SELECT * FROM materials WHERE id=?").get(Number(param))
    : db.prepare("SELECT * FROM materials WHERE slug=?").get(param);
  if (!material) return res.status(404).json({ error: "Material category not found." });
  const brands = hydrateBrands(material.id);
  res.json({ material, brands });
});

app.get("/api/admin/materials", requireAdmin, (_req, res) => {
  const materials = db.prepare("SELECT * FROM materials ORDER BY sort_order ASC, id ASC").all();
  res.json(materials.map(material => ({
    ...material,
    brands: hydrateBrands(material.id)
  })));
});

app.post("/api/admin/materials", requireAdmin, materialUpload.single("image"), async (req, res, next) => {
  const files = collectMulterFiles(req);
  const cleanup = () => removeStoredImages(files.map(f => `/uploads/${f.filename}`));
  const { name, description = "", sort_order } = req.body || {};
  if (typeof name !== "string" || !name.trim()) {
    cleanup();
    return res.status(400).json({ error: "Material name is required." });
  }
  if (typeof description !== "string" || name.trim().length > 100 || description.trim().length > 1500) {
    cleanup();
    return res.status(400).json({ error: "Material name or description is too long." });
  }
  let sortOrder = 0;
  if (sort_order !== undefined && String(sort_order).trim() !== "") {
    const parsed = Number(sort_order);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) {
      cleanup();
      return res.status(400).json({ error: "Display order must be a number between 0 and 9999." });
    }
    sortOrder = parsed;
  } else {
    const maxOrder = db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM materials").get().max_order;
    sortOrder = maxOrder + 1;
  }
  if (files.length) {
    try {
      if (!(await verifyUploadedImages(files))) {
        cleanup();
        return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
      }
    } catch (error) {
      cleanup();
      return next(error);
    }
  }
  const slug = generateUniqueMaterialSlug(name);
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : "";
  try {
    const result = db.prepare(
      "INSERT INTO materials (name, slug, description, image_url, sort_order) VALUES (?, ?, ?, ?, ?)"
    ).run(name.trim(), slug, description.trim(), imageUrl, sortOrder);
    const created = db.prepare("SELECT * FROM materials WHERE id=?").get(result.lastInsertRowid);
    res.status(201).json({ ...created, brands: [] });
  } catch (error) {
    cleanup();
    next(error);
  }
});

app.put("/api/admin/materials/:id", requireAdmin, materialUpload.single("image"), async (req, res, next) => {
  const files = collectMulterFiles(req);
  const cleanup = () => removeStoredImages(files.map(f => `/uploads/${f.filename}`));
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    cleanup();
    return res.status(400).json({ error: "Invalid material id." });
  }
  const existing = db.prepare("SELECT * FROM materials WHERE id=?").get(id);
  if (!existing) {
    cleanup();
    return res.status(404).json({ error: "Material category not found." });
  }
  const { name, description = "", sort_order, remove_image } = req.body || {};
  if (typeof name !== "string" || !name.trim()) {
    cleanup();
    return res.status(400).json({ error: "Material name is required." });
  }
  if (typeof description !== "string" || name.trim().length > 100 || description.trim().length > 1500) {
    cleanup();
    return res.status(400).json({ error: "Material name or description is too long." });
  }
  let sortOrder = existing.sort_order;
  if (sort_order !== undefined && String(sort_order).trim() !== "") {
    const parsed = Number(sort_order);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 9999) {
      cleanup();
      return res.status(400).json({ error: "Display order must be a number between 0 and 9999." });
    }
    sortOrder = parsed;
  }
  if (files.length) {
    try {
      if (!(await verifyUploadedImages(files))) {
        cleanup();
        return res.status(400).json({ error: "The uploaded file is not a valid JPEG, PNG or WebP image." });
      }
    } catch (error) {
      cleanup();
      return next(error);
    }
  }
  let nextImageUrl = existing.image_url;
  const shouldRemoveOld = Boolean(req.file) || remove_image === "true";
  if (req.file) {
    nextImageUrl = `/uploads/${req.file.filename}`;
  } else if (remove_image === "true") {
    nextImageUrl = "";
  }
  try {
    db.prepare(`
      UPDATE materials
      SET name=?, description=?, image_url=?, sort_order=?, updated_at=CURRENT_TIMESTAMP
      WHERE id=?
    `).run(name.trim(), description.trim(), nextImageUrl, sortOrder, id);
    if (shouldRemoveOld && existing.image_url) removeStoredImage(existing.image_url);
    const updated = db.prepare("SELECT * FROM materials WHERE id=?").get(id);
    res.json({ ...updated, brands: hydrateBrands(id) });
  } catch (error) {
    cleanup();
    next(error);
  }
});

app.delete("/api/admin/materials/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid material id." });
  const existing = db.prepare("SELECT * FROM materials WHERE id=?").get(id);
  if (!existing) return res.status(404).json({ error: "Material category not found." });
  const brands = db.prepare("SELECT id, logo_url FROM material_brands WHERE material_id=?").all(id);
  const filesToDelete = [existing.image_url];
  for (const brand of brands) {
    if (brand.logo_url) filesToDelete.push(brand.logo_url);
    const imgs = db.prepare("SELECT image_url FROM material_brand_images WHERE brand_id=?").all(brand.id);
    for (const img of imgs) filesToDelete.push(img.image_url);
  }
  db.prepare("DELETE FROM materials WHERE id=?").run(id);
  removeStoredImages(filesToDelete);
  res.json({ message: "Material deleted." });
});

app.post(
  "/api/admin/materials/:materialId/brands",
  requireAdmin,
  materialUpload.fields([{ name: "logo", maxCount: 1 }, { name: "images", maxCount: 10 }]),
  async (req, res, next) => {
    const files = collectMulterFiles(req);
    const cleanup = () => removeStoredImages(files.map(f => `/uploads/${f.filename}`));
    const materialId = Number(req.params.materialId);
    if (!Number.isInteger(materialId) || materialId < 1) {
      cleanup();
      return res.status(400).json({ error: "Invalid material id." });
    }
    const material = db.prepare("SELECT id FROM materials WHERE id=?").get(materialId);
    if (!material) {
      cleanup();
      return res.status(404).json({ error: "Material category not found." });
    }
    const { name, description = "", details = "" } = req.body || {};
    if (typeof name !== "string" || !name.trim()) {
      cleanup();
      return res.status(400).json({ error: "Brand name is required." });
    }
    if (
      typeof description !== "string" || typeof details !== "string" ||
      name.trim().length > 120 || description.trim().length > 2000 || details.trim().length > 3000
    ) {
      cleanup();
      return res.status(400).json({ error: "Brand details are too long." });
    }
    if (files.length) {
      try {
        if (!(await verifyUploadedImages(files))) {
          cleanup();
          return res.status(400).json({ error: "All uploaded files must be valid JPEG, PNG or WebP images." });
        }
      } catch (error) {
        cleanup();
        return next(error);
      }
    }
    const logoFile = req.files?.logo?.[0] || null;
    const productFiles = req.files?.images || [];
    const logoUrl = logoFile ? `/uploads/${logoFile.filename}` : "";
    try {
      const insertBrandAndImages = db.transaction(() => {
        const brandRes = db.prepare(
          "INSERT INTO material_brands (material_id, name, description, details, logo_url) VALUES (?, ?, ?, ?, ?)"
        ).run(materialId, name.trim(), description.trim(), details.trim(), logoUrl);
        const brandId = brandRes.lastInsertRowid;
        const imgStmt = db.prepare(
          "INSERT INTO material_brand_images (brand_id, image_url, sort_order) VALUES (?, ?, ?)"
        );
        productFiles.forEach((file, idx) => {
          imgStmt.run(brandId, `/uploads/${file.filename}`, idx + 1);
        });
        return brandId;
      });
      const brandId = insertBrandAndImages();
      const created = db.prepare("SELECT * FROM material_brands WHERE id=?").get(brandId);
      const images = db.prepare("SELECT id, brand_id, image_url, sort_order, created_at FROM material_brand_images WHERE brand_id=? ORDER BY sort_order ASC, id ASC").all(brandId);
      res.status(201).json({ ...created, images, image_url: images[0]?.image_url || "" });
    } catch (error) {
      cleanup();
      next(error);
    }
  }
);

app.put(
  "/api/admin/brands/:id",
  requireAdmin,
  materialUpload.fields([{ name: "logo", maxCount: 1 }, { name: "images", maxCount: 10 }]),
  async (req, res, next) => {
    const files = collectMulterFiles(req);
    const cleanup = () => removeStoredImages(files.map(f => `/uploads/${f.filename}`));
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      cleanup();
      return res.status(400).json({ error: "Invalid brand id." });
    }
    const existing = db.prepare("SELECT * FROM material_brands WHERE id=?").get(id);
    if (!existing) {
      cleanup();
      return res.status(404).json({ error: "Brand not found." });
    }
    const { name, description = "", details = "", remove_logo } = req.body || {};
    if (typeof name !== "string" || !name.trim()) {
      cleanup();
      return res.status(400).json({ error: "Brand name is required." });
    }
    if (
      typeof description !== "string" || typeof details !== "string" ||
      name.trim().length > 120 || description.trim().length > 2000 || details.trim().length > 3000
    ) {
      cleanup();
      return res.status(400).json({ error: "Brand details are too long." });
    }
    if (files.length) {
      try {
        if (!(await verifyUploadedImages(files))) {
          cleanup();
          return res.status(400).json({ error: "All uploaded files must be valid JPEG, PNG or WebP images." });
        }
      } catch (error) {
        cleanup();
        return next(error);
      }
    }
    const logoFile = req.files?.logo?.[0] || null;
    const productFiles = req.files?.images || [];
    let nextLogoUrl = existing.logo_url;
    const shouldRemoveOldLogo = Boolean(logoFile) || remove_logo === "true";
    if (logoFile) {
      nextLogoUrl = `/uploads/${logoFile.filename}`;
    } else if (remove_logo === "true") {
      nextLogoUrl = "";
    }
    try {
      const updateBrandAndImages = db.transaction(() => {
        db.prepare(`
          UPDATE material_brands
          SET name=?, description=?, details=?, logo_url=?, updated_at=CURRENT_TIMESTAMP
          WHERE id=?
        `).run(name.trim(), description.trim(), details.trim(), nextLogoUrl, id);
        if (productFiles.length) {
          const maxOrder = db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM material_brand_images WHERE brand_id=?").get(id).max_order;
          const imgStmt = db.prepare(
            "INSERT INTO material_brand_images (brand_id, image_url, sort_order) VALUES (?, ?, ?)"
          );
          productFiles.forEach((file, idx) => {
            imgStmt.run(id, `/uploads/${file.filename}`, maxOrder + idx + 1);
          });
        }
      });
      updateBrandAndImages();
      if (shouldRemoveOldLogo && existing.logo_url) removeStoredImage(existing.logo_url);
      const updated = db.prepare("SELECT * FROM material_brands WHERE id=?").get(id);
      const images = db.prepare("SELECT id, brand_id, image_url, sort_order, created_at FROM material_brand_images WHERE brand_id=? ORDER BY sort_order ASC, id ASC").all(id);
      res.json({ ...updated, images, image_url: images[0]?.image_url || "" });
    } catch (error) {
      cleanup();
      next(error);
    }
  }
);

app.delete("/api/admin/brands/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid brand id." });
  const existing = db.prepare("SELECT * FROM material_brands WHERE id=?").get(id);
  if (!existing) return res.status(404).json({ error: "Brand not found." });
  const imgs = db.prepare("SELECT image_url FROM material_brand_images WHERE brand_id=?").all(id);
  const filesToDelete = [existing.logo_url, ...imgs.map(i => i.image_url)].filter(Boolean);
  db.prepare("DELETE FROM material_brands WHERE id=?").run(id);
  removeStoredImages(filesToDelete);
  res.json({ message: "Brand deleted." });
});

app.delete("/api/admin/brand-images/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid image id." });
  const existing = db.prepare("SELECT * FROM material_brand_images WHERE id=?").get(id);
  if (!existing) return res.status(404).json({ error: "Image not found." });
  db.prepare("DELETE FROM material_brand_images WHERE id=?").run(id);
  removeStoredImage(existing.image_url);
  res.json({ message: "Product image deleted." });
});

function buildReviewsPayload() {
  const settings = db.prepare("SELECT * FROM review_settings WHERE id=1").get() || {
    id: 1,
    google_rating: null,
    total_review_count: null,
    google_reviews_url: ""
  };
  const reviews = db.prepare("SELECT * FROM reviews ORDER BY id DESC").all();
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

app.get("/api/public/reviews", (_req, res) => {
  res.json(buildReviewsPayload());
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

app.post("/api/public/chat", chatLimiter, (req, res) => {
  const message = req.body?.message;
  const history = req.body?.history;
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Please enter a question." });
  }
  if (message.trim().length > 500) {
    return res.status(400).json({ error: "Please keep your question under 500 characters." });
  }
  const result = answerWebsiteQuestion(db, message.trim(), history);
  res.json(result);
});

app.get("/api/admin/reviews", requireAdmin, (_req, res) => {
  res.json(buildReviewsPayload());
});

app.put("/api/admin/reviews/settings", requireAdmin, (req, res) => {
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
  db.prepare(`
    UPDATE review_settings
    SET google_rating=?, total_review_count=?, google_reviews_url=?
    WHERE id=1
  `).run(ratingValue, countValue, cleanUrl);
  res.json(buildReviewsPayload());
});

app.post("/api/admin/reviews", requireAdmin, (req, res) => {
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
  const result = db.prepare(
    "INSERT INTO reviews (customer_name, rating, comment, source, review_date) VALUES (?, ?, ?, ?, ?)"
  ).run(customer_name.trim(), parsedRating, comment.trim(), source.trim() || "Google", review_date.trim());
  const created = db.prepare("SELECT * FROM reviews WHERE id=?").get(result.lastInsertRowid);
  res.status(201).json(created);
});

app.put("/api/admin/reviews/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid review id." });
  const existing = db.prepare("SELECT id FROM reviews WHERE id=?").get(id);
  if (!existing) return res.status(404).json({ error: "Review not found." });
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
  db.prepare(`
    UPDATE reviews
    SET customer_name=?, rating=?, comment=?, source=?, review_date=?, updated_at=CURRENT_TIMESTAMP
    WHERE id=?
  `).run(customer_name.trim(), parsedRating, comment.trim(), source.trim() || "Google", review_date.trim(), id);
  const updated = db.prepare("SELECT * FROM reviews WHERE id=?").get(id);
  res.json(updated);
});

app.delete("/api/admin/reviews/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "Invalid review id." });
  const result = db.prepare("DELETE FROM reviews WHERE id=?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Review not found." });
  res.json({ message: "Review deleted." });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: "Each image must be 5 MB or smaller." });
    if (err.code === "LIMIT_FILE_COUNT") return res.status(400).json({ error: "You can upload up to 10 product images and 1 logo at a time." });
    return res.status(400).json({ error: "Upload valid JPEG, PNG or WebP images." });
  }
  res.status(500).json({ error: "Something went wrong on the server." });
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
  if (!isMailerConfigured()) {
    console.warn("Email notifications disabled: set SMTP_USER and SMTP_PASS (Gmail App Password) in backend/.env to notify srisailaxmi10@gmail.com.");
  }
});
