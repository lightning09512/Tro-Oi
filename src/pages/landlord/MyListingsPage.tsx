import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { useNavigate } from "react-router"
import { Button, Icon } from "@/components/common/legacy"
import { useToast } from "@/contexts/ToastContext"
import useAuth from "@/hooks/useAuth"
import { usePlatform, type ListingStatus, type RentalListing } from "@/contexts/PlatformContext"
import useDialogFocus from "@/hooks/useDialogFocus"
import {
  createCommissionOrder,
  createVipOrder,
  fetchVipPackages,
  formatVnd,
  simulatePayTransaction,
  type PlatformBankInfo,
  type RevenueTransaction,
  type VipPackage,
} from "@/services/monetizationService"

const statusLabels: Record<ListingStatus, string> = {
  pending: "Chờ duyệt",
  active: "Đang hiển thị",
  hidden: "Đang ẩn",
  rented: "Đã cho thuê",
  rejected: "Cần chỉnh sửa",
}

export default function MyListingsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { toast } = useToast()
  const { listings, users, saveListing, deleteListing, setListingStatus, refreshListings, connectionState, connectionError } = usePlatform()
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("all")
  const [rentedListing, setRentedListing] = useState<RentalListing | null>(null)
  const [currentTenantId, setCurrentTenantId] = useState("")
  const [recordCommission, setRecordCommission] = useState(true)
  const [commissionBaseVnd, setCommissionBaseVnd] = useState(0)
  const [vipPackages, setVipPackages] = useState<VipPackage[]>([])
  const [commissionRatePercent, setCommissionRatePercent] = useState(8)
  const [canSimulatePayment, setCanSimulatePayment] = useState(false)
  const [platformBank, setPlatformBank] = useState<PlatformBankInfo | null>(null)
  const [vipTargetListing, setVipTargetListing] = useState<RentalListing | null>(null)
  const [selectedPackageId, setSelectedPackageId] = useState("")
  const [activeTx, setActiveTx] = useState<RevenueTransaction | null>(null)
  const [vipBusy, setVipBusy] = useState(false)
  const [actionError, setActionError] = useState("")
  const [busyId, setBusyId] = useState("")
  const busyRef = useRef(false)
  const dialogRef = useRef<HTMLElement>(null)
  useDialogFocus(dialogRef, () => { if (!busyRef.current) setRentedListing(null) }, Boolean(rentedListing))
  useEffect(() => {
    void fetchVipPackages()
      .then((res) => {
        setVipPackages(res.packages)
        setSelectedPackageId((cur) => cur || res.packages[0]?.id || "")
        setCommissionRatePercent(res.commissionRatePercent)
        setPlatformBank(res.platformBank)
        setCanSimulatePayment(res.canSimulatePayment)
      })
      .catch(() => undefined)
  }, [])
  const mine = useMemo(() => listings.filter((item) => item.ownerId === user?.id), [listings, user?.id])
  const filtered = mine.filter((item) =>
    (!status || status === "all" || item.status === status) &&
    `${item.title} ${item.location}`.toLocaleLowerCase("vi").includes(query.toLocaleLowerCase("vi")),
  )
  const tenants = users.filter((item) => item.role === "renter" && item.status === "active")
  const updateStatus = async (item: RentalListing, nextStatus: ListingStatus) => {
    if (busyRef.current) return
    if (nextStatus === "rented") {
      setCurrentTenantId(item.currentTenantId ?? "")
      setCommissionBaseVnd(Math.round((item.priceValue || 1) * 1_000_000))
      setRecordCommission(true)
      setRentedListing(item)
      return
    }
    if (!window.confirm(`Cập nhật “${item.title}” sang trạng thái “${statusLabels[nextStatus]}”?`)) return
    setActionError("")
    busyRef.current = true
    setBusyId(item.id)
    try {
      if (item.status === "rejected" && nextStatus === "pending") await saveListing(item)
      else await setListingStatus(item.id, nextStatus)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Không thể cập nhật trạng thái tin.")
    } finally {
      busyRef.current = false
      setBusyId("")
    }
  }
  const markAsRented = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!rentedListing || !currentTenantId || busyRef.current) return
    setActionError("")
    busyRef.current = true
    setBusyId(rentedListing.id)
    try {
      await setListingStatus(rentedListing.id, "rented", currentTenantId)
      if (recordCommission && commissionBaseVnd > 0) {
        const feeRes = await createCommissionOrder({
          listingId: rentedListing.id,
          grossAmountVnd: commissionBaseVnd,
          ratePercent: commissionRatePercent,
        })
        setPlatformBank(feeRes.platformBank)
        setActiveTx(feeRes.item)
        toast("Đã cập nhật đã thuê và tạo mã VietQR phí chiết khấu.", "success")
      }
      setRentedListing(null)
      setCurrentTenantId("")
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Không thể ghi nhận người thuê.")
    } finally {
      busyRef.current = false
      setBusyId("")
    }
  }

  return (
    <main className="workspace-page management-page management-listings">
      <div className="container workspace-container">
        <div className="page-heading-row">
          <div>
            <h1>Tin cho thuê của tôi</h1>
            <p>Theo dõi trạng thái kiểm duyệt, cập nhật phòng và ghi nhận người thuê.</p>
          </div>
          <div className="page-heading-actions">
            <Button variant="outline" icon="chart" onClick={() => navigate("/chu-tro/thong-ke")}>
              Xem thống kê
            </Button>
            <Button icon="plus" onClick={() => navigate("/chu-tro/dang-tin")}>
              Đăng phòng mới
            </Button>
          </div>
        </div>

        <div className="workspace-toolbar">
          <label className="workspace-search">
            <Icon name="search" />
            <input aria-label="Tìm tin cho thuê của tôi" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tên phòng hoặc khu vực" autoComplete="off" spellCheck={false} />
          </label>
          <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Lọc trạng thái tin">
            <option value="all">Tất cả trạng thái</option>
            {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
          <span>{filtered.length} tin</span>
        </div>

        {actionError && <p className="form-message error" role="alert">{actionError}</p>}

        {connectionState === "loading" ? <div className="management-feedback" role="status">Đang tải tin cho thuê…</div> : connectionState === "error" ? <p className="form-message error" role="alert">{connectionError || "Không tải được tin đăng. Hãy tải lại trang để thử lại."}</p> : filtered.length ? (
          <div className="owned-listings">
            {filtered.map((item) => (
              <article className="owned-listing" key={item.id}>
                <img src={item.image} alt={item.title} />
                <div className="owned-listing-main">
                  <div className="owned-listing-meta">
                    <span className={`status-pill status-${item.status}`}>{statusLabels[item.status]}</span>
                    {item.isVip && (
                      <span
                        className="status-pill"
                        style={{ background: "#fef3c7", color: "#b45309", border: "1px solid #f59e0b", fontWeight: 700 }}
                      >
                        ★ {item.vipBadge || "VIP"}
                      </span>
                    )}
                    <span>{item.type}</span>
                  </div>
                  <h2>{item.title}</h2>
                  <p><Icon name="pin" size={15} /> {item.location} <span>·</span> {item.area}</p>
                  <strong>{item.price}<small>/tháng</small></strong>
                  {item.isVip && item.vipExpiresAt && (
                    <small className="review-note" style={{ color: "#b45309" }}>
                      VIP hiệu lực đến {new Date(item.vipExpiresAt).toLocaleDateString("vi-VN")}
                    </small>
                  )}
                  {item.status === "rejected" && <small className="review-note">Tin cần bổ sung thông tin trước khi đăng lại.</small>}
                  {item.status === "rented" && <small className="review-note">Người thuê hiện tại: {users.find((person) => person.id === item.currentTenantId)?.name ?? "Chưa ghi nhận"}</small>}
                </div>
                <div
                  className="owned-listing-stats"
                  onClick={() => navigate("/chu-tro/thong-ke")}
                  title="Nhấn để xem trang thống kê chi tiết"
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      navigate("/chu-tro/thong-ke")
                    }
                  }}
                >
                  <div className="owned-stat-item is-views">
                    <span className="owned-stat-icon">
                      <Icon name="eye" size={14} />
                    </span>
                    <div className="owned-stat-info">
                      <b>{Number(item.views || 0).toLocaleString("vi-VN")}</b>
                      <small>lượt xem</small>
                    </div>
                  </div>
                  <div className="owned-stat-item is-contacts">
                    <span className="owned-stat-icon">
                      <Icon name="chat" size={14} />
                    </span>
                    <div className="owned-stat-info">
                      <b>{Number(item.contacts || 0).toLocaleString("vi-VN")}</b>
                      <small>liên hệ</small>
                    </div>
                  </div>
                </div>
                <fieldset className="owned-listing-actions" disabled={Boolean(busyId)} aria-label={`Thao tác với ${item.title}`}>
                  <button className="secondary-action" onClick={() => navigate(`/phong/${item.id}`)} title="Xem chi tiết tin phòng"><Icon name="eye" size={16} /> Xem tin</button>
                  <button className="secondary-action" onClick={() => navigate(`/chu-tro/tin/${item.id}/chinh-sua`)}><Icon name="edit" size={16} /> Sửa tin</button>
                  {item.status === "active" && (
                    <button
                      type="button"
                      className="secondary-action"
                      style={{ borderColor: "#f59e0b", color: "#b45309", background: "#fffbeb" }}
                      onClick={() => {
                        setVipTargetListing(item)
                        setActiveTx(null)
                      }}
                    >
                      ★ {item.isVip ? "Gia hạn đề xuất" : "Đề xuất quảng cáo"}
                    </button>
                  )}
                  <select
                    aria-label={`Cập nhật trạng thái: ${item.title}`}
                    value={item.status}
                    disabled={item.status === "pending" || Boolean(busyId)}
                    onChange={(event) => void updateStatus(item, event.target.value as ListingStatus)}
                  >
                    {(item.status === "pending"
                      ? ["pending"]
                      : item.status === "rejected"
                        ? ["rejected", "pending"]
                        : ["active", "hidden", "rented"]
                    ).map((value) => <option value={value} key={value}>{item.status === "rejected" && value === "pending" ? "Gửi lại duyệt" : statusLabels[value as ListingStatus]}</option>)}
                  </select>
                  <button className="danger-action" onClick={() => {
                    if (window.confirm(`Xóa tin “${item.title}”?`)) {
                      if (busyRef.current) return
                      busyRef.current = true
                      setBusyId(item.id)
                      deleteListing(item.id)
                        .then(() => toast("Đã xóa tin cho thuê.", "info"))
                        .catch((error: unknown) => setActionError(error instanceof Error ? error.message : "Không thể xóa tin."))
                        .finally(() => { busyRef.current = false; setBusyId("") })
                    }
                  }}><Icon name="trash" size={16} /> Xóa</button>
                  {busyId === item.id && <small role="status">Đang cập nhật…</small>}
                </fieldset>
              </article>
            ))}
          </div>
        ) : (
          <section className="empty-state">
            <span className="placeholder-icon"><Icon name="building" size={28} /></span>
            <h2>{mine.length ? "Không tìm thấy tin phù hợp" : "Bạn chưa đăng phòng nào"}</h2>
            <p>{mine.length ? "Thử tìm kiếm với từ khóa khác hoặc chuyển bộ lọc sang “Tất cả trạng thái”." : "Đăng tin đầu tiên để người đang tìm phòng trong khu vực biết đến chỗ ở của bạn và dễ dàng liên hệ."}</p>
            <Button type="button" onClick={() => mine.length ? (setQuery(""), setStatus("all")) : navigate("/chu-tro/dang-tin")}>{mine.length ? "Xóa bộ lọc" : "Đăng phòng mới"}</Button>
          </section>
        )}
      </div>
      {rentedListing && <div className="dialog-backdrop"><section ref={dialogRef} className="action-dialog" role="dialog" aria-modal="true" aria-labelledby="rented-title"><button className="dialog-close" disabled={Boolean(busyId)} onClick={() => setRentedListing(null)} aria-label="Đóng"><Icon name="close"/></button><h2 id="rented-title">Đánh dấu đã cho thuê</h2><p className="dialog-target">{rentedListing.title}<br/>Chọn tài khoản người thuê hiện tại để họ có thể gửi đánh giá cho phòng.</p><form className="dialog-form" onSubmit={markAsRented}><label className="form-field"><span>Người thuê hiện tại <b>*</b></span><select required value={currentTenantId} onChange={(event) => setCurrentTenantId(event.target.value)}><option value="">Chọn người thuê</option>{tenants.map((tenant) => <option value={tenant.id} key={tenant.id}>{tenant.name} · {tenant.email}</option>)}</select>{!tenants.length && <small>Chưa có tài khoản người thuê đang hoạt động để ghi nhận.</small>}</label><label className="form-field" style={{ flexDirection: "row", alignItems: "center", gap: "8px" }}><input type="checkbox" checked={recordCommission} onChange={(e) => setRecordCommission(e.target.checked)} /><span>Tạo mã VietQR phí chiết khấu nền tảng ({commissionRatePercent}%)</span></label>{recordCommission && <label className="form-field"><span>Giá trị tiền cọc / tháng đầu (VNĐ)</span><input type="number" min={100000} step={100000} value={commissionBaseVnd} onChange={(e) => setCommissionBaseVnd(Number(e.target.value) || 0)} /><small>Phí nền tảng tạm tính ({commissionRatePercent}%): <b>{formatVnd(Math.round((commissionBaseVnd * commissionRatePercent) / 100))}</b></small></label>}{actionError && <p className="form-message error" role="alert">{actionError}</p>}<div className="dialog-actions"><Button type="button" variant="outline" disabled={Boolean(busyId)} onClick={() => setRentedListing(null)}>Hủy</Button><Button icon="check" disabled={Boolean(busyId) || !currentTenantId}>{busyId ? "Đang lưu…" : "Lưu trạng thái"}</Button></div></form></section></div>}

      {(vipTargetListing || activeTx) && (
        <div className="dialog-backdrop">
          <section className="action-dialog" role="dialog" aria-modal="true" aria-labelledby="vip-modal-title" style={{ maxWidth: "520px" }}>
            <button
              className="dialog-close"
              disabled={vipBusy}
              onClick={() => { setVipTargetListing(null); setActiveTx(null) }}
              aria-label="Đóng"
            >
              <Icon name="close" />
            </button>
            <h2 id="vip-modal-title">
              {activeTx?.txType === "booking_commission" ? "Thanh toán phí chiết khấu nền tảng" : "Đề xuất quảng cáo tin đăng"}
            </h2>
            {vipTargetListing && !activeTx && (
              <>
                <p className="dialog-target">{vipTargetListing.title}</p>
                <div style={{ display: "grid", gap: "10px", margin: "12px 0" }}>
                  {vipPackages.map((pkg) => (
                    <label
                      key={pkg.id}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "10px",
                        padding: "12px",
                        borderRadius: "12px",
                        border: selectedPackageId === pkg.id ? "2px solid #24613e" : "1px solid #d5e2da",
                        background: selectedPackageId === pkg.id ? "#f1f8f4" : "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="radio"
                        name="vipPackage"
                        checked={selectedPackageId === pkg.id}
                        onChange={() => setSelectedPackageId(pkg.id)}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                          <span>{pkg.name}</span>
                          <span style={{ color: "#24613e" }}>{formatVnd(pkg.priceVnd)}</span>
                        </div>
                        <small style={{ color: "#5f6e66" }}>{pkg.description}</small>
                      </div>
                    </label>
                  ))}
                </div>
                <div className="dialog-actions">
                  <Button type="button" variant="outline" disabled={vipBusy} onClick={() => setVipTargetListing(null)}>Hủy</Button>
                  <Button
                    type="button"
                    disabled={vipBusy || !selectedPackageId}
                    onClick={async () => {
                      if (!vipTargetListing || !selectedPackageId) return
                      setVipBusy(true)
                      try {
                        const res = await createVipOrder(vipTargetListing.id, selectedPackageId)
                        setPlatformBank(res.platformBank)
                        setActiveTx(res.item)
                        toast("Đã tạo mã VietQR thanh toán gói VIP.", "success")
                      } catch (err) {
                        toast(err instanceof Error ? err.message : "Không thể tạo đơn VIP.", "error")
                      } finally {
                        setVipBusy(false)
                      }
                    }}
                  >
                    {vipBusy ? "Đang tạo mã…" : "Tạo mã VietQR thanh toán"}
                  </Button>
                </div>
              </>
            )}

            {activeTx && (
              <div style={{ display: "grid", gap: "12px", textAlign: "center", marginTop: "8px" }}>
                <p style={{ margin: 0, fontSize: "14px", color: "#475569" }}>{activeTx.note}</p>
                {activeTx.qrUrl && (
                  <img
                    src={activeTx.qrUrl}
                    alt={`VietQR ${activeTx.paymentRef}`}
                    style={{ width: "240px", margin: "0 auto", borderRadius: "12px", border: "1px solid #e2e8f0" }}
                  />
                )}
                <div style={{ background: "#f8fafc", padding: "10px 12px", borderRadius: "10px", fontSize: "13px", textAlign: "left" }}>
                  <div><b>Số tiền:</b> {formatVnd(activeTx.feeAmountVnd)}</div>
                  <div><b>Nội dung CK:</b> <code>{activeTx.paymentRef}</code></div>
                  {platformBank && <div><b>Tài khoản nhận:</b> {platformBank.bank} · {platformBank.accountNumber} ({platformBank.accountName})</div>}
                  <div><b>Trạng thái:</b> {activeTx.status === "paid" ? "Đã thanh toán" : "Chờ Admin xác nhận"}</div>
                </div>
                <div className="dialog-actions" style={{ justifyContent: "center" }}>
                  <Button type="button" variant="outline" onClick={() => { setVipTargetListing(null); setActiveTx(null) }}>Đóng</Button>
                  {canSimulatePayment && activeTx.status === "pending" && (
                    <Button
                      type="button"
                      disabled={vipBusy}
                      onClick={async () => {
                        setVipBusy(true)
                        try {
                          const res = await simulatePayTransaction(activeTx.id)
                          setActiveTx(res.item)
                          await refreshListings()
                          toast("Đã xác nhận thanh toán mẫu và kích hoạt thành công!", "success")
                        } catch (err) {
                          toast(err instanceof Error ? err.message : "Không thể xác nhận thanh toán.", "error")
                        } finally {
                          setVipBusy(false)
                        }
                      }}
                    >
                      {vipBusy ? "Đang xử lý…" : "Xác nhận thanh toán mẫu (Dev)"}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
