import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Icon } from "@/components/common/legacy"
import { AMENITY_GROUPS, normalizeAmenityText } from "@/constants/amenities"
import useDialogFocus from "@/hooks/useDialogFocus"

interface AmenityPickerProps {
  options: string[]
  selected: string[]
  onChange: (next: string[]) => void
  title?: string
  buttonLabel?: string
  emptyText?: string
  compact?: boolean
}

export default function AmenityPicker({
  options,
  selected,
  onChange,
  title = "Bảng chọn tiện ích",
  buttonLabel = "Mở bảng chọn tiện ích",
  emptyText = "Chưa chọn tiện ích nào.",
  compact = false,
}: AmenityPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [draft, setDraft] = useState<string[]>(selected)
  const dialogRef = useRef<HTMLElement>(null)

  useDialogFocus(dialogRef, () => setOpen(false), open)

  useEffect(() => {
    if (open) {
      setDraft(selected)
      setQuery("")
    }
  }, [open, selected])

  const optionByKey = useMemo(() => {
    const map = new Map<string, string>()
    for (const option of options) {
      const key = normalizeAmenityText(option)
      if (!map.has(key)) map.set(key, option)
    }
    return map
  }, [options])

  const groupedOptions = useMemo(() => {
    const usedKeys = new Set<string>()
    const cleanQuery = normalizeAmenityText(query)

    const groups = AMENITY_GROUPS.map((group) => {
      const items: string[] = []
      for (const item of group.items) {
        const key = normalizeAmenityText(item)
        const resolved = optionByKey.get(key)
        if (!resolved) continue
        usedKeys.add(key)
        if (!cleanQuery || normalizeAmenityText(resolved).includes(cleanQuery)) {
          items.push(resolved)
        }
      }
      return { label: group.label, items }
    }).filter((group) => group.items.length > 0)

    const extraItems = options.filter((option) => {
      const key = normalizeAmenityText(option)
      if (usedKeys.has(key)) return false
      usedKeys.add(key)
      return !cleanQuery || key.includes(cleanQuery)
    })

    if (extraItems.length > 0) {
      groups.push({ label: "Tiện ích khác", items: extraItems })
    }

    return groups
  }, [options, optionByKey, query])

  const toggleDraftItem = (value: string) => {
    setDraft((current) =>
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    )
  }

  const removeSelected = (value: string) => {
    onChange(selected.filter((item) => item !== value))
  }

  const confirmSelection = () => {
    onChange(draft)
    setOpen(false)
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? "8px" : "10px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "7px",
            minHeight: compact ? "38px" : "42px",
            width: compact ? "100%" : "auto",
            padding: compact ? "7px 12px" : "8px 14px",
            borderRadius: "10px",
            border: "1px solid #2f7a4b",
            background: "#edf5ee",
            color: "#245f3b",
            fontSize: compact ? "13px" : "13.5px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <Icon name="grid" size={15} />
          <span>{buttonLabel}</span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: "20px",
              height: "20px",
              padding: "0 6px",
              borderRadius: "999px",
              background: selected.length > 0 ? "#245f3b" : "#cbd5e1",
              color: selected.length > 0 ? "#fff" : "#334155",
              fontSize: "11px",
              fontWeight: 700,
            }}
          >
            {selected.length > 0 ? `${selected.length}/${options.length}` : options.length}
          </span>
        </button>
      </div>

      {selected.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {selected.map((item) => (
            <span
              key={item}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: compact ? "4px 8px" : "5px 10px",
                borderRadius: "999px",
                border: "1px solid #8cb198",
                background: "#edf5ee",
                color: "#245f3b",
                fontSize: "12px",
                fontWeight: 600,
              }}
            >
              <span>{item}</span>
              <button
                type="button"
                aria-label={`Bỏ chọn ${item}`}
                onClick={() => removeSelected(item)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "16px",
                  height: "16px",
                  border: 0,
                  padding: 0,
                  borderRadius: "999px",
                  background: "transparent",
                  color: "#245f3b",
                  cursor: "pointer",
                }}
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <small style={{ color: "#657168", fontSize: "12px", lineHeight: 1.5 }}>{emptyText}</small>
      )}

      {open &&
        createPortal(
          <div
            className="dialog-backdrop"
            role="presentation"
            style={{ zIndex: 1300, padding: "16px" }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setOpen(false)
            }}
          >
            <section
              ref={dialogRef}
              className="action-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="amenity-picker-title"
              style={{
                width: "min(680px, 100%)",
                maxWidth: "680px",
                maxHeight: "calc(100dvh - 32px)",
                display: "flex",
                flexDirection: "column",
                borderRadius: "16px",
                overflow: "hidden",
                padding: 0,
              }}
            >
              <div
                style={{
                  flexShrink: 0,
                  padding: "14px 20px",
                  background: "linear-gradient(135deg, #1c472c, #2f7a4b)",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div>
                  <h3 id="amenity-picker-title" style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#fff" }}>
                    {title}
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: "12px", color: "rgba(255,255,255,0.85)" }}>
                    Chọn từ danh sách {options.length} tiện ích chuẩn trong hệ thống Trọ Ơi
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setOpen(false)}
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "8px",
                    border: 0,
                    background: "rgba(255,255,255,0.14)",
                    color: "#fff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>

              <div
                style={{
                  flexShrink: 0,
                  padding: "12px 20px",
                  borderBottom: "1px solid #e2e8f0",
                  background: "#f8faf9",
                }}
              >
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <span style={{ position: "absolute", left: "12px", color: "#64748b", pointerEvents: "none", display: "inline-flex" }}>
                    <Icon name="search" size={15} />
                  </span>
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm nhanh tiện ích (VD: máy lạnh, gác lửng, wifi, bãi xe...)"
                    autoComplete="off"
                    style={{
                      width: "100%",
                      height: "40px",
                      padding: "0 36px 0 36px",
                      borderRadius: "10px",
                      border: "1px solid #cbd5e1",
                      background: "#fff",
                      fontSize: "13.5px",
                      color: "#1e293b",
                    }}
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Xóa tìm kiếm"
                      onClick={() => setQuery("")}
                      style={{
                        position: "absolute",
                        right: "10px",
                        border: 0,
                        background: "transparent",
                        color: "#64748b",
                        cursor: "pointer",
                        display: "inline-flex",
                      }}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div
                style={{
                  flex: "1 1 auto",
                  minHeight: 0,
                  overflowY: "auto",
                  padding: "16px 20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "18px",
                }}
              >
                {groupedOptions.length > 0 ? (
                  groupedOptions.map((group) => (
                    <div key={group.label}>
                      <div
                        style={{
                          fontSize: "12px",
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#475569",
                          marginBottom: "8px",
                        }}
                      >
                        {group.label} ({group.items.length})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {group.items.map((item) => {
                          const checked = draft.includes(item)
                          return (
                            <label
                              key={item}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                minHeight: "40px",
                                padding: "8px 10px",
                                borderRadius: "9px",
                                border: checked ? "1px solid #2f7a4b" : "1px solid #dfe7e1",
                                background: checked ? "#edf5ee" : "#fff",
                                color: checked ? "#245f3b" : "#1e293b",
                                fontSize: "13px",
                                fontWeight: checked ? 600 : 500,
                                cursor: "pointer",
                                userSelect: "none",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDraftItem(item)}
                                style={{ accentColor: "#2f7a4b", width: "16px", height: "16px", flexShrink: 0 }}
                              />
                              <span style={{ lineHeight: 1.3 }}>{item}</span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ padding: "28px 12px", textAlign: "center", color: "#64748b", fontSize: "13.5px" }}>
                    Không tìm thấy tiện ích phù hợp với “{query}”.
                  </div>
                )}
              </div>

              <div
                style={{
                  flexShrink: 0,
                  padding: "12px 20px",
                  borderTop: "1px solid #e2e8f0",
                  background: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <span style={{ fontSize: "13px", fontWeight: 600, color: "#334155" }}>
                    Đã chọn: {draft.length}
                  </span>
                  {draft.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraft([])}
                      style={{
                        border: 0,
                        background: "transparent",
                        color: "#b7463f",
                        fontSize: "12.5px",
                        fontWeight: 600,
                        cursor: "pointer",
                        padding: "4px 6px",
                      }}
                    >
                      Bỏ chọn tất cả
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button type="button" className="btn-cancel" onClick={() => setOpen(false)}>
                    Hủy
                  </button>
                  <button type="button" className="btn-confirm-schedule" onClick={confirmSelection}>
                    Xác nhận ({draft.length})
                  </button>
                </div>
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  )
}
