// Stores uploaded images (profile photos, driver documents) and returns their URL.
//
// Storage:
//   - Cloudinary when CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET are set (production),
//   - otherwise, outside production, the local folder backend/uploads (served at /uploads).
//   UPLOAD_STORAGE=local|cloudinary forces one of them.
// The file content is checked (real JPEG/PNG/WebP/GIF), not only the name the phone sends.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "..", "..", "uploads");

const cloudinaryConfigured = () =>
  !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

const storageMode = () => {
  const forced = String(process.env.UPLOAD_STORAGE || "").toLowerCase();
  if (forced === "local" || forced === "cloudinary") return forced;
  if (cloudinaryConfigured()) return "cloudinary";
  return process.env.NODE_ENV === "production" ? "none" : "local";
};

const httpError = (message, status) => Object.assign(new Error(message), { statusCode: status });

const detectImageType = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "webp";
  if (buf.slice(0, 4).toString("ascii") === "GIF8") return "gif";
  return null;
};

// file: a multer memory-storage file. folder: e.g. "profiles" or "drivers".
// baseUrl: "<protocol>://<host>" of the current request, used for local URLs.
const storeImage = async (file, folder, baseUrl, label = "image") => {
  if (!file || !file.buffer) return undefined;
  const ext = detectImageType(file.buffer);
  if (!ext) throw httpError(`The ${label} must be a photo (JPG, PNG, WebP or GIF).`, 400);

  const mode = storageMode();
  if (mode === "cloudinary") {
    const cloudinary = require("../config/cloudinary");
    try {
      const dataUri = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${file.buffer.toString("base64")}`;
      const options = { folder: `asmbooking/${folder}`, resource_type: "image" };
      if (folder === "profiles") options.transformation = [{ width: 512, height: 512, crop: "fill", gravity: "face" }, { quality: "auto", fetch_format: "auto" }];
      const uploaded = await cloudinary.uploader.upload(dataUri, options);
      return uploaded.secure_url;
    } catch {
      throw httpError(`The ${label} could not be uploaded. Please try again.`, 502);
    }
  }
  if (mode === "local") {
    const dir = path.join(UPLOAD_DIR, folder);
    fs.mkdirSync(dir, { recursive: true });
    const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
    fs.writeFileSync(path.join(dir, name), file.buffer);
    return `${baseUrl}/uploads/${folder}/${name}`;
  }
  throw httpError("File uploads are not configured on the server.", 503);
};

const requestBaseUrl = (req) => `${req.protocol}://${req.get("host")}`;

module.exports = { storeImage, storageMode, requestBaseUrl, UPLOAD_DIR };
