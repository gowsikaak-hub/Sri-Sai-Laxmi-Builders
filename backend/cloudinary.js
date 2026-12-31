import { v2 as cloudinary } from "cloudinary";
import fs from "node:fs";

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_URL?.trim() ||
    (
      process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim()
    )
  );
}

let configured = false;
function ensureConfigured() {
  if (configured) return true;
  if (!isCloudinaryConfigured()) return false;
  if (process.env.CLOUDINARY_URL?.trim()) {
    // Cloudinary SDK reads CLOUDINARY_URL automatically when set
    cloudinary.config({ secure: true });
  } else {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
      api_key: process.env.CLOUDINARY_API_KEY.trim(),
      api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
      secure: true
    });
  }
  configured = true;
  return true;
}

export async function uploadImageToCloud(filePath, folder = "sri-sai-laxmi", { deleteLocal = true } = {}) {
  if (!ensureConfigured()) return null;
  try {
    const result = await cloudinary.uploader.upload(filePath, {
      folder,
      resource_type: "image",
      use_filename: false,
      unique_filename: true
    });
    if (deleteLocal) fs.rmSync(filePath, { force: true });
    return result.secure_url;
  } catch (error) {
    console.error("[cloudinary] Upload failed:", error.message);
    throw error;
  }
}

export function extractCloudinaryPublicId(url) {
  if (!url || typeof url !== "string" || !url.includes("res.cloudinary.com/")) return null;
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i);
  return match ? match[1] : null;
}

export async function deleteCloudImage(url) {
  if (!url || !ensureConfigured()) return;
  const publicId = extractCloudinaryPublicId(url);
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.warn("[cloudinary] Could not delete asset:", publicId, error.message);
  }
}
