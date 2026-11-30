import { useEffect, useState, type FormEvent } from "react"
import { Button, Icon } from "@/components/common/legacy"
import { useToast } from "@/contexts/ToastContext"
import {
  createPartnerAd,
  deletePartnerAd,
  fetchAdminMonetizationOverview,
  formatVnd,
  reviewAdminTransaction,
  updateMonetizationSettings,
  updatePartnerAd,
  type AdminMonetizationOverview,
  type PartnerAd,
} from "@/services/monetizationService"

const txTypeLabel: Record<string, string> = {
  vip_upgrade: "Gói VIP đẩy tin",
  account_vip: "VIP Tài khoản (Tick xanh)",
  booking_commission: "Chiết khấu đặt cọc",
  partner_ad: "Quảng cáo đối tác",
}

const txStatusLabel: Record<string, string> = {
  pending: "Chờ xác nhận",
  paid: "Đã thanh toán",
  rejected: "Từ chối",
}

export default function AdminMonetizationPage() {
  const { toast } = useToast()
  const [data, setData] = useState<AdminMonetizationOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busyId, setBusyId] = useState("")

  const [ratePercent, setRatePercent] = useState(8)
  const [bankCode, setBankCode] = useState("MB")
  const [accountNumber, setAccountNumber] = useState("")
  const [accountName, setAccountName] = useState("")
  const [savingSettings, setSavingSettings] = useState(false)

  const [sponsorName, setSponsorName] = useState("")
  const [adTitle, setAdTitle] = useState("")
  const [adDesc, setAdDesc] = useState("")
  const [adImage, setAdImage] = useState("/images/ads/ad-cellphones.png")
  const [adUrl, setAdUrl] = useState("https://")
  const [adPlacement, setAdPlacement] = useState<PartnerAd["placement"]>("home_banner")
  const [adFee, setAdFee] = useState(1000000)
  const [savingAd, setSavingAd] = useState(false)

  const load = async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetchAdminMonetizationOverview()
      setData(res)
      setRatePercent(res.commissionRatePercent)
      setBankCode(res.platformBank.bank)
      setAccountNumber(res.platformBank.accountNumber)
      setAccountName(res.platformBank.accountName)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được dữ liệu doanh thu.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const handleReviewTx = async (id: string, status: "paid" | "rejected") => {
    setBusyId(id)
    try {
      await reviewAdminTransaction(id, status)
      toast(status === "paid" ? "Đã xác nhận thanh toán và kích hoạt quyền lợi." : "Đã từ chối giao dịch.", "success")
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : "Không thể xử lý giao dịch.", "error")
    } finally {
      setBusyId("")
    }
  }

  const handleSaveSettings = async (event: FormEvent) => {
    event.preventDefault()
    setSavingSettings(true)
    try {
      await updateMonetizationSettings({
        commissionRatePercent: ratePercent,
        platformBank: { bank: bankCode, accountNumber, accountName },
      })
      toast("Đã lưu cấu hình tỷ lệ chiết khấu và tài khoản VietQR.", "success")
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : "Không thể lưu cấu hình.", "error")
    } finally {
      setSavingSettings(false)
    }
  }

  const handleCreateAd = async (event: FormEvent) => {
    event.preventDefault()
    setSavingAd(true)
    try {
      await createPartnerAd({
        sponsorName,
        title: adTitle,
        description: adDesc,
        imageUrl: adImage,
        targetUrl: adUrl,
        placement: adPlacement,
        monthlyFeeVnd: adFee,
        status: "active",
      })
      setSponsorName("")
      setAdTitle("")
      setAdDesc("")
      setAdUrl("https://")
      toast("Đã thêm quảng cáo đối tác mới.", "success")
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : "Không thể tạo quảng cáo.", "error")
    } finally {
      setSavingAd(false)
    }
  }

  if (loading && !data) {
    return <main className="admin-resource-page"><div className="management-feedback">Đang tải dữ liệu doanh thu &amp; quảng cáo…</div></main>
  }

  if (error && !data) {
    return <main className="admin-resource-page"><p className="form-message error">{error}</p></main>
  }

  const summary = data?.summary

  return (
    <main className="admin-resource-page management-page" style={{ display: "grid", gap: "20px" }}>
      <div className="page-heading-row">
        <div>
          <h1>Doanh thu, Gói VIP &amp; Quảng cáo</h1>
          <p>Quản lý doanh thu gói VIP đẩy tin, phí chiết khấu 5–10% và quảng cáo đối tác bên ngoài.</p>
        </div>
        <Button variant="outline" onClick={() => void load()}>Làm mới</Button>
      </div>

      {summary && (
        <section className="metric-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          <article className="metric-card">
            <span><Icon name="chart" /></span>
            <div style={{ minWidth: 0 }}><small>Tổng doanh thu đã thu</small><strong style={{ fontSize: "20px" }}>{formatVnd(summary.totalPaidVnd)}</strong></div>
          </article>
          <article className="metric-card">
            <span><Icon name="building" /></span>
            <div style={{ minWidth: 0 }}><small>Doanh thu Gói VIP</small><strong style={{ fontSize: "20px" }}>{formatVnd(summary.vipRevenueVnd)}</strong></div>
          </article>
          <article className="metric-card">
            <span><Icon name="shield-check" /></span>
            <div style={{ minWidth: 0 }}><small>Phí chiết khấu ({data?.commissionRatePercent ?? 8}%)</small><strong style={{ fontSize: "20px" }}>{formatVnd(summary.commissionRevenueVnd)}</strong></div>
          </article>
          <article className="metric-card">
            <span><Icon name="eye" /></span>
            <div style={{ minWidth: 0 }}><small>Quảng cáo đối tác</small><strong style={{ fontSize: "20px" }}>{formatVnd(summary.adRevenueVnd)}</strong></div>
          </article>
        </section>
      )}

      <section className="editor-card" style={{ padding: "18px" }}>
        <h2 style={{ marginTop: 0 }}>Cấu hình chiết khấu (5–10%) &amp; Tài khoản nhận VietQR</h2>
        <form onSubmit={handleSaveSettings} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", alignItems: "end" }}>
          <label className="form-field">
            <span>Tỷ lệ chiết khấu (%)</span>
            <input type="number" min={5} max={10} step={0.5} value={ratePercent} onChange={(e) => setRatePercent(Number(e.target.value))} required />
          </label>
          <label className="form-field">
            <span>Ngân hàng VietQR</span>
            <input type="text" value={bankCode} onChange={(e) => setBankCode(e.target.value)} required />
          </label>
          <label className="form-field">
            <span>Số tài khoản</span>
            <input type="text" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} required />
          </label>
          <label className="form-field">
            <span>Chủ tài khoản</span>
            <input type="text" value={accountName} onChange={(e) => setAccountName(e.target.value)} required />
          </label>
          <Button disabled={savingSettings}>{savingSettings ? "Đang lưu…" : "Lưu cấu hình"}</Button>
        </form>
      </section>

      <section className="editor-card" style={{ padding: "18px" }}>
        <h2 style={{ marginTop: 0 }}>Duyệt giao dịch VIP &amp; Chiết khấu ({summary?.pendingCount ?? 0} chờ xử lý)</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #e2e8f0", color: "#475569" }}>
                <th style={{ padding: "8px" }}>Mã CK</th>
                <th style={{ padding: "8px" }}>Loại</th>
                <th style={{ padding: "8px" }}>Nội dung / Người dùng</th>
                <th style={{ padding: "8px" }}>Số tiền thu</th>
                <th style={{ padding: "8px" }}>Trạng thái</th>
                <th style={{ padding: "8px" }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {(data?.transactions ?? []).map((tx) => (
                <tr key={tx.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={{ padding: "8px" }}><code>{tx.paymentRef}</code></td>
                  <td style={{ padding: "8px" }}>{txTypeLabel[tx.txType] ?? tx.txType}</td>
                  <td style={{ padding: "8px" }}>
                    <div style={{ fontWeight: 600 }}>{tx.userName || "Đối tác"}</div>
                    <small style={{ color: "#64748b" }}>{tx.note}</small>
                  </td>
                  <td style={{ padding: "8px", fontWeight: 700, color: "#24613e" }}>
                    {formatVnd(tx.feeAmountVnd)}
                    {tx.txType === "booking_commission" && <small style={{ display: "block", color: "#64748b", fontWeight: 400 }}>{tx.feeRatePercent}% trên {formatVnd(tx.grossAmountVnd)}</small>}
                  </td>
                  <td style={{ padding: "8px" }}>{txStatusLabel[tx.status] ?? tx.status}</td>
                  <td style={{ padding: "8px" }}>
                    {tx.status === "pending" ? (
                      <div style={{ display: "flex", gap: "6px" }}>
                        <Button type="button" disabled={busyId === tx.id} onClick={() => void handleReviewTx(tx.id, "paid")}>Duyệt tiền</Button>
                        <Button type="button" variant="outline" disabled={busyId === tx.id} onClick={() => void handleReviewTx(tx.id, "rejected")}>Từ chối</Button>
                      </div>
                    ) : (
                      <small style={{ color: "#64748b" }}>Hoàn tất</small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="editor-card" style={{ padding: "18px", display: "grid", gap: "16px" }}>
        <h2 style={{ margin: 0 }}>Quản lý Quảng cáo đối tác bên ngoài</h2>
        <form onSubmit={handleCreateAd} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", alignItems: "end", background: "#f8fafc", padding: "12px", borderRadius: "12px" }}>
          <label className="form-field"><span>Nhà tài trợ</span><input required value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} placeholder="VD: Giao Hàng Nhanh" /></label>
          <label className="form-field"><span>Tiêu đề quảng cáo</span><input required value={adTitle} onChange={(e) => setAdTitle(e.target.value)} placeholder="VD: Giảm 30% chuyển trọ" /></label>
          <label className="form-field"><span>Mô tả ngắn</span><input value={adDesc} onChange={(e) => setAdDesc(e.target.value)} placeholder="Nội dung ngắn" /></label>
          <label className="form-field"><span>Link đích (URL)</span><input type="url" required value={adUrl} onChange={(e) => setAdUrl(e.target.value)} /></label>
          <label className="form-field"><span>Ảnh banner</span><input value={adImage} onChange={(e) => setAdImage(e.target.value)} /></label>
          <label className="form-field">
            <span>Vị trí</span>
            <select value={adPlacement} onChange={(e) => setAdPlacement(e.target.value as PartnerAd["placement"])}>
              <option value="home_banner">Trang chủ</option>
              <option value="search_sidebar">Trang tìm phòng</option>
            </select>
          </label>
          <label className="form-field"><span>Phí tài trợ (VNĐ)</span><input type="number" min={0} step={100000} value={adFee} onChange={(e) => setAdFee(Number(e.target.value) || 0)} /></label>
          <Button disabled={savingAd}>{savingAd ? "Đang thêm…" : "Thêm quảng cáo"}</Button>
        </form>

        <div style={{ display: "grid", gap: "10px" }}>
          {(data?.ads ?? []).map((ad) => (
            <div key={ad.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px", padding: "12px", border: "1px solid #e2e8f0", borderRadius: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flex: 1, minWidth: "240px" }}>
                <img src={ad.imageUrl || "/images/ads/ad-cellphones.png"} alt={ad.sponsorName} style={{ width: "64px", height: "48px", objectFit: "cover", borderRadius: "8px" }} />
                <div>
                  <div style={{ fontWeight: 700 }}>{ad.sponsorName} · {ad.title}</div>
                  <small style={{ color: "#64748b" }}>{ad.targetUrl} · {ad.clicks} lượt click · {formatVnd(ad.monthlyFeeVnd)}/tháng</small>
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    await updatePartnerAd(ad.id, { status: ad.status === "active" ? "paused" : "active" })
                    toast("Đã cập nhật trạng thái quảng cáo.", "success")
                    await load()
                  }}
                >
                  {ad.status === "active" ? "Tạm dừng" : "Kích hoạt"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    if (!window.confirm(`Xóa quảng cáo "${ad.title}"?`)) return
                    await deletePartnerAd(ad.id)
                    toast("Đã xóa quảng cáo.", "info")
                    await load()
                  }}
                >
                  Xóa
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}
