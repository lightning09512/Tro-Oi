import { Router } from "express"
import multer from "multer"
import { randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { v2 as cloudinary } from "cloudinary"
import { requireAuth, requireRole } from "../middleware/auth.js"

const router = Router()
const localUploadsDir = fileURLToPath(new URL("../uploads/", import.meta.url))
const extensionByMimeType = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["image/avif", "avif"]])
const IMAGE_TYPE_ERROR = "Chỉ nhận ảnh JPG, PNG, WebP hoặc AVIF."
const badRequest = (message) => Object.assign(new Error(message), { status: 400, code: "INVALID_IMAGE" })
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, done) => {
  if (!extensionByMimeType.has(file.mimetype)) return done(badRequest(IMAGE_TYPE_ERROR))
  done(null, true)
} })

// Nhận dạng định dạng ảnh theo nội dung tệp (magic bytes), không tin vào đuôi tệp hay MIME khai báo.
export function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg"
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png"
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp"
  if (buffer.toString("ascii", 4, 8) === "ftyp" && ["avif", "avis"].includes(buffer.toString("ascii", 8, 12))) return "image/avif"
  return null
}

function formatFileSize(bytes) {
  if (!bytes) return "0 B"
  const units = ["B", "KB", "MB", "GB"]
  let size = bytes
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex++
  }
  return `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

const uploadAnyFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
})

router.post("/image", requireAuth, requireRole("renter", "landlord", "admin"), upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Vui lòng chọn một ảnh." })
  const detectedType = detectImageType(req.file.buffer)
  if (!detectedType) return res.status(400).json({ error: `Tệp không phải ảnh hợp lệ. ${IMAGE_TYPE_ERROR}`, code: "INVALID_IMAGE" })
  req.file.mimetype = detectedType
  const hasCloudinary = Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
  if (!hasCloudinary) {
    if (process.env.NODE_ENV === "production") return res.status(503).json({ error: "Cần cấu hình Cloudinary để lưu ảnh trên máy chủ production.", code: "UPLOAD_NOT_CONFIGURED" })
    const extension = extensionByMimeType.get(req.file.mimetype)
    const filename = `${randomUUID()}.${extension}`
    await mkdir(localUploadsDir, { recursive: true })
    await writeFile(path.join(localUploadsDir, filename), req.file.buffer, { flag: "wx" })
    return res.status(201).json({ url: `/uploads/${filename}`, storage: "local" })
  }
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET })
  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ folder: "tro-oi", resource_type: "image", allowed_formats: ["jpg", "jpeg", "png", "webp", "avif"] }, (error, value) => error ? reject(error) : resolve(value))
    stream.end(req.file.buffer)
  })
  res.status(201).json({ url: result.secure_url, publicId: result.public_id })
})

router.post("/file", requireAuth, requireRole("renter", "landlord", "admin"), uploadAnyFile.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Vui lòng chọn một tệp hoặc ảnh." })
  const hasCloudinary = Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
  const ext = (path.extname(req.file.originalname).slice(1) || "").toLowerCase()
  const isImage = ["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(ext)
  const formattedSize = formatFileSize(req.file.size)
  const filename = `${randomUUID()}${ext ? `.${ext}` : ""}`

  if (!hasCloudinary) {
    if (process.env.NODE_ENV === "production") return res.status(503).json({ error: "Cần cấu hình Cloudinary để lưu tệp trên máy chủ production.", code: "UPLOAD_NOT_CONFIGURED" })
    await mkdir(localUploadsDir, { recursive: true })
    await writeFile(path.join(localUploadsDir, filename), req.file.buffer, { flag: "wx" })
    return res.status(201).json({
      url: `/uploads/${filename}`,
      fileName: req.file.originalname,
      fileSize: formattedSize,
      fileType: isImage ? "image" : "file",
      storage: "local",
    })
  }

  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET })
  try {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: "tro-oi/attachments", resource_type: isImage ? "image" : "raw" },
        (error, value) => (error ? reject(error) : resolve(value))
      )
      stream.end(req.file.buffer)
    })
    res.status(201).json({
      url: result.secure_url,
      fileName: req.file.originalname,
      fileSize: formattedSize,
      fileType: isImage ? "image" : "file",
      publicId: result.public_id,
    })
  } catch (err) {
    console.error("Cloudinary upload file error:", err)
    // Fallback to local storage if Cloudinary upload fails
    await mkdir(localUploadsDir, { recursive: true })
    await writeFile(path.join(localUploadsDir, filename), req.file.buffer, { flag: "wx" })
    res.status(201).json({
      url: `/uploads/${filename}`,
      fileName: req.file.originalname,
      fileSize: formattedSize,
      fileType: isImage ? "image" : "file",
      storage: "local",
    })
  }
})
export default router
