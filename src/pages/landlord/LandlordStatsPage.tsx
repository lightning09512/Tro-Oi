import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { Button, Icon } from "@/components/common/legacy"
import { usePlatform } from "@/contexts/PlatformContext"
import useAuth from "@/hooks/useAuth"
import { useToast } from "@/contexts/ToastContext"
import {
  fetchMyTransactions,
  fetchVipPackages,
  formatVnd,
  simulatePayTransaction,
  type RevenueTransaction,
} from "@/services/monetizationService"

export default function LandlordStatsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { toast } = useToast()
  const { listings, refreshListings, connectionState, connectionError } = usePlatform()
  const [transactions, setTransactions] = useState<RevenueTransaction[]>([])
  const [canSimulate, setCanSimulate] = useState(false)
  const [busyTxId, setBusyTxId] = useState("")
  const loadTx = () => {
    void fetchMyTransactions().then(setTransactions).catch(() => setTransactions([]))
  }
  useEffect(() => {
    loadTx()
    void fetchVipPackages().then((r) => setCanSimulate(r.canSimulatePayment)).catch(() => undefined)
  }, [user?.id])
  const mine = useMemo(() => listings.filter((item) => item.ownerId === user?.id), [listings, user?.id])
  const totalViews = mine.reduce((total, item) => total + item.views, 0)
  const totalContacts = mine.reduce((total, item) => total + item.contacts, 0)
  const active = mine.filter((item) => item.status === "active").length
  const maxViews = Math.max(1, ...mine.map((item) => item.views))

  return (
    <main className="workspace-page management-page management-stats">
      <div className="container workspace-container">
        <div className="page-heading-row"><div><h1>Hiệu quả tin đăng</h1><p>Số liệu được tính từ hoạt động của các tin trong tài khoản này.</p></div><Button variant="outline" onClick={() => navigate("/chu-tro/quan-ly-tin")}>Quản lý tin</Button></div>
        {connectionState === "loading" && <p className="management-feedback" role="status">Đang tải thống kê…</p>}
        {connectionState === "error" && <p className="form-message error" role="alert">{connectionError}</p>}
        <section className="metric-grid">
          {[["Lượt xem", totalViews, "eye"], ["Lượt liên hệ", totalContacts, "chat"], ["Tin đang hiển thị", active, "building"], ["Tổng số tin", mine.length, "chart"]].map(([label, value, icon]) => <article className="metric-card" key={label}><span><Icon name={String(icon)} /></span><div><small>{label}</small><strong>{connectionState === "loading" || connectionState === "error" ? "—" : Number(value).toLocaleString("vi-VN")}</strong></div></article>)}
        </section>
        {connectionState === "loading" || connectionState === "error" ? null : mine.length ? (
          <section className="editor-card performance-card">
            <div className="editor-section-title"><div><h2>Lượt xem theo phòng</h2><p>So sánh lượt xem và số lần liên hệ của từng tin.</p></div></div>
            <div className="performance-list">
              {mine.map((item) => (
                <div className="performance-row" key={item.id}>
                  <div><strong>{item.title}</strong><small>{item.location} · {item.contacts} lượt liên hệ</small></div>
                  <span className="performance-track"><i style={{ width: `${Math.max(0, (item.views / maxViews) * 100)}%` }} /></span>
                  <b>{item.views}</b>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="empty-state">
            <span className="placeholder-icon"><Icon name="chart" size={28} /></span>
            <h2>Chưa có dữ liệu thống kê</h2>
            <p>Bạn chưa đăng phòng nào. Hãy đăng tin đầu tiên để theo dõi lượt xem và liên hệ từ người thuê.</p>
            <Button onClick={() => navigate("/chu-tro/dang-tin")}>Đăng phòng mới</Button>
          </section>
        )}

        <section className="editor-card performance-card" style={{ marginTop: "20px" }}>
          <div className="editor-section-title">
            <div>
              <h2>Giao dịch gói VIP &amp; phí chiết khấu</h2>
              <p>Theo dõi các khoản nâng cấp VIP đề xuất và phí chiết khấu nền tảng qua VietQR.</p>
            </div>
          </div>
          {transactions.length ? (
            <div style={{ display: "grid", gap: "10px" }}>
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: "1px solid #e2ece6",
                    background: "#ffffff",
                  }}
                >
                  <div style={{ minWidth: "220px", flex: 1 }}>
                    <div style={{ fontWeight: 700, color: "#1e293b" }}>
                      {tx.txType === "vip_upgrade" ? "Gói VIP Đề xuất" : "Phí chiết khấu"} · <code>{tx.paymentRef}</code>
                    </div>
                    <small style={{ color: "#64748b" }}>{tx.note}</small>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontWeight: 700, color: "#24613e" }}>{formatVnd(tx.feeAmountVnd)}</div>
                    <small style={{ color: tx.status === "paid" ? "#15803d" : tx.status === "rejected" ? "#b91c1c" : "#b45309" }}>
                      {tx.status === "paid" ? "Đã thanh toán" : tx.status === "rejected" ? "Đã từ chối" : "Chờ xác nhận"}
                    </small>
                  </div>
                  {canSimulate && tx.status === "pending" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busyTxId === tx.id}
                      onClick={async () => {
                        setBusyTxId(tx.id)
                        try {
                          await simulatePayTransaction(tx.id)
                          await refreshListings()
                          loadTx()
                          toast("Đã xác nhận thanh toán mẫu!", "success")
                        } catch (err) {
                          toast(err instanceof Error ? err.message : "Không thể xác nhận.", "error")
                        } finally {
                          setBusyTxId("")
                        }
                      }}
                    >
                      {busyTxId === tx.id ? "Đang xử lý…" : "Thanh toán mẫu (Dev)"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, color: "#64748b", fontSize: "14px" }}>
              Chưa có giao dịch gói VIP hoặc phí chiết khấu nào. Bạn có thể nâng cấp VIP tại trang Quản lý tin.
            </p>
          )}
        </section>
      </div>
    </main>
  )
}
