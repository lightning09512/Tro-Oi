import { Router } from "express"
import { pool } from "../config/db.js"
import { requireAuth } from "../middleware/auth.js"

const router = Router()

router.get("/", requireAuth, async (req, res) => {
  const q = String(req.query.q || "").trim()
  const role = String(req.query.role || "").trim()

  // Bảo vệ quyền riêng tư: Không hiển thị danh sách nếu không nhập thông tin tìm kiếm
  if (!q) {
    return res.json({ items: [] })
  }

  const filters = ["u.status='active'", "u.role IN ('renter','landlord')"]
  const params = []

  if (role === "renter" || role === "landlord") {
    params.push(role)
    filters.push(`u.role = $${params.length}`)
  }

  const cleanPhone = q.replace(/[\s\.\-]+/g, "")
  params.push(`%${q}%`)
  const paramIdx = params.length
  params.push(`%${cleanPhone}%`)
  const phoneIdx = params.length
  filters.push(`(unaccent(u.name) ILIKE unaccent($${paramIdx}) OR regexp_replace(u.phone, '[[:space:]\\.\\-]', '', 'g') ILIKE $${phoneIdx})`)

  const query = `
    SELECT 
      u.id, 
      u.name, 
      u.phone, 
      u.role, 
      u.status, 
      u.avatar_url, 
      u.vip_tier,
      u.vip_title,
      u.vip_expires_at,
      u.created_at,
      COUNT(DISTINCT l.id) AS listings_count,
      COUNT(DISTINCT p.id) AS posts_count
    FROM users u
    LEFT JOIN listings l ON l.owner_id = u.id AND l.status = 'active'
    LEFT JOIN forum_posts p ON p.author_id = u.id AND p.status = 'active'
    WHERE ${filters.join(" AND ")}
    GROUP BY u.id
    ORDER BY u.created_at DESC
    LIMIT 20
  `

  const { rows } = await pool.query(query, params)

  res.json({
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone ?? "",
      role: row.role,
      status: row.status,
      avatarUrl: row.avatar_url ?? undefined,
      vipTier: row.vip_tier && row.vip_tier !== "free" && (!row.vip_expires_at || new Date(row.vip_expires_at) > new Date()) ? row.vip_tier : "free",
      vipTitle: row.vip_title || undefined,
      vipExpiresAt: row.vip_expires_at ?? undefined,
      initials: row.name.trim().split(/\s+/).slice(-2).map((part) => part[0]).join("").toUpperCase() || "TV",
      createdAt: row.created_at,
      listingsCount: Number(row.listings_count) || 0,
      postsCount: Number(row.posts_count) || 0,
    })),
  })
})

router.get("/:id", async (req, res) => {
  const { rows } = await pool.query("SELECT id, name, phone, role, status, avatar_url, vip_tier, vip_title, vip_expires_at, created_at FROM users WHERE id=$1", [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: "Không tìm thấy người dùng." })
  const row = rows[0]
  const vipTier = row.vip_tier && row.vip_tier !== "free" && (!row.vip_expires_at || new Date(row.vip_expires_at) > new Date()) ? row.vip_tier : "free"
  res.json({
    item: {
      id: row.id,
      name: row.name,
      phone: row.phone ?? "",
      role: row.role,
      status: row.status,
      avatarUrl: row.avatar_url ?? undefined,
      vipTier,
      vipTitle: vipTier !== "free" ? (row.vip_title || undefined) : undefined,
      vipExpiresAt: vipTier !== "free" ? (row.vip_expires_at ?? undefined) : undefined,
      initials: row.name.trim().split(/\s+/).slice(-2).map((part) => part[0]).join("").toUpperCase() || "TV",
      createdAt: row.created_at,
    },
  })
})

export default router
