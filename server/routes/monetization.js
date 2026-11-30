import { Router } from "express"
import crypto from "node:crypto"
import { z } from "zod"
import { pool } from "../config/db.js"
import { requireAuth, requireRole } from "../middleware/auth.js"
import { queueNotification, flushNotificationOutbox } from "../services/notificationService.js"

const router = Router()

const DEFAULT_BANK = { bank: "MB", accountNumber: "0909000001", accountName: "TRO OI PLATFORM" }

async function getSettings(client = pool) {
  const { rows } = await client.query("SELECT key, value FROM platform_settings WHERE key IN ('commission_rate_percent', 'platform_bank')")
  const map = new Map(rows.map((r) => [r.key, r.value]))
  const rate = Number(map.get("commission_rate_percent") ?? 8)
  const bank = map.get("platform_bank") || DEFAULT_BANK
  return {
    commissionRatePercent: Number.isFinite(rate) ? Math.min(10, Math.max(5, rate)) : 8,
    platformBank: {
      bank: String(bank.bank || DEFAULT_BANK.bank),
      accountNumber: String(bank.accountNumber || DEFAULT_BANK.accountNumber),
      accountName: String(bank.accountName || DEFAULT_BANK.accountName),
    },
  }
}

function buildVietQrUrl(bankInfo, amountVnd, paymentRef) {
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.round(amountVnd))),
    addInfo: paymentRef,
    accountName: bankInfo.accountName,
  })
  return `https://img.vietqr.io/image/${encodeURIComponent(bankInfo.bank)}-${encodeURIComponent(bankInfo.accountNumber)}-compact2.png?${params.toString()}`
}

const asTransaction = (row, bankInfo) => ({
  id: row.id,
  txType: row.tx_type,
  listingId: row.listing_id ?? undefined,
  listingTitle: row.listing_title ?? undefined,
  userId: row.user_id ?? undefined,
  userName: row.user_name ?? undefined,
  packageId: row.package_id ?? undefined,
  packageName: row.package_name ?? undefined,
  grossAmountVnd: Number(row.gross_amount_vnd || 0),
  feeRatePercent: Number(row.fee_rate_percent || 0),
  feeAmountVnd: Number(row.fee_amount_vnd || 0),
  paymentMethod: row.payment_method,
  paymentRef: row.payment_ref,
  qrUrl: row.payment_method === "vietqr" && row.fee_amount_vnd > 0 ? buildVietQrUrl(bankInfo, Number(row.fee_amount_vnd), row.payment_ref) : undefined,
  note: row.note || "",
  status: row.status,
  createdAt: row.created_at,
  paidAt: row.paid_at ?? undefined,
})

const asAd = (row) => ({
  id: row.id,
  sponsorName: row.sponsor_name,
  title: row.title,
  description: row.description,
  imageUrl: row.image_url,
  targetUrl: row.target_url,
  placement: row.placement,
  monthlyFeeVnd: Number(row.monthly_fee_vnd || 0),
  clicks: Number(row.clicks || 0),
  status: row.status,
  startsAt: row.starts_at,
  endsAt: row.ends_at ?? undefined,
  createdAt: row.created_at,
})

async function activateVipForTransaction(client, tx) {
  if (!tx.package_id) return
  if (tx.tx_type === "vip_upgrade" && tx.listing_id) {
    const pkgRes = await client.query("SELECT id, duration_days, priority_weight, name FROM vip_packages WHERE id=$1", [tx.package_id])
    const pkg = pkgRes.rows[0]
    if (!pkg) return
    await client.query(
      `UPDATE listings
       SET is_vip = true,
           vip_package_id = $2,
           vip_priority = $3,
           vip_expires_at = GREATEST(COALESCE(vip_expires_at, now()), now()) + ($4 * interval '1 day'),
           updated_at = now()
       WHERE id = $1`,
      [tx.listing_id, pkg.id, pkg.priority_weight, pkg.duration_days],
    )
    return
  }
  if (tx.tx_type === "account_vip" && tx.user_id) {
    const [pkgRes, userRes] = await Promise.all([
      client.query("SELECT id, duration_days, tier_code, badge_label FROM vip_packages WHERE id=$1", [tx.package_id]),
      client.query("SELECT role FROM users WHERE id=$1", [tx.user_id]),
    ])
    const pkg = pkgRes.rows[0]
    const userRole = userRes.rows[0]?.role || "renter"
    if (!pkg) return
    const nextTier = pkg.tier_code === "vip_pro" ? "vip_pro" : "verified"
    const titlePrefix = userRole === "landlord" ? "Chủ trọ" : "Thành viên"
    const nextTitle = nextTier === "vip_pro" ? `${titlePrefix} VIP Pro` : `${titlePrefix} Xác thực`
    await client.query(
      `UPDATE users
       SET vip_tier = $2,
           vip_title = $3,
           vip_expires_at = GREATEST(COALESCE(vip_expires_at, now()), now()) + ($4 * interval '1 day'),
           updated_at = now()
       WHERE id = $1`,
      [tx.user_id, nextTier, nextTitle, pkg.duration_days],
    )
  }
}

router.get("/packages", async (_req, res) => {
  const [{ rows: packages }, settings] = await Promise.all([
    pool.query("SELECT id, name, duration_days, price_vnd, priority_weight, badge_label, description, scope, tier_code, perks FROM vip_packages WHERE status='active' ORDER BY priority_weight ASC"),
    getSettings(),
  ])
  const mapPkg = (p) => ({
    id: p.id,
    name: p.name,
    durationDays: p.duration_days,
    priceVnd: Number(p.price_vnd),
    priorityWeight: p.priority_weight,
    badgeLabel: p.badge_label,
    description: p.description,
    scope: p.scope || "listing",
    tierCode: p.tier_code || undefined,
    perks: Array.isArray(p.perks) ? p.perks : [],
  })
  res.json({
    packages: packages.filter((p) => (p.scope || "listing") === "listing").map(mapPkg),
    accountPackages: packages.filter((p) => p.scope === "account").map(mapPkg),
    ...settings,
    canSimulatePayment: process.env.NODE_ENV !== "production",
  })
})

router.get("/ads", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT * FROM partner_ads
     WHERE status='active'
       AND (starts_at IS NULL OR starts_at <= now())
       AND (ends_at IS NULL OR ends_at > now())
     ORDER BY created_at DESC`,
  )
  res.json({ items: rows.map(asAd) })
})

router.post("/ads/:id/click", async (req, res) => {
  const { rows } = await pool.query("UPDATE partner_ads SET clicks = clicks + 1 WHERE id=$1 AND status='active' RETURNING target_url, clicks", [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: "Không tìm thấy quảng cáo." })
  res.json({ targetUrl: rows[0].target_url, clicks: rows[0].clicks })
})

router.get("/my-transactions", requireAuth, async (req, res) => {
  const settings = await getSettings()
  const { rows } = await pool.query(
    `SELECT t.*, l.title AS listing_title, u.name AS user_name, vp.name AS package_name
     FROM revenue_transactions t
     LEFT JOIN listings l ON l.id = t.listing_id
     LEFT JOIN users u ON u.id = t.user_id
     LEFT JOIN vip_packages vp ON vp.id = t.package_id
     WHERE t.user_id = $1
     ORDER BY t.created_at DESC
     LIMIT 100`,
    [req.user.id],
  )
  res.json({ items: rows.map((r) => asTransaction(r, settings.platformBank)) })
})

router.post("/vip-orders", requireAuth, requireRole("landlord"), async (req, res) => {
  const input = z.object({ listingId: z.string().min(1), packageId: z.string().min(1) }).parse(req.body)
  const [listingRes, pkgRes, settings] = await Promise.all([
    pool.query("SELECT id, owner_id, title FROM listings WHERE id=$1", [input.listingId]),
    pool.query("SELECT * FROM vip_packages WHERE id=$1 AND status='active'", [input.packageId]),
    getSettings(),
  ])
  const listing = listingRes.rows[0]
  if (!listing) return res.status(404).json({ error: "Không tìm thấy tin phòng." })
  if (listing.owner_id !== req.user.id) return res.status(403).json({ error: "Bạn không sở hữu tin phòng này." })
  const pkg = pkgRes.rows[0]
  if (!pkg) return res.status(404).json({ error: "Gói VIP không tồn tại." })

  const ref = `TROOIVIP${crypto.randomBytes(3).toString("hex").toUpperCase()}`
  const client = await pool.connect()
  let created
  try {
    await client.query("BEGIN")
    const { rows } = await client.query(
      `INSERT INTO revenue_transactions(tx_type, listing_id, user_id, package_id, gross_amount_vnd, fee_rate_percent, fee_amount_vnd, payment_method, payment_ref, note, status)
       VALUES('vip_upgrade', $1, $2, $3, $4, 100, $4, 'vietqr', $5, $6, 'pending')
       RETURNING *`,
      [listing.id, req.user.id, pkg.id, pkg.price_vnd, ref, `Đăng ký ${pkg.name} cho tin “${listing.title}”`],
    )
    created = rows[0]
    await client.query(
      "INSERT INTO notification_outbox(user_id, title, detail) SELECT id, $1, $2 FROM users WHERE role='admin' AND status='active'",
      ["Yêu cầu nâng cấp VIP mới", `Chủ trọ đã tạo đơn ${pkg.name} (${ref}) cho tin “${listing.title}”.`],
    )
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  await flushNotificationOutbox().catch(() => undefined)
  res.status(201).json({
    item: asTransaction({ ...created, listing_title: listing.title, package_name: pkg.name }, settings.platformBank),
    platformBank: settings.platformBank,
  })
})

router.post("/account-vip-orders", requireAuth, requireRole("renter", "landlord"), async (req, res) => {
  const input = z.object({ packageId: z.string().min(1) }).parse(req.body)
  const [pkgRes, userRes, settings] = await Promise.all([
    pool.query("SELECT * FROM vip_packages WHERE id=$1 AND scope='account' AND status='active'", [input.packageId]),
    pool.query("SELECT id, name FROM users WHERE id=$1", [req.user.id]),
    getSettings(),
  ])
  const pkg = pkgRes.rows[0]
  if (!pkg) return res.status(404).json({ error: "Gói nâng cấp tài khoản không tồn tại." })
  const userName = userRes.rows[0]?.name || "Thành viên"
  const ref = `TROOIACC${crypto.randomBytes(3).toString("hex").toUpperCase()}`
  const client = await pool.connect()
  let created
  try {
    await client.query("BEGIN")
    const { rows } = await client.query(
      `INSERT INTO revenue_transactions(tx_type, user_id, package_id, gross_amount_vnd, fee_rate_percent, fee_amount_vnd, payment_method, payment_ref, note, status)
       VALUES('account_vip', $1, $2, $3, 100, $3, 'vietqr', $4, $5, 'pending')
       RETURNING *`,
      [req.user.id, pkg.id, pkg.price_vnd, ref, `Nâng cấp ${pkg.name} cho tài khoản ${userName}`],
    )
    created = rows[0]
    await client.query(
      "INSERT INTO notification_outbox(user_id, title, detail) SELECT id, $1, $2 FROM users WHERE role='admin' AND status='active'",
      ["Yêu cầu nâng cấp tài khoản VIP", `${userName} vừa tạo đơn ${pkg.name} (${ref}).`],
    )
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  await flushNotificationOutbox().catch(() => undefined)
  res.status(201).json({
    item: asTransaction({ ...created, user_name: userName, package_name: pkg.name }, settings.platformBank),
    platformBank: settings.platformBank,
  })
})

router.post("/commissions", requireAuth, requireRole("landlord", "renter"), async (req, res) => {
  const input = z.object({
    listingId: z.string().min(1),
    grossAmountVnd: z.coerce.number().positive().max(500_000_000),
    ratePercent: z.coerce.number().min(5).max(10).optional(),
    note: z.string().trim().max(500).optional(),
  }).parse(req.body)

  const [listingRes, userRes, settings] = await Promise.all([
    pool.query("SELECT id, owner_id, current_tenant_id, title FROM listings WHERE id=$1", [input.listingId]),
    pool.query("SELECT vip_tier, vip_expires_at FROM users WHERE id=$1", [req.user.id]),
    getSettings(),
  ])
  const listing = listingRes.rows[0]
  if (!listing) return res.status(404).json({ error: "Không tìm thấy tin phòng." })
  const isParticipant = listing.owner_id === req.user.id || listing.current_tenant_id === req.user.id
  if (!isParticipant && req.user.role !== "landlord") return res.status(403).json({ error: "Bạn không có quyền tạo phí giao dịch cho tin này." })

  const uRow = userRes.rows[0]
  const isVipPro = Boolean(uRow?.vip_tier === "vip_pro" && (!uRow.vip_expires_at || new Date(uRow.vip_expires_at) > new Date()))
  const baseRate = input.ratePercent ?? settings.commissionRatePercent
  const rate = isVipPro ? Math.max(5, baseRate - 2) : baseRate
  const feeAmount = Math.round((input.grossAmountVnd * rate) / 100)
  const ref = `TROOIFEE${crypto.randomBytes(3).toString("hex").toUpperCase()}`
  const { rows } = await pool.query(
    `INSERT INTO revenue_transactions(tx_type, listing_id, user_id, gross_amount_vnd, fee_rate_percent, fee_amount_vnd, payment_method, payment_ref, note, status)
     VALUES('booking_commission', $1, $2, $3, $4, $5, 'vietqr', $6, $7, 'pending')
     RETURNING *`,
    [
      listing.id,
      req.user.id,
      Math.round(input.grossAmountVnd),
      rate,
      feeAmount,
      ref,
      input.note || `Phí chiết khấu ${rate}% giao dịch cọc/chốt phòng “${listing.title}”`,
    ],
  )
  res.status(201).json({
    item: asTransaction({ ...rows[0], listing_title: listing.title }, settings.platformBank),
    platformBank: settings.platformBank,
  })
})

router.post("/transactions/:id/simulate-pay", requireAuth, async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({ error: "Chức năng giả lập chỉ khả dụng ở môi trường phát triển." })
  }
  const settings = await getSettings()
  const client = await pool.connect()
  let updated
  try {
    await client.query("BEGIN")
    const found = await client.query("SELECT * FROM revenue_transactions WHERE id=$1 FOR UPDATE", [req.params.id])
    const tx = found.rows[0]
    if (!tx) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Không tìm thấy giao dịch." }) }
    if (tx.user_id !== req.user.id && req.user.role !== "admin") {
      await client.query("ROLLBACK")
      return res.status(403).json({ error: "Bạn không sở hữu giao dịch này." })
    }
    if (tx.status === "paid") {
      await client.query("ROLLBACK")
      return res.json({ item: asTransaction(tx, settings.platformBank) })
    }
    const { rows } = await client.query(
      "UPDATE revenue_transactions SET status='paid', paid_at=now(), approved_by=$2 WHERE id=$1 RETURNING *",
      [tx.id, req.user.id],
    )
    updated = rows[0]
    await activateVipForTransaction(client, updated)
    if (updated.user_id) {
      await queueNotification(client, updated.user_id, "Thanh toán đã xác nhận", `Giao dịch ${updated.payment_ref} đã hoàn tất thanh toán.`)
    }
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  await flushNotificationOutbox().catch(() => undefined)
  res.json({ item: asTransaction(updated, settings.platformBank) })
})

// Admin routes
router.get("/admin/overview", requireAuth, requireRole("admin"), async (_req, res) => {
  const [settings, txRes, adsRes] = await Promise.all([
    getSettings(),
    pool.query(
      `SELECT t.*, l.title AS listing_title, u.name AS user_name, vp.name AS package_name
       FROM revenue_transactions t
       LEFT JOIN listings l ON l.id = t.listing_id
       LEFT JOIN users u ON u.id = t.user_id
       LEFT JOIN vip_packages vp ON vp.id = t.package_id
       ORDER BY t.created_at DESC
       LIMIT 200`,
    ),
    pool.query("SELECT * FROM partner_ads ORDER BY created_at DESC"),
  ])

  const transactions = txRes.rows.map((r) => asTransaction(r, settings.platformBank))
  const paid = transactions.filter((t) => t.status === "paid")
  const sumBy = (type) => paid.filter((t) => t.txType === type).reduce((acc, t) => acc + t.feeAmountVnd, 0)
  const vipRevenueVnd = sumBy("vip_upgrade") + sumBy("account_vip")
  const commissionRevenueVnd = sumBy("booking_commission")
  const adRevenueVnd = sumBy("partner_ad")

  res.json({
    summary: {
      totalPaidVnd: vipRevenueVnd + commissionRevenueVnd + adRevenueVnd,
      vipRevenueVnd,
      commissionRevenueVnd,
      adRevenueVnd,
      pendingCount: transactions.filter((t) => t.status === "pending").length,
      paidCount: paid.length,
    },
    ...settings,
    transactions,
    ads: adsRes.rows.map(asAd),
  })
})

router.patch("/admin/transactions/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const input = z.object({ status: z.enum(["paid", "rejected"]) }).parse(req.body)
  const settings = await getSettings()
  const client = await pool.connect()
  let updated
  try {
    await client.query("BEGIN")
    const found = await client.query("SELECT * FROM revenue_transactions WHERE id=$1 FOR UPDATE", [req.params.id])
    const tx = found.rows[0]
    if (!tx) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Không tìm thấy giao dịch." }) }
    if (tx.status !== "pending") {
      await client.query("ROLLBACK")
      return res.status(409).json({ error: "Giao dịch đã được xử lý trước đó." })
    }
    const { rows } = await client.query(
      "UPDATE revenue_transactions SET status=$2, paid_at=CASE WHEN $2='paid' THEN now() ELSE NULL END, approved_by=$3 WHERE id=$1 RETURNING *",
      [tx.id, input.status, req.user.id],
    )
    updated = rows[0]
    if (input.status === "paid") await activateVipForTransaction(client, updated)
    if (updated.user_id) {
      await queueNotification(
        client,
        updated.user_id,
        input.status === "paid" ? "Giao dịch đã được xác nhận" : "Giao dịch chưa được xác nhận",
        input.status === "paid"
          ? `Quản trị viên đã xác nhận giao dịch ${updated.payment_ref}.`
          : `Giao dịch ${updated.payment_ref} chưa hợp lệ hoặc chưa ghi nhận chuyển khoản.`,
      )
    }
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  await flushNotificationOutbox().catch(() => undefined)
  res.json({ item: asTransaction(updated, settings.platformBank) })
})

router.patch("/admin/settings", requireAuth, requireRole("admin"), async (req, res) => {
  const input = z.object({
    commissionRatePercent: z.coerce.number().min(5).max(10).optional(),
    platformBank: z.object({
      bank: z.string().trim().min(2).max(20),
      accountNumber: z.string().trim().min(4).max(30),
      accountName: z.string().trim().min(2).max(80),
    }).optional(),
  }).parse(req.body)

  if (input.commissionRatePercent !== undefined) {
    await pool.query(
      "INSERT INTO platform_settings(key, value, updated_at) VALUES('commission_rate_percent', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [JSON.stringify(input.commissionRatePercent)],
    )
  }
  if (input.platformBank) {
    await pool.query(
      "INSERT INTO platform_settings(key, value, updated_at) VALUES('platform_bank', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()",
      [JSON.stringify(input.platformBank)],
    )
  }
  res.json(await getSettings())
})

router.post("/admin/ads", requireAuth, requireRole("admin"), async (req, res) => {
  const input = z.object({
    sponsorName: z.string().trim().min(2).max(100),
    title: z.string().trim().min(4).max(180),
    description: z.string().trim().max(500).default(""),
    imageUrl: z.string().trim().max(2048).default("/images/ads/ad-cellphones.png"),
    targetUrl: z.string().url().max(2048),
    placement: z.enum(["home_banner", "search_sidebar"]).default("home_banner"),
    monthlyFeeVnd: z.coerce.number().min(0).max(500_000_000).default(0),
    status: z.enum(["active", "paused"]).default("active"),
  }).parse(req.body)

  const client = await pool.connect()
  let ad
  try {
    await client.query("BEGIN")
    const { rows } = await client.query(
      `INSERT INTO partner_ads(sponsor_name, title, description, image_url, target_url, placement, monthly_fee_vnd, status)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [input.sponsorName, input.title, input.description, input.imageUrl, input.targetUrl, input.placement, Math.round(input.monthlyFeeVnd), input.status],
    )
    ad = rows[0]
    if (input.monthlyFeeVnd > 0) {
      const ref = `TROOIAD${crypto.randomBytes(3).toString("hex").toUpperCase()}`
      await client.query(
        `INSERT INTO revenue_transactions(tx_type, user_id, gross_amount_vnd, fee_rate_percent, fee_amount_vnd, payment_method, payment_ref, note, status, paid_at, approved_by)
         VALUES('partner_ad', $1, $2, 100, $2, 'bank_transfer', $3, $4, 'paid', now(), $1)`,
        [req.user.id, Math.round(input.monthlyFeeVnd), ref, `Hợp đồng quảng cáo đối tác ${input.sponsorName}: ${input.title}`],
      )
    }
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
  res.status(201).json({ item: asAd(ad) })
})

router.patch("/admin/ads/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const input = z.object({
    sponsorName: z.string().trim().min(2).max(100).optional(),
    title: z.string().trim().min(4).max(180).optional(),
    description: z.string().trim().max(500).optional(),
    imageUrl: z.string().trim().max(2048).optional(),
    targetUrl: z.string().url().max(2048).optional(),
    placement: z.enum(["home_banner", "search_sidebar"]).optional(),
    monthlyFeeVnd: z.coerce.number().min(0).max(500_000_000).optional(),
    status: z.enum(["active", "paused"]).optional(),
  }).parse(req.body)

  const oldRes = await pool.query("SELECT * FROM partner_ads WHERE id=$1", [req.params.id])
  const old = oldRes.rows[0]
  if (!old) return res.status(404).json({ error: "Không tìm thấy quảng cáo." })

  const { rows } = await pool.query(
    `UPDATE partner_ads
     SET sponsor_name=$2, title=$3, description=$4, image_url=$5, target_url=$6, placement=$7, monthly_fee_vnd=$8, status=$9
     WHERE id=$1 RETURNING *`,
    [
      old.id,
      input.sponsorName ?? old.sponsor_name,
      input.title ?? old.title,
      input.description ?? old.description,
      input.imageUrl ?? old.image_url,
      input.targetUrl ?? old.target_url,
      input.placement ?? old.placement,
      input.monthlyFeeVnd !== undefined ? Math.round(input.monthlyFeeVnd) : old.monthly_fee_vnd,
      input.status ?? old.status,
    ],
  )
  res.json({ item: asAd(rows[0]) })
})

router.delete("/admin/ads/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const resDel = await pool.query("DELETE FROM partner_ads WHERE id=$1", [req.params.id])
  if (!resDel.rowCount) return res.status(404).json({ error: "Không tìm thấy quảng cáo." })
  res.json({ message: "Đã xóa quảng cáo." })
})

export default router
