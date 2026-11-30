import { apiRequest, isApiMode } from "@/services/apiClient"

export interface VipPackage {
  id: string
  name: string
  durationDays: number
  priceVnd: number
  priorityWeight: number
  badgeLabel: string
  description: string
  scope?: "listing" | "account"
  tierCode?: "verified" | "vip_pro"
  perks?: string[]
}

export interface PlatformBankInfo {
  bank: string
  accountNumber: string
  accountName: string
}

export interface RevenueTransaction {
  id: string
  txType: "vip_upgrade" | "account_vip" | "booking_commission" | "partner_ad"
  listingId?: string
  listingTitle?: string
  userId?: string
  userName?: string
  packageId?: string
  packageName?: string
  grossAmountVnd: number
  feeRatePercent: number
  feeAmountVnd: number
  paymentMethod: string
  paymentRef: string
  qrUrl?: string
  note: string
  status: "pending" | "paid" | "rejected"
  createdAt: string
  paidAt?: string
}

export interface PartnerAd {
  id: string
  sponsorName: string
  title: string
  description: string
  imageUrl: string
  targetUrl: string
  placement: "home_banner" | "search_sidebar"
  monthlyFeeVnd: number
  clicks: number
  status: "active" | "paused"
  startsAt: string
  endsAt?: string
  createdAt: string
}

export interface MonetizationPackagesResponse {
  packages: VipPackage[]
  accountPackages: VipPackage[]
  commissionRatePercent: number
  platformBank: PlatformBankInfo
  canSimulatePayment: boolean
}

export interface AdminMonetizationOverview {
  summary: {
    totalPaidVnd: number
    vipRevenueVnd: number
    commissionRevenueVnd: number
    adRevenueVnd: number
    pendingCount: number
    paidCount: number
  }
  commissionRatePercent: number
  platformBank: PlatformBankInfo
  transactions: RevenueTransaction[]
  ads: PartnerAd[]
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")}đ`
}

export async function fetchVipPackages(): Promise<MonetizationPackagesResponse> {
  if (!isApiMode) {
    return {
      packages: [
        { id: "vip-7d", name: "VIP Cơ bản (7 ngày)", durationDays: 7, priceVnd: 49000, priorityWeight: 10, badgeLabel: "VIP Đề xuất", description: "Đẩy tin lên đầu danh sách đề xuất trong 7 ngày." },
        { id: "vip-15d", name: "VIP Nâng cao (15 ngày)", durationDays: 15, priceVnd: 89000, priorityWeight: 20, badgeLabel: "VIP Nổi bật", description: "Ưu tiên hiển thị cao hơn trong 15 ngày." },
        { id: "vip-30d", name: "VIP Top 1 (30 ngày)", durationDays: 30, priceVnd: 149000, priorityWeight: 30, badgeLabel: "VIP Top 1", description: "Ưu tiên vị trí cao nhất suốt 30 ngày." },
      ],
      accountPackages: [],
      commissionRatePercent: 8,
      platformBank: { bank: "MB", accountNumber: "0909000001", accountName: "TRO OI PLATFORM" },
      canSimulatePayment: true,
    }
  }
  return apiRequest<MonetizationPackagesResponse>("monetization/packages")
}

export async function fetchActiveAds(): Promise<PartnerAd[]> {
  if (!isApiMode) return []
  const res = await apiRequest<{ items: PartnerAd[] }>("monetization/ads")
  return res.items
}

export async function trackAdClick(adId: string): Promise<{ targetUrl: string; clicks: number }> {
  return apiRequest<{ targetUrl: string; clicks: number }>(`monetization/ads/${encodeURIComponent(adId)}/click`, {
    method: "POST",
    body: JSON.stringify({}),
  })
}

export async function fetchMyTransactions(): Promise<RevenueTransaction[]> {
  if (!isApiMode) return []
  const res = await apiRequest<{ items: RevenueTransaction[] }>("monetization/my-transactions")
  return res.items
}

export async function createVipOrder(listingId: string, packageId: string) {
  return apiRequest<{ item: RevenueTransaction; platformBank: PlatformBankInfo }>("monetization/vip-orders", {
    method: "POST",
    body: JSON.stringify({ listingId, packageId }),
  })
}

export async function createAccountVipOrder(packageId: string) {
  return apiRequest<{ item: RevenueTransaction; platformBank: PlatformBankInfo }>("monetization/account-vip-orders", {
    method: "POST",
    body: JSON.stringify({ packageId }),
  })
}

export async function createCommissionOrder(payload: { listingId: string; grossAmountVnd: number; ratePercent?: number; note?: string }) {
  return apiRequest<{ item: RevenueTransaction; platformBank: PlatformBankInfo }>("monetization/commissions", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function simulatePayTransaction(transactionId: string) {
  return apiRequest<{ item: RevenueTransaction }>(`monetization/transactions/${encodeURIComponent(transactionId)}/simulate-pay`, {
    method: "POST",
    body: JSON.stringify({}),
  })
}

export async function fetchAdminMonetizationOverview(): Promise<AdminMonetizationOverview> {
  return apiRequest<AdminMonetizationOverview>("monetization/admin/overview")
}

export async function reviewAdminTransaction(transactionId: string, status: "paid" | "rejected") {
  return apiRequest<{ item: RevenueTransaction }>(`monetization/admin/transactions/${encodeURIComponent(transactionId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  })
}

export async function updateMonetizationSettings(payload: { commissionRatePercent?: number; platformBank?: PlatformBankInfo }) {
  return apiRequest<{ commissionRatePercent: number; platformBank: PlatformBankInfo }>("monetization/admin/settings", {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
}

export async function createPartnerAd(payload: Omit<PartnerAd, "id" | "clicks" | "startsAt" | "endsAt" | "createdAt">) {
  return apiRequest<{ item: PartnerAd }>("monetization/admin/ads", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function updatePartnerAd(id: string, payload: Partial<Omit<PartnerAd, "id" | "clicks" | "startsAt" | "endsAt" | "createdAt">>) {
  return apiRequest<{ item: PartnerAd }>(`monetization/admin/ads/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
}

export async function deletePartnerAd(id: string) {
  return apiRequest<{ message: string }>(`monetization/admin/ads/${encodeURIComponent(id)}`, {
    method: "DELETE",
  })
}
