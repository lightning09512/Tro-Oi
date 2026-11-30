import { useEffect, useRef, useState, type FormEvent } from "react"
import { createPortal } from "react-dom"
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import { Icon } from "@/components/common/legacy"
import { isValidMapPosition, resolveLocationCoordinates } from "@/utils/mapCoordinates"
import useDialogFocus from "@/hooks/useDialogFocus"

interface MapCoordinatePickerModalProps {
  open: boolean
  initialLatitude?: string
  initialLongitude?: string
  locationHint?: string
  onClose: () => void
  onConfirm: (latitude: string, longitude: string) => void
}

function MapInteractionLayer({
  center,
  zoom,
  onPick,
}: {
  center: [number, number]
  zoom: number
  onPick: (lat: number, lng: number) => void
}) {
  const map = useMap()

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 120)
    return () => window.clearTimeout(timer)
  }, [map])

  useEffect(() => {
    map.setView(center, zoom, { animate: true })
  }, [map, center, zoom])

  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng)
    },
  })

  return null
}

export default function MapCoordinatePickerModal({
  open,
  initialLatitude = "",
  initialLongitude = "",
  locationHint = "",
  onClose,
  onConfirm,
}: MapCoordinatePickerModalProps) {
  const dialogRef = useRef<HTMLElement>(null)
  useDialogFocus(dialogRef, onClose, open)

  const parsedInitialLat = initialLatitude.trim() ? Number(initialLatitude) : undefined
  const parsedInitialLng = initialLongitude.trim() ? Number(initialLongitude) : undefined
  const hasInitialPin = isValidMapPosition(parsedInitialLat, parsedInitialLng)

  const resolvedInitial = resolveLocationCoordinates(
    locationHint,
    hasInitialPin ? parsedInitialLat : undefined,
    hasInitialPin ? parsedInitialLng : undefined,
  )

  const [picked, setPicked] = useState<[number, number] | null>(
    hasInitialPin ? [parsedInitialLat as number, parsedInitialLng as number] : null,
  )
  const [viewCenter, setViewCenter] = useState<[number, number]>(resolvedInitial.center)
  const [viewZoom, setViewZoom] = useState<number>(hasInitialPin ? 16 : 14)
  const [searchText, setSearchText] = useState(locationHint)
  const [searching, setSearching] = useState(false)
  const [searchMessage, setSearchMessage] = useState("")
  const [tileError, setTileError] = useState(false)

  useEffect(() => {
    if (!open) return
    const lat = initialLatitude.trim() ? Number(initialLatitude) : undefined
    const lng = initialLongitude.trim() ? Number(initialLongitude) : undefined
    const valid = isValidMapPosition(lat, lng)
    const resolved = resolveLocationCoordinates(locationHint, valid ? lat : undefined, valid ? lng : undefined)
    setPicked(valid ? [lat as number, lng as number] : null)
    setViewCenter(resolved.center)
    setViewZoom(valid ? 16 : 14)
    setSearchText(locationHint)
    setSearchMessage("")
    setTileError(false)
  }, [open, initialLatitude, initialLongitude, locationHint])

  const handleSearchAddress = async (event?: FormEvent) => {
    if (event) event.preventDefault()
    const query = searchText.trim()
    if (!query || searching) return
    setSearching(true)
    setSearchMessage("")
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=vn&limit=1&q=${encodeURIComponent(query)}`
      const response = await fetch(url, { headers: { Accept: "application/json" } })
      if (response.ok) {
        const results = (await response.json()) as Array<{ lat: string; lon: string; display_name?: string }>
        if (results[0]) {
          const lat = Number(results[0].lat)
          const lng = Number(results[0].lon)
          if (isValidMapPosition(lat, lng)) {
            setViewCenter([lat, lng])
            setViewZoom(16)
            setPicked([lat, lng])
            setSearchMessage("Đã tìm thấy vị trí gần đúng. Nhấp lên bản đồ để chỉnh chính xác vị trí phòng.")
            return
          }
        }
      }
      const fallback = resolveLocationCoordinates(query)
      setViewCenter(fallback.center)
      setViewZoom(14)
      setSearchMessage("Đã di chuyển bản đồ đến khu vực gần đúng. Hãy nhấp vào vị trí phòng cụ thể.")
    } catch {
      const fallback = resolveLocationCoordinates(query)
      setViewCenter(fallback.center)
      setViewZoom(14)
      setSearchMessage("Không tra cứu được địa chỉ chi tiết; bản đồ đã chuyển tới khu vực tương ứng.")
    } finally {
      setSearching(false)
    }
  }

  if (!open) return null

  return createPortal(
    <div
      className="dialog-backdrop"
      role="presentation"
      style={{ zIndex: 1300, padding: "16px" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        ref={dialogRef}
        className="action-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-picker-title"
        style={{
          width: "min(760px, 100%)",
          maxWidth: "760px",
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
            <h3 id="map-picker-title" style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#fff" }}>
              Chọn vị trí phòng trên bản đồ
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "rgba(255,255,255,0.85)" }}>
              Nhấp trực tiếp lên bản đồ để ghim tọa độ chính xác của phòng trọ
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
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

        <form
          onSubmit={(e) => void handleSearchAddress(e)}
          style={{
            flexShrink: 0,
            padding: "12px 20px",
            borderBottom: "1px solid #e2e8f0",
            background: "#f8faf9",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Nhập địa chỉ hoặc khu vực (VD: 126 Võ Văn Ngân, Thủ Đức)..."
              style={{
                flex: "1 1 240px",
                height: "40px",
                padding: "0 12px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                fontSize: "13.5px",
                color: "#1e293b",
              }}
            />
            <button
              type="submit"
              disabled={searching || !searchText.trim()}
              style={{
                height: "40px",
                padding: "0 14px",
                borderRadius: "10px",
                border: "1px solid #2f7a4b",
                background: "#edf5ee",
                color: "#245f3b",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                whiteSpace: "nowrap",
              }}
            >
              <Icon name="search" size={14} />
              <span>{searching ? "Đang tìm..." : "Tìm trên bản đồ"}</span>
            </button>
          </div>
          {searchMessage && (
            <small style={{ fontSize: "12px", color: "#475569" }}>{searchMessage}</small>
          )}
        </form>

        <div style={{ position: "relative", flex: "1 1 auto", minHeight: "300px", height: "380px", background: "#eef2ef" }}>
          <MapContainer
            center={viewCenter}
            zoom={viewZoom}
            scrollWheelZoom
            style={{ width: "100%", height: "100%", cursor: "crosshair" }}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              eventHandlers={{ tileerror: () => setTileError(true) }}
              url="https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png"
              maxZoom={19}
            />
            <MapInteractionLayer
              center={viewCenter}
              zoom={viewZoom}
              onPick={(lat, lng) => setPicked([lat, lng])}
            />
            {picked && (
              <>
                <CircleMarker
                  center={picked}
                  radius={18}
                  pathOptions={{ color: "#245f3b", weight: 1.5, fillColor: "#2f7a4b", fillOpacity: 0.18 }}
                />
                <CircleMarker
                  center={picked}
                  radius={8}
                  pathOptions={{ color: "#fff", weight: 2.5, fillColor: "#245f3b", fillOpacity: 1 }}
                />
              </>
            )}
          </MapContainer>
          {tileError && (
            <div
              style={{
                position: "absolute",
                bottom: "10px",
                left: "10px",
                zIndex: 500,
                background: "rgba(255,255,255,0.95)",
                padding: "6px 10px",
                borderRadius: "8px",
                fontSize: "12px",
                color: "#b7463f",
                border: "1px solid #f5ceca",
              }}
            >
              Bản đồ nền tải chậm hoặc mất kết nối. Bạn vẫn có thể nhấp để chọn tọa độ.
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
          <div style={{ fontSize: "13px", color: "#334155" }}>
            {picked ? (
              <span>
                Đã ghim: <strong>{picked[0].toFixed(6)}</strong>, <strong>{picked[1].toFixed(6)}</strong>
              </span>
            ) : (
              <span style={{ color: "#64748b" }}>Nhấp vào một điểm trên bản đồ để ghim vị trí</span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            {picked && (
              <button
                type="button"
                className="btn-cancel"
                style={{ color: "#b7463f", borderColor: "#f3d2cf" }}
                onClick={() => {
                  onConfirm("", "")
                  onClose()
                }}
              >
                Xóa tọa độ
              </button>
            )}
            <button type="button" className="btn-cancel" onClick={onClose}>
              Hủy
            </button>
            <button
              type="button"
              className="btn-confirm-schedule"
              disabled={!picked}
              onClick={() => {
                if (!picked) return
                onConfirm(picked[0].toFixed(6), picked[1].toFixed(6))
                onClose()
              }}
            >
              Xác nhận vị trí
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  )
}
