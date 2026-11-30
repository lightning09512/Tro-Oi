import type { CSSProperties, ReactNode } from "react"
import type { UserRole, VipTier } from "@/types/auth"

export function VerifiedTick({ tier, size = 15 }: { tier?: VipTier; size?: number }) {
  if (!tier || tier === "free") return null
  const isPro = tier === "vip_pro"
  return (
    <span
      title={isPro ? "Tài khoản VIP Pro đã xác thực" : "Tài khoản đã xác thực (Tick xanh)"}
      aria-label={isPro ? "VIP Pro đã xác thực" : "Đã xác thực"}
      style={{ display: "inline-flex", alignItems: "center", gap: "3px", verticalAlign: "middle", flexShrink: 0 }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill={isPro ? "#0ea5e9" : "#1877f2"}
          d="M12 2l2.39 1.66 2.88-.32 1.13 2.66 2.66 1.13-.32 2.88L22 12l-1.66 2.39.32 2.88-2.66 1.13-1.13 2.66-2.88-.32L12 22l-2.39-1.66-2.88.32-1.13-2.66-2.66-1.13.32-2.88L2 12l1.66-2.39-.32-2.88 2.66-1.13 1.13-2.66 2.88.32L12 2z"
        />
        <path
          d="M8.7 12.3l2.2 2.2 4.6-4.8"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {isPro && (
        <span
          style={{
            fontSize: "10px",
            fontWeight: 800,
            letterSpacing: "0.03em",
            padding: "1px 6px",
            borderRadius: "999px",
            background: "linear-gradient(135deg, #f59e0b, #ea580c)",
            color: "#ffffff",
            lineHeight: 1.35,
          }}
        >
          VIP PRO
        </span>
      )}
    </span>
  )
}

export function getElevatedRoleLabel(role: UserRole, vipTier?: VipTier, vipTitle?: string): string {
  if (vipTitle && vipTier && vipTier !== "free") return vipTitle
  const base = role === "admin" ? "Quản trị viên" : role === "landlord" ? "Chủ trọ" : "Thành viên"
  if (vipTier === "vip_pro") return `${base} VIP Pro`
  if (vipTier === "verified") return `${base} Xác thực`
  return role === "renter" ? "Người thuê" : base
}

export function VipRoleBadge({
  role,
  vipTier,
  vipTitle,
}: {
  role: UserRole
  vipTier?: VipTier
  vipTitle?: string
}) {
  const label = getElevatedRoleLabel(role, vipTier, vipTitle)
  if (!vipTier || vipTier === "free") {
    return <span className="text-xs text-[#64748b]">{label}</span>
  }
  const isPro = vipTier === "vip_pro"
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        padding: "2px 8px",
        borderRadius: "999px",
        fontSize: "11px",
        fontWeight: 700,
        background: isPro
          ? "linear-gradient(135deg, #fef3c7, #fde68a)"
          : "linear-gradient(135deg, #dbeafe, #e0f2fe)",
        color: isPro ? "#9a3412" : "#1d4ed8",
        border: isPro ? "1px solid #f59e0b" : "1px solid #60a5fa",
      }}
    >
      {isPro ? "👑" : "✓"} {label}
    </span>
  )
}

export function vipAvatarFrameStyle(vipTier?: VipTier): CSSProperties | undefined {
  if (!vipTier || vipTier === "free") return undefined
  if (vipTier === "vip_pro") {
    return {
      padding: "2.5px",
      borderRadius: "9999px",
      background: "linear-gradient(135deg, #fbbf24 0%, #f59e0b 45%, #ea580c 100%)",
      boxShadow: "0 0 0 2px #fff7ed, 0 4px 12px rgba(245, 158, 11, 0.45)",
    }
  }
  return {
    padding: "2.5px",
    borderRadius: "9999px",
    background: "linear-gradient(135deg, #1877f2 0%, #38bdf8 100%)",
    boxShadow: "0 0 0 2px #eff6ff, 0 4px 10px rgba(24, 119, 242, 0.35)",
  }
}

export function VipAvatarFrame({
  vipTier,
  children,
  className = "",
  size,
}: {
  vipTier?: VipTier
  children: ReactNode
  className?: string
  size?: number
}) {
  const frameStyle = vipAvatarFrameStyle(vipTier)
  const sizeStyle: CSSProperties = size ? { width: `${size}px`, height: `${size}px` } : {}
  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "9999px",
        flexShrink: 0,
        position: "relative",
        ...sizeStyle,
        ...frameStyle,
      }}
    >
      {children}
    </span>
  )
}
