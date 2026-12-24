// Private files: driver licences, national IDs, vehicle papers and other personal documents.
//
// They are never put in a public folder. Each file is stored as
//   - a Cloudinary "authenticated" asset (needs a signed URL) when Cloudinary is configured, or
//   - a file under PRIVATE_UPLOAD_DIR (default backend/private-uploads), which is not served statically.
// The database keeps a reference ("pf:..."), not a URL. The API hands allowed viewers a link
// to /api/files/<token>; the token is signed and expires (FILE_LINK_TTL seconds, default 1 hour).
// Older records may still hold plain URLs: those are returned unchanged.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { storageMode, UPLOAD_DIR } = require("./uploads");

const PRIVATE_DIR = process.env.PRIVATE_UPLOAD_DIR || path.join(UPLOAD_DIR, "..", "private-uploads");
const AUDIENCE = "private-file";
const MAX_BYTES = 8 * 1024 * 1024;

const httpError = (message, status) => Object.assign(new Error(message), { statusCode: status });
const linkTtl = () => Math.min(Math.max(Number(process.env.FILE_LINK_TTL) || 3600, 60), 24 * 3600);

const TYPES = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf",
};

// Real content check: the first bytes, not the name or type the client sends.
const detectType = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "webp";
  if (buf.slice(0, 4).toString("ascii") === "GIF8") return "gif";
  if (buf.slice(0, 5).toString("ascii") === "%PDF-") return "pdf";
  return null;
};

const isPrivateRef = (v) => typeof v === "string" && v.startsWith("pf:");
const kindOf = (ref) => {
  const ext = String(ref || "").split("?")[0].split(".").pop().toLowerCase();
  return ext === "pdf" ? "pdf" : "image";
};

// file: a multer memory-storage file. Returns a "pf:..." reference.
async function storePrivate(file, folder, label = "document", { allowPdf = true } = {}) {
  if (!file || !file.buffer) return undefined;
  if (file.buffer.length > MAX_BYTES) throw httpError(`The ${label} is too large (max 8 MB).`, 400);
  const ext = detectType(file.buffer);
  if (!ext || (ext === "pdf" && !allowPdf)) {
    throw httpError(allowPdf ? `The ${label} must be a photo (JPG, PNG, WebP) or a PDF.` : `The ${label} must be a photo (JPG, PNG or WebP).`, 400);
  }
  const name = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  const safeFolder = String(folder).replace(/[^a-z0-9_-]/gi, "") || "files";
  const mode = storageMode();
  if (mode === "cloudinary") {
    const cloudinary = require("../config/cloudinary");
    const resourceType = ext === "pdf" ? "raw" : "image";
    try {
      const dataUri = `data:${TYPES[ext]};base64,${file.buffer.toString("base64")}`;
      const up = await cloudinary.uploader.upload(dataUri, {
        folder: `asmbooking/private/${safeFolder}`, resource_type: resourceType, type: "authenticated",
        public_id: ext === "pdf" ? name : name.replace(/\.\w+$/, ""),
      });
      return `pf:cld:${resourceType}:${up.public_id}${resourceType === "image" ? `.${up.format || ext}` : ""}`;
    } catch {
      throw httpError(`The ${label} could not be uploaded. Please try again.`, 502);
    }
  }
  if (mode === "local") {
    const dir = path.join(PRIVATE_DIR, safeFolder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), file.buffer);
    return `pf:local:${safeFolder}/${name}`;
  }
  throw httpError("File uploads are not configured on the server.", 503);
}

// Reads a private file: { buffer, contentType }.
async function readPrivate(ref) {
  if (!isPrivateRef(ref)) throw httpError("File not found", 404);
  const [, store, ...rest] = ref.split(":");
  if (store === "local") {
    const rel = rest.join(":");
    const full = path.resolve(PRIVATE_DIR, rel);
    if (!full.startsWith(path.resolve(PRIVATE_DIR) + path.sep) || !fs.existsSync(full)) throw httpError("File not found", 404);
    return { buffer: fs.readFileSync(full), contentType: TYPES[full.split(".").pop().toLowerCase()] || "application/octet-stream" };
  }
  if (store === "cld") {
    const cloudinary = require("../config/cloudinary");
    const [resourceType, ...idParts] = rest;
    const id = idParts.join(":");
    let publicId = id;
    let format;
    if (resourceType === "image") { const m = /^(.*)\.(\w+)$/.exec(id); if (m) { publicId = m[1]; format = m[2]; } }
    const url = cloudinary.url(publicId, { type: "authenticated", resource_type: resourceType, sign_url: true, secure: true, ...(format ? { format } : {}) });
    const res = await fetch(url);
    if (!res.ok) throw httpError("File not found", 404);
    const ext = (format || id.split(".").pop() || "").toLowerCase();
    return { buffer: Buffer.from(await res.arrayBuffer()), contentType: TYPES[ext] || res.headers.get("content-type") || "application/octet-stream" };
  }
  throw httpError("File not found", 404);
}

// A link the viewer can open for a while. Plain (older) URLs are returned as they are.
function fileLink(ref, baseUrl) {
  if (!ref) return "";
  if (!isPrivateRef(ref)) return ref;
  const token = jwt.sign({ f: ref }, process.env.JWT_SECRET, { audience: AUDIENCE, expiresIn: linkTtl(), algorithm: "HS256" });
  return `${baseUrl}/api/files/${token}`;
}

// GET /api/files/:token
async function serveFile(req, res) {
  let ref;
  try {
    ref = jwt.verify(String(req.params.token || ""), process.env.JWT_SECRET, { audience: AUDIENCE, algorithms: ["HS256"] }).f;
  } catch {
    return res.status(403).json({ success: false, error: "This link has expired. Open the document again." });
  }
  try {
    const { buffer, contentType } = await readPrivate(ref);
    res.set({
      "Content-Type": contentType,
      "Content-Length": buffer.length,
      "Cache-Control": "private, max-age=300",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Referrer-Policy": "no-referrer",
    });
    return res.end(buffer);
  } catch (e) {
    return res.status(e.statusCode || 500).json({ success: false, error: e.statusCode ? e.message : "File unavailable" });
  }
}

module.exports = { storePrivate, readPrivate, fileLink, serveFile, isPrivateRef, kindOf, detectType, PRIVATE_DIR };
