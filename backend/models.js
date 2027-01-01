import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 }
});

export const Counter = mongoose.models.Counter || mongoose.model("Counter", counterSchema);

export async function getNextId(name) {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return doc.seq;
}

export async function ensureCounterAtLeast(name, minVal) {
  const current = await Counter.findById(name);
  if (!current || current.seq < minVal) {
    await Counter.findByIdAndUpdate(name, { $set: { seq: minVal } }, { upsert: true });
  }
}

const cleanOpts = {
  versionKey: false,
  toJSON: { transform: (_doc, ret) => { delete ret._id; return ret; } },
  toObject: { transform: (_doc, ret) => { delete ret._id; return ret; } }
};

const adminSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  username: { type: String, unique: true, required: true },
  password_hash: { type: String, required: true }
}, { ...cleanOpts, collection: "admins" });

const companySchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  name: { type: String, required: true },
  short_name: { type: String, required: true },
  phone1: { type: String, required: true },
  phone2: { type: String, required: true },
  email: { type: String, required: true },
  address: { type: String, required: true },
  additional_address: { type: String, default: "" },
  tagline: { type: String, required: true },
  rate_per_sqft: { type: Number, default: 2600 }
}, { ...cleanOpts, collection: "company" });

const serviceSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  title: { type: String, required: true },
  description: { type: String, default: "" },
  image_url: { type: String, default: "" },
  slug: { type: String, default: "", index: true },
  related_material_slugs: { type: [String], default: [] }
}, { ...cleanOpts, collection: "services" });

const projectSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  title: { type: String, required: true },
  category: { type: String, required: true },
  description: { type: String, required: true },
  image_url: { type: String, default: "" }
}, { ...cleanOpts, collection: "projects" });

const enquirySchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  name: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String, default: "" },
  message: { type: String, required: true },
  created_at: { type: String, required: true }
}, { ...cleanOpts, collection: "enquiries" });

const orderSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  customer_name: { type: String, required: true },
  phone: { type: String, required: true },
  email: { type: String, default: "" },
  address: { type: String, default: "" },
  service_type: { type: String, required: true },
  order_details: { type: String, required: true },
  quantity: { type: String, default: "" },
  budget: { type: String, default: "" },
  status: {
    type: String,
    enum: ["pending", "accepted", "rejected", "in_progress", "completed", "cancelled"],
    default: "pending"
  },
  admin_note: { type: String, default: "" },
  created_at: { type: String, required: true },
  updated_at: { type: String, required: true }
}, { ...cleanOpts, collection: "orders" });

const materialSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  name: { type: String, required: true },
  slug: { type: String, unique: true, required: true },
  description: { type: String, default: "" },
  image_url: { type: String, default: "" },
  sort_order: { type: Number, default: 0 },
  created_at: { type: String, required: true },
  updated_at: { type: String, required: true }
}, { ...cleanOpts, collection: "materials" });

const materialBrandSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  material_id: { type: Number, required: true, index: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  details: { type: String, default: "" },
  logo_url: { type: String, default: "" },
  created_at: { type: String, required: true },
  updated_at: { type: String, required: true }
}, { ...cleanOpts, collection: "material_brands" });

const materialBrandImageSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  brand_id: { type: Number, required: true, index: true },
  image_url: { type: String, required: true },
  sort_order: { type: Number, default: 0 },
  created_at: { type: String, required: true }
}, { ...cleanOpts, collection: "material_brand_images" });

const reviewSettingsSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  google_rating: { type: Number, default: null },
  total_review_count: { type: Number, default: null },
  google_reviews_url: { type: String, default: "" }
}, { ...cleanOpts, collection: "review_settings" });

const reviewSchema = new mongoose.Schema({
  id: { type: Number, unique: true, required: true },
  customer_name: { type: String, required: true },
  rating: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, required: true },
  source: { type: String, default: "Google" },
  review_date: { type: String, default: "" },
  created_at: { type: String, required: true },
  updated_at: { type: String, required: true }
}, { ...cleanOpts, collection: "reviews" });

export const Admin = mongoose.models.Admin || mongoose.model("Admin", adminSchema);
export const Company = mongoose.models.Company || mongoose.model("Company", companySchema);
export const Service = mongoose.models.Service || mongoose.model("Service", serviceSchema);
export const Project = mongoose.models.Project || mongoose.model("Project", projectSchema);
export const Enquiry = mongoose.models.Enquiry || mongoose.model("Enquiry", enquirySchema);
export const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);
export const Material = mongoose.models.Material || mongoose.model("Material", materialSchema);
export const MaterialBrand = mongoose.models.MaterialBrand || mongoose.model("MaterialBrand", materialBrandSchema);
export const MaterialBrandImage = mongoose.models.MaterialBrandImage || mongoose.model("MaterialBrandImage", materialBrandImageSchema);
export const ReviewSettings = mongoose.models.ReviewSettings || mongoose.model("ReviewSettings", reviewSettingsSchema);
export const Review = mongoose.models.Review || mongoose.model("Review", reviewSchema);

export function nowIso() {
  return new Date().toISOString();
}
