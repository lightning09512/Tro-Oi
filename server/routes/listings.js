import { Router } from "express"
import { z } from "zod"
import { pool } from "../config/db.js"
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth.js"
import { queueNotification, flushNotificationOutbox } from "../services/notificationService.js"
import { inferCoordinates } from "../services/geoService.js"

const router = Router()
const listingSelect = `SELECT l.*, u.name AS owner_name, u.phone AS owner_phone,
  u.avatar_url AS owner_avatar_url, u.vip_tier AS owner_vip_tier, u.vip_expires_at AS owner_vip_expires_at,
  vp.badge_label AS vip_badge,
  CASE WHEN l.price_vnd >= 1000000 THEN round((l.price_vnd::numeric/1000000),1)::float ELSE (l.price_vnd::float/1000000) END AS price_value,
  to_char(l.price_vnd, 'FM999G999G999G990') || 'đ' AS price_label,
  l.area_m2::float AS area_value,
  COALESCE((SELECT json_agg(r) FROM (SELECT id, author_id, stars, text, created_at FROM reviews WHERE listing_id=l.id ORDER BY created_at DESC) r), '[]'::json) AS reviews
  FROM listings l LEFT JOIN users u ON u.id=l.owner_id LEFT JOIN vip_packages vp ON vp.id=l.vip_package_id`
export const asListing = (row, includePhone = false) => {
  const activeVip = Boolean(row.is_vip && (!row.vip_expires_at || new Date(row.vip_expires_at) > new Date()))
  return {
    id: row.id, title: row.title, price: row.price_label, priceValue: row.price_value, area: row.area_value === null ? "Chưa cập nhật" : `${row.area_value} m²`, areaValue: row.area_value,
    location: row.location, type: row.room_type, amenities: row.amenities, image: row.image_url, gallery: row.gallery,
    badge: row.status === "active" ? "Đang hiển thị" : row.status, mapX: 50, mapY: 50, latitude: row.latitude ?? undefined, longitude: row.longitude ?? undefined,
    ownerId: row.owner_id ?? "", ownerName: row.owner_name ?? "Chủ phòng",
    ownerAvatarUrl: row.owner_avatar_url ?? undefined,
    ownerVipTier: row.owner_vip_tier && row.owner_vip_tier !== "free" && (!row.owner_vip_expires_at || new Date(row.owner_vip_expires_at) > new Date()) ? row.owner_vip_tier : "free",
    isReferenceListing: Boolean(row.source_url), ...(includePhone && !row.source_url ? { phone: row.owner_phone } : {}), deposit: row.deposit_text, description: row.description,
    status: row.status, currentTenantId: row.current_tenant_id ?? null, views: row.views, contacts: row.contacts, createdAt: row.created_at,
    isVip: activeVip, vipPriority: activeVip ? (row.vip_priority ?? 0) : 0, vipBadge: activeVip ? (row.vip_badge || "VIP Đề xuất") : undefined, vipExpiresAt: row.vip_expires_at ?? undefined,
  }
}
const listingFields = {
  title: z.string().trim().min(8).max(180), location: z.string().trim().min(2).max(300),
  priceValue: z.coerce.number().positive().max(500), areaValue: z.coerce.number().positive().max(10000),
  type: z.string().trim().min(2).max(100), description: z.string().trim().min(10).max(5000),
  amenities: z.array(z.string().max(100)).max(40), image: z.string().min(1).max(2048), gallery: z.array(z.string().trim().min(1).max(2048)).min(2).max(6),
  latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional(),
  deposit: z.string().max(100), phone: z.string().trim().min(9).max(20).optional(),
}
const listingInput = z.object({ ...listingFields, amenities: listingFields.amenities.default([]), deposit: listingFields.deposit.default("Thỏa thuận") })
const listingUpdate = z.object(listingFields).partial().refine((value) => Object.keys(value).length > 0, "Cần có ít nhất một thông tin để cập nhật.")
const hasInlineImage = (value) => [value.image, ...(value.gallery ?? [])].some((image) => image?.startsWith("data:") || image?.startsWith("blob:"))
const lookup = async (id) => pool.query(`${listingSelect} WHERE l.id=$1 LIMIT 1`, [id])
const canManage = (req, row) => req.user.role === "admin" || row.owner_id === req.user.id

const AMENITY_SYNONYMS = {
  "wi-fi": ["%wi-fi%", "%wifi%", "%wi fi%", "%internet%"],
  "wifi": ["%wi-fi%", "%wifi%", "%wi fi%", "%internet%"],
  "ho boi": ["%ho boi%", "%be boi%", "%boi%"],
  "be boi": ["%ho boi%", "%be boi%", "%boi%"],
  "may nuoc nong": ["%nuoc nong%", "%nong lanh%"],
  "nong lanh": ["%nuoc nong%", "%nong lanh%"],
  "binh nong lanh": ["%nuoc nong%", "%nong lanh%"],
  "san xe": ["%xe%", "%o to%"],
  "bai xe": ["%xe%", "%o to%"],
  "bai do xe": ["%xe%", "%o to%"],
  "bai de xe": ["%xe%", "%o to%"],
  "cho de xe": ["%xe%", "%o to%"],
  "khu de xe": ["%xe%", "%o to%"],
  "cho do o to": ["%o to%", "%xe%"],
  "may lanh": ["%may lanh%", "%dieu hoa%"],
  "dieu hoa": ["%may lanh%", "%dieu hoa%"],
  "may giat": ["%may giat%"],
  "may say": ["%may say%"],
  "tu lanh": ["%tu lanh%"],
  "noi that": ["%noi that%"],
  "noi that day du": ["%noi that%"],
  "full noi that": ["%noi that%"],
  "gac lung": ["%gac%"],
  "gac": ["%gac%"],
  "ban cong": ["%ban cong%"],
  "cua so": ["%cua so%"],
  "thang may": ["%thang may%"],
  "khoa tu": ["%khoa tu%", "%van tay%", "%khoa van tay%"],
  "khoa van tay": ["%khoa tu%", "%van tay%", "%khoa van tay%"],
  "van tay": ["%khoa tu%", "%van tay%", "%khoa van tay%"],
  "wc rieng": ["%wc%", "%ve sinh%", "%khep kin%"],
  "ve sinh rieng": ["%wc%", "%ve sinh%", "%khep kin%"],
  "wc khep kin": ["%wc%", "%ve sinh%", "%khep kin%"],
  "bep": ["%bep%"],
  "bep rieng": ["%bep%"],
  "khu bep rieng": ["%bep%"],
  "wifi": ["%wi-fi%", "%wifi%", "%internet%"],
  "wi-fi": ["%wi-fi%", "%wifi%", "%internet%"],
  "wi-fi toc do cao": ["%wi-fi%", "%wifi%", "%internet%"],
  "camera": ["%camera%", "%an ninh%", "%bao ve%"],
  "camera an ninh": ["%camera%", "%an ninh%", "%bao ve%"],
  "gio giac tu do": ["%tu do%"],
  "tu do": ["%tu do%"],
  "san phoi": ["%phoi%"],
  "gym": ["%gym%"],
  "phong gym": ["%gym%"],
  "sauna": ["%sauna%"],
  "giuong": ["%giuong%"],
  "giuong nem": ["%giuong%"],
  "tu quan ao": ["%tu quan ao%", "%giuong tu%", "%giuong va tu%"],
  "tivi": ["%tivi%", "%tv%"],
  "may loc nuoc": ["%loc nuoc%"],
  "ban lam viec": ["%ban lam viec%"],
  "lo vi song": ["%lo vi song%"],
  "sofa": ["%sofa%"],
  "san vuon": ["%san vuon%"],
  "cho nuoi thu cung": ["%thu cung%"],
}

function stripAccents(str) {
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim()
}

const listingSearchQuery = z.object({ q: z.string().optional(), location: z.string().optional(), type: z.string().optional(), amenities: z.string().optional(), minPrice: z.coerce.number().optional(), maxPrice: z.coerce.number().optional(), minArea: z.coerce.number().optional(), maxArea: z.coerce.number().optional(), lat: z.coerce.number().optional(), lng: z.coerce.number().optional(), radiusKm: z.coerce.number().min(1).max(100).optional(), sort: z.enum(["newest", "price_asc", "price_desc", "area_desc", "nearby"]).default("newest"), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(60).default(24) })

export const searchListings = async (input) => {
  const query = listingSearchQuery.parse(input)
  const filters = ["l.status='active'", "l.room_type <> 'Chuyển nhượng'"]
  const values = []
  let nearbyLngIndex
  let nearbyLatIndex
  const add = (sql, value) => { values.push(value); filters.push(sql.replace("?", `$${values.length}`)) }
  if (query.q) { values.push(`%${query.q}%`, `%${query.q}%`); filters.push(`(unaccent(l.title) ILIKE unaccent($${values.length - 1}) OR unaccent(l.location) ILIKE unaccent($${values.length}))`) }
  if (query.location) {
    // Khớp trọn cụm: "Quận 1" không được khớp "Quận 10", "Quận 12".
    const escaped = query.location.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    values.push(`(^|[^[:alnum:]])${escaped}([^[:alnum:]]|$)`)
    const locIdx = values.length
    filters.push(`(
      unaccent(l.location) ~* unaccent($${locIdx})
      OR (l.location_id IS NOT NULL AND l.location_id IN (
        SELECT id FROM locations WHERE unaccent(name) ~* unaccent($${locIdx})
      ))
    )`)
  }
  if (query.type) add("l.room_type = ?", query.type)
  if (query.amenities) {
    const amenities = query.amenities.split(",").map((value) => value.trim()).filter(Boolean).slice(0, 40)
    for (const am of amenities) {
      const clean = stripAccents(am)
      const patterns = AMENITY_SYNONYMS[clean] || [`%${clean}%`]
      values.push(patterns)
      filters.push(`EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(l.amenities) AS elem
        WHERE unaccent(elem) ILIKE ANY($${values.length})
      )`)
    }
  }
  if (query.minPrice !== undefined) add("l.price_vnd >= ?", Math.round(query.minPrice * 1_000_000))
  if (query.maxPrice !== undefined) add("l.price_vnd <= ?", Math.round(query.maxPrice * 1_000_000))
  if (query.minArea !== undefined) add("l.area_m2 >= ?", query.minArea)
  if (query.maxArea !== undefined) add("l.area_m2 <= ?", query.maxArea)
  if (query.lat !== undefined && query.lng !== undefined && query.radiusKm) {
    values.push(query.lng, query.lat, query.radiusKm * 1000)
    const n = values.length
    nearbyLngIndex = n - 2
    nearbyLatIndex = n - 1
    filters.push(`l.geom IS NOT NULL AND ST_DWithin(l.geom, ST_SetSRID(ST_MakePoint($${n - 2},$${n - 1}),4326)::geography,$${n})`)
  }
  const countValues = [...values]
  const countResult = await pool.query(`SELECT count(*)::int AS total FROM listings l WHERE ${filters.join(" AND ")}`, countValues)
  if (query.sort === "nearby" && query.lat !== undefined && query.lng !== undefined && !nearbyLngIndex) {
    values.push(query.lng, query.lat)
    nearbyLngIndex = values.length - 1
    nearbyLatIndex = values.length
  }
  const vipOrder = "(CASE WHEN l.is_vip AND (l.vip_expires_at IS NULL OR l.vip_expires_at > now()) THEN l.vip_priority ELSE 0 END) DESC"
  const order = query.sort === "price_asc" ? `${vipOrder}, l.price_vnd ASC` : query.sort === "price_desc" ? `${vipOrder}, l.price_vnd DESC` : query.sort === "area_desc" ? `${vipOrder}, l.area_m2 DESC NULLS LAST` : query.sort === "nearby" && nearbyLngIndex ? `${vipOrder}, ST_Distance(l.geom,ST_SetSRID(ST_MakePoint($${nearbyLngIndex},$${nearbyLatIndex}),4326)::geography) ASC NULLS LAST` : `${vipOrder}, l.created_at DESC`
  const offset = (query.page - 1) * query.limit
  values.push(query.limit, offset)
  const result = await pool.query(`${listingSelect} WHERE ${filters.join(" AND ")} ORDER BY ${order}, l.created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values)
  return { rows: result.rows, page: query.page, limit: query.limit, total: countResult.rows[0].total }
}

router.get("/", async (req, res) => {
  const result = await searchListings(req.query)
  res.json({ items: result.rows.map(asListing), page: result.page, limit: result.limit, total: result.total })
})

router.get("/mine", requireAuth, requireRole("landlord", "admin"), async (req, res) => {
  const { rows } = await pool.query(`${listingSelect} WHERE ($1='admin' OR l.owner_id=$2) ORDER BY l.created_at DESC`, [req.user.role, req.user.id])
  res.json({ items: rows.map((row) => asListing(row, true)) })
})

router.get("/rentals", requireAuth, requireRole("renter"), async (req, res) => {
  const { rows } = await pool.query(`${listingSelect} WHERE l.current_tenant_id=$1 AND l.status='rented' ORDER BY l.updated_at DESC`, [req.user.id])
  res.json({ items: rows.map(asListing) })
})

router.get("/:id", optionalAuth, async (req, res) => {
  const { rows } = await lookup(req.params.id)
  const row = rows[0]
  if (!row || !(row.status === "active" || (req.user && (req.user.id === row.owner_id || req.user.role === "admin")))) return res.status(404).json({ error: "Tin phòng không còn hiển thị." })
  res.json({ item: asListing(row) })
})

router.post("/", requireAuth, requireRole("landlord"), async (req, res) => {
  const input = listingInput.parse(req.body)
  if (hasInlineImage(input)) return res.status(400).json({ error: "Ảnh cần được tải lên dịch vụ lưu trữ trước khi đăng tin." })
  let lat = input.latitude ?? null
  let lng = input.longitude ?? null
  if (lat === null || lng === null) {
    const [inferredLat, inferredLng] = inferCoordinates(input.location)
    if (inferredLat !== null && inferredLng !== null) {
      lat = inferredLat
      lng = inferredLng
    }
  }
  const { rows } = await pool.query(`INSERT INTO listings(owner_id,title,description,price_vnd,deposit_text,area_m2,location,room_type,amenities,image_url,gallery,latitude,longitude,contact_phone,status)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'pending') RETURNING id`, [req.user.id, input.title, input.description, Math.round(input.priceValue * 1_000_000), input.deposit, input.areaValue, input.location, input.type, JSON.stringify(input.amenities), input.image, JSON.stringify(input.gallery || [input.image]), lat, lng, input.phone?.replace(/\s/g, "") || null])
  const created = await lookup(rows[0].id)
  res.status(201).json({ item: asListing(created.rows[0], true) })
})

router.patch("/:id", requireAuth, async (req, res) => {
  const found = await pool.query("SELECT * FROM listings WHERE id=$1", [req.params.id])
  if (!found.rows[0] || !canManage(req, found.rows[0])) return res.status(found.rows[0] ? 403 : 404).json({ error: found.rows[0] ? "Bạn không sở hữu tin này." : "Không tìm thấy tin phòng." })
  const input = listingUpdate.parse(req.body)
  if (hasInlineImage(input)) return res.status(400).json({ error: "Ảnh cần được tải lên dịch vụ lưu trữ trước khi lưu." })
  const old = found.rows[0]
  if (req.user.role !== "admin" && old.status === "rented") return res.status(409).json({ error: "Hãy kết thúc trạng thái đã thuê trước khi sửa tin." })
  let lat = input.latitude ?? old.latitude
  let lng = input.longitude ?? old.longitude
  if (lat === null || lng === null) {
    const [inferredLat, inferredLng] = inferCoordinates(input.location ?? old.location)
    if (inferredLat !== null && inferredLng !== null) {
      lat = inferredLat
      lng = inferredLng
    }
  }
  const { rows } = await pool.query(`UPDATE listings SET title=$2,location=$3,price_vnd=$4,area_m2=$5,room_type=$6,description=$7,amenities=$8,image_url=$9,gallery=$10,latitude=$11,longitude=$12,deposit_text=$13,contact_phone=$14,status=$15,updated_at=now()
    WHERE id=$1 AND ($16='admin' OR (owner_id=$17 AND status<>'rented')) RETURNING id`, [old.id, input.title ?? old.title, input.location ?? old.location, input.priceValue === undefined ? old.price_vnd : Math.round(input.priceValue * 1_000_000), input.areaValue ?? old.area_m2, input.type ?? old.room_type, input.description ?? old.description, JSON.stringify(input.amenities ?? old.amenities), input.image ?? old.image_url, JSON.stringify(input.gallery ?? old.gallery), lat, lng, input.deposit ?? old.deposit_text, input.phone === undefined ? old.contact_phone : input.phone.replace(/\s/g, "") || null, req.user.role === "admin" ? old.status : "pending", req.user.role, req.user.id])
  if (!rows[0]) return res.status(409).json({ error: "Tin đã thay đổi trạng thái. Vui lòng tải lại trang." })
  const updated = await lookup(rows[0].id)
  res.json({ item: asListing(updated.rows[0], true) })
})

router.patch("/:id/status", requireAuth, async (req, res) => {
  const input = z.object({ status: z.enum(["pending", "active", "hidden", "rented", "rejected"]), currentTenantId: z.string().nullable().optional(), note: z.string().max(1000).optional() }).parse(req.body)
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const found = await client.query("SELECT * FROM listings WHERE id=$1 FOR UPDATE", [req.params.id])
    const old = found.rows[0]
    if (!old || !canManage(req, old)) {
      await client.query("ROLLBACK")
      return res.status(old ? 403 : 404).json({ error: old ? "Bạn không sở hữu tin này." : "Không tìm thấy tin phòng." })
    }
    if (req.user.role === "admin" && input.status === "rejected" && !input.note?.trim()) {
      await client.query("ROLLBACK")
      return res.status(400).json({ error: "Vui lòng nhập lý do từ chối tin." })
    }
    const landlordTransitions = { active: ["hidden", "rented"], hidden: ["active", "rented"], rented: ["active", "hidden"] }
    if (req.user.role !== "admin" && !landlordTransitions[old.status]?.includes(input.status)) {
      await client.query("ROLLBACK")
      return res.status(403).json({ error: "Tin cần được quản trị viên duyệt trước khi thay đổi trạng thái này." })
    }
    if (input.status === "rented" && input.currentTenantId) {
      const tenant = await client.query("SELECT id FROM users WHERE id=$1 AND role='renter' AND status='active'", [input.currentTenantId])
      if (!tenant.rows[0]) {
        await client.query("ROLLBACK")
        return res.status(400).json({ error: "Người thuê hiện tại không hợp lệ." })
      }
    }
    await client.query("UPDATE listings SET status=$2,current_tenant_id=$3,moderation_note=$4,updated_at=now() WHERE id=$1", [req.params.id, input.status, input.status === "rented" ? (input.currentTenantId ?? old.current_tenant_id) : null, req.user.role === "admin" ? input.note ?? "" : old.moderation_note])
    if (req.user.role === "admin" && old.owner_id && old.status !== input.status && ["active", "rejected"].includes(input.status)) {
      await queueNotification(client, old.owner_id, input.status === "active" ? "Tin cho thuê đã được duyệt" : "Tin cho thuê cần chỉnh sửa", input.status === "active" ? `Tin “${old.title}” hiện đã được hiển thị.` : input.note || `Tin “${old.title}” chưa được duyệt. Vui lòng rà soát lại thông tin.`)
    }
    const { rows } = await client.query(`${listingSelect} WHERE l.id=$1`, [req.params.id])
    await client.query("COMMIT")
    await flushNotificationOutbox().catch(() => undefined)
    res.json({ item: asListing(rows[0], true) })
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
})

router.delete("/:id", requireAuth, async (req, res) => {
  const found = await pool.query("SELECT owner_id FROM listings WHERE id=$1", [req.params.id])
  if (!found.rows[0]) return res.status(404).json({ error: "Không tìm thấy tin phòng." })
  if (req.user.role !== "admin" && found.rows[0].owner_id !== req.user.id) return res.status(403).json({ error: "Bạn không sở hữu tin này." })
  await pool.query("DELETE FROM listings WHERE id=$1", [req.params.id])
  res.json({ message: "Đã xóa tin phòng." })
})

router.post("/:id/contact", async (req, res) => {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const updated = await client.query("UPDATE listings SET contacts=contacts+1 WHERE id=$1 AND status='active' RETURNING owner_id,contact_phone,source_url", [req.params.id])
    if (!updated.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Tin phòng không còn hiển thị." }) }
    await client.query("INSERT INTO property_interactions(listing_id,interaction_type) VALUES($1,'contact')", [req.params.id])
    let phone = updated.rows[0].contact_phone || ""
    if (!phone && updated.rows[0].owner_id) {
      const owner = await client.query("SELECT phone FROM users WHERE id=$1 AND status='active'", [updated.rows[0].owner_id])
      phone = owner.rows[0]?.phone || ""
    }
    await client.query("COMMIT")
    res.json({ phone })
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally { client.release() }
})

router.post("/:id/view", async (req, res) => {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const { rows } = await client.query("UPDATE listings SET views=views+1 WHERE id=$1 AND status='active' RETURNING views", [req.params.id])
    if (!rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Tin phòng không còn hiển thị." }) }
    await client.query("INSERT INTO property_interactions(listing_id,interaction_type) VALUES($1,'view')", [req.params.id])
    await client.query("COMMIT")
    res.json({ views: rows[0].views })
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally { client.release() }
})

router.get("/:id/reviews", async (req, res) => {
  const { rows } = await pool.query("SELECT r.id,r.listing_id,r.author_id,u.name AS author,left(u.name,2) AS initials,r.stars,r.text,r.created_at FROM reviews r JOIN users u ON u.id=r.author_id WHERE r.listing_id=$1 ORDER BY r.created_at DESC", [req.params.id])
  res.json({ items: rows.map((r) => ({ id: r.id, listingId: r.listing_id, authorId: r.author_id, author: r.author, initials: r.initials, stars: r.stars, text: r.text, createdAt: r.created_at })) })
})

router.post("/:id/reviews", requireAuth, requireRole("renter"), async (req, res) => {
  const input = z.object({ stars: z.number().int().min(1).max(5), text: z.string().trim().min(2).max(3000) }).parse(req.body)
  const rental = await pool.query("SELECT current_tenant_id FROM listings WHERE id=$1 AND status='rented'", [req.params.id])
  if (rental.rows[0]?.current_tenant_id !== req.user.id) return res.status(403).json({ error: "Chỉ người thuê đã được ghi nhận cho phòng mới có thể đánh giá." })
  const { rows } = await pool.query("INSERT INTO reviews(listing_id,author_id,stars,text) VALUES($1,$2,$3,$4) ON CONFLICT(listing_id,author_id) DO UPDATE SET stars=excluded.stars,text=excluded.text,updated_at=now() RETURNING *", [req.params.id, req.user.id, input.stars, input.text])
  res.status(201).json({ item: { id: rows[0].id, listingId: rows[0].listing_id, authorId: rows[0].author_id, stars: rows[0].stars, text: rows[0].text, createdAt: rows[0].created_at } })
})

router.delete("/:id/reviews/:reviewId", requireAuth, async (req, res) => {
  const result = await pool.query("DELETE FROM reviews WHERE id=$1 AND listing_id=$2 AND author_id=$3", [req.params.reviewId, req.params.id, req.user.id])
  if (!result.rowCount && req.user.role !== "admin") return res.status(404).json({ error: "Không tìm thấy đánh giá của bạn." })
  if (req.user.role === "admin") await pool.query("DELETE FROM reviews WHERE id=$1 AND listing_id=$2", [req.params.reviewId, req.params.id])
  res.json({ message: "Đã xóa đánh giá." })
})

export default router
