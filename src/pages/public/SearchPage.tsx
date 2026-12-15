import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Button, Icon, RoomCard } from "@/components/common/legacy"
import { usePlatform, type RentalListing } from "@/contexts/PlatformContext"
import type { ChangeEvent } from "react"
import { useNavigate } from "react-router"
import { apiRequest, isApiMode } from "@/services/apiClient"
import useDialogFocus from "@/hooks/useDialogFocus"
import LocationPicker from "@/components/common/LocationPicker"
import { isValidMapPosition } from "@/utils/mapCoordinates"
import { RoomCardSkeletonGrid } from "@/components/common/Skeletons"
import AmenityPicker from "@/components/common/AmenityPicker"
import { matchesAmenity, mergeProjectAmenities } from "@/constants/amenities"

const RoomMap = lazy(() => import("@/components/maps/RoomMap"))

type SearchFilters = {
  location: string
  minPrice: string
  maxPrice: string
  areaRange: string
  roomType: string[]
  amenities: string[]
}

const defaultFilters: SearchFilters = {
  location: "TP. Hồ Chí Minh",
  minPrice: "",
  maxPrice: "",
  areaRange: "all",
  roomType: [],
  amenities: [],
}

function readFilters(params: URLSearchParams): SearchFilters {
  const roomTypeParam = params.get("type")
  return {
    location: params.get("location") ?? ((params.has("type") || params.has("q")) ? "" : defaultFilters.location),
    minPrice: params.get("minPrice") ?? "",
    maxPrice: params.get("maxPrice") ?? "",
    areaRange: params.get("areaRange") ?? "all",
    roomType: roomTypeParam ? roomTypeParam.split(",").map((value) => value.trim()).filter(Boolean) : [],
    amenities: params.get("amenities")?.split(",").filter(Boolean) ?? [],
  }
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLocaleLowerCase("vi")
    .trim()
}

function matchesArea(area: number | null, range: string) {
  if (range === "all") return true
  if (area === null) return false
  if (range === "under20") return area < 20
  if (range === "20-30") return area >= 20 && area <= 30
  if (range === "30-50") return area > 30 && area <= 50
  if (range === "over50") return area > 50
  return true
}

function distanceInKm(lat1: number, lng1: number, lat2?: number, lng2?: number) {
  if (typeof lat2 !== "number" || typeof lng2 !== "number" || ![lat1, lng1, lat2, lng2].every((value) => Number.isFinite(value))) return Number.POSITIVE_INFINITY
  const toRadians = (value: number) => (value * Math.PI) / 180
  const latitudeDelta = toRadians(lat2 - lat1)
  const longitudeDelta = toRadians(lng2 - lng1)
  const arc =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(longitudeDelta / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc))
}

function Filters({
  filters,
  onChange,
  onApply,
  onReset,
  roomTypes,
  amenities,
  listingLocations,
  hideApplyButton = false,
  idPrefix = "desktop",
}: {
  filters: SearchFilters
  onChange: (next: Partial<SearchFilters>) => void
  onApply: () => void
  onReset: () => void
  roomTypes: string[]
  amenities: string[]
  listingLocations: string[]
  hideApplyButton?: boolean
  idPrefix?: string
}) {
  const updatePrice =
    (key: "minPrice" | "maxPrice") =>
    (event: ChangeEvent<HTMLInputElement>) => {
      onChange({ [key]: event.target.value })
    }

  const toggleRoomType = (type: string, checked: boolean) => {
    const next = checked
      ? [...filters.roomType, type]
      : filters.roomType.filter((value) => value !== type)
    onChange({ roomType: next })
  }

  return (
    <aside className="filters">
      <div className="filter-head">
        <h3>Bộ lọc tìm kiếm</h3>
        <button type="button" onClick={onReset}>
          Đặt lại
        </button>
      </div>
      <div className="filter-group">
        <span className="filter-label">Khu vực</span>
        <LocationPicker variant="filter" value={filters.location} onChange={(location) => onChange({ location })} listingLocations={listingLocations} />
      </div>
      <div className="filter-group">
        <label>Khoảng giá (triệu đồng/tháng)</label>
        <div className="price-range-fields">
          <input
            type="number"
            min="0"
            step="0.5"
            value={filters.minPrice}
            onChange={updatePrice("minPrice")}
            aria-label="Giá thấp nhất, triệu đồng"
            placeholder="Từ"
            autoComplete="off"
          />
          <span>đến</span>
          <input
            type="number"
            min="0"
            step="0.5"
            value={filters.maxPrice}
            onChange={updatePrice("maxPrice")}
            aria-label="Giá cao nhất, triệu đồng"
            placeholder="Đến"
            autoComplete="off"
          />
        </div>
      </div>
      <div className="filter-group">
        <label htmlFor={`${idPrefix}-filter-area`}>Diện tích</label>
        <select
          id={`${idPrefix}-filter-area`}
          className="filter-select"
          value={filters.areaRange}
          onChange={(event) => onChange({ areaRange: event.target.value })}
        >
          <option value="all">Tất cả diện tích</option>
          <option value="under20">Dưới 20 m²</option>
          <option value="20-30">20–30 m²</option>
          <option value="30-50">Trên 30–50 m²</option>
          <option value="over50">Trên 50 m²</option>
        </select>
      </div>
      <div className="filter-group">
        <label>Loại phòng</label>
        <label className="check">
          <input
            type="checkbox"
            checked={filters.roomType.length === 0}
            onChange={(event) => onChange({ roomType: event.target.checked ? [] : filters.roomType })}
          />
          <span>Tất cả loại phòng</span>
        </label>
        {roomTypes.map((type) => (
          <label className="check" key={type}>
            <input
              type="checkbox"
              checked={filters.roomType.includes(type)}
              onChange={(event) => toggleRoomType(type, event.target.checked)}
            />
            <span>{type}</span>
          </label>
        ))}
      </div>
      <div className="filter-group">
        <label>Tiện ích</label>
        <AmenityPicker
          options={amenities}
          selected={filters.amenities}
          onChange={(nextAmenities) => onChange({ amenities: nextAmenities })}
          title="Bảng chọn lọc tiện ích"
          buttonLabel="Mở bảng chọn tiện ích"
          emptyText="Chọn tiện ích để lọc phòng phù hợp."
          compact
        />
      </div>
      {!hideApplyButton && <Button onClick={onApply}>Áp dụng bộ lọc</Button>}
    </aside>
  )
}

export default function SearchPage() {
  const { listings, categories, users } = usePlatform()
  const roomTypes = categories
    .filter((item) => item.type === "Loại phòng" && item.status === "active" && item.name !== "Chuyển nhượng")
    .map((item) => item.name)
  const categoryAmenities = categories.filter((item) => item.type === "Tiện ích" && item.status === "active").map((item) => item.name)
  const listingLocations = useMemo(
    () => listings.filter((listing) => listing.status === "active").map((listing) => listing.location),
    [listings],
  )
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryString = searchParams.toString()
  const initialFilters = readFilters(searchParams)
  const amenities = mergeProjectAmenities(categoryAmenities, initialFilters.amenities)
  const [draftFilters, setDraftFilters] = useState(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState(initialFilters)
  const [sort, setSort] = useState(searchParams.get("sort") ?? "newest")
  const [map, setMap] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const filterDialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(filterDialogRef, () => setFilterOpen(false), filterOpen)
  const [remoteRooms, setRemoteRooms] = useState<RentalListing[]>([])
  const [remoteTotal, setRemoteTotal] = useState(0)
  const [remotePage, setRemotePage] = useState(1)
  const [loadingRooms, setLoadingRooms] = useState(isApiMode)
  const [requestError, setRequestError] = useState("")
  const [filterError, setFilterError] = useState("")
  const [requestVersion, setRequestVersion] = useState(0)
  const [aiFallbackNote, setAiFallbackNote] = useState("")
  const [locating, setLocating] = useState(false)
  const keyword = searchParams.get("q")?.trim() ?? ""
  const latitude = Number(searchParams.get("lat"))
  const longitude = Number(searchParams.get("lng"))
  const requestedRadiusKm = Number(searchParams.get("radiusKm"))
  const radiusKm = Number.isFinite(requestedRadiusKm) && requestedRadiusKm >= 1 && requestedRadiusKm <= 100 ? requestedRadiusKm : 20
  const topBrokers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; avatarUrl?: string; count: number }>()
    listings.filter((l) => l.status === "active").forEach((l) => {
      const ownerKey = l.ownerId || l.ownerName || "Chủ phòng"
      const existing = map.get(ownerKey)
      const avatar = l.ownerAvatarUrl || users?.find((u) => u.id === l.ownerId)?.avatarUrl
      if (existing) {
        existing.count += 1
      } else {
        map.set(ownerKey, {
          id: l.ownerId || "",
          name: l.ownerName || "Chủ phòng uy tín",
          avatarUrl: avatar,
          count: 1,
        })
      }
    })

    const list = Array.from(map.values()).sort((a, b) => b.count - a.count)
    const seedDefaults = [
      { id: "user-broker-01", name: "Hồ Phan Huy Châu", avatarUrl: "/images/avatars/demo-broker-01.jpg", count: 17 },
      { id: "user-broker-02", name: "BĐS Kim Ngọc", avatarUrl: "/images/avatars/demo-broker-02.jpg", count: 3 },
      { id: "user-broker-03", name: "Nguyễn Trọng Tuấn", avatarUrl: "/images/avatars/demo-tenant-01.jpg", count: 1 },
    ]
    const merged = [...list, ...seedDefaults.filter((d) => !list.some((item) => item.name === d.name))]
    return merged.slice(0, 4)
  }, [listings, users])

  const searchNearMe = () => {
    setFilterError("")
    if (!("geolocation" in navigator)) {
      setFilterError("Trình duyệt không hỗ trợ định vị. Hãy chọn khu vực trong bộ lọc.")
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        // Đọc URL hiện tại (không dùng giá trị của lần render cũ) để giữ bán kính người dùng vừa chọn.
        const next = new URLSearchParams(window.location.search)
        const chosenRadius = Number(next.get("radiusKm"))
        next.set("lat", position.coords.latitude.toFixed(6))
        next.set("lng", position.coords.longitude.toFixed(6))
        next.set("radiusKm", String(Number.isFinite(chosenRadius) && chosenRadius >= 1 && chosenRadius <= 100 ? chosenRadius : radiusKm))
        next.delete("location")
        setRemotePage(1)
        setSearchParams(next)
      },
      (error) => {
        setLocating(false)
        setFilterError(error.code === error.PERMISSION_DENIED
          ? "Bạn đã từ chối quyền vị trí. Hãy cho phép định vị hoặc chọn khu vực trong bộ lọc."
          : "Không lấy được vị trí hiện tại. Vui lòng thử lại hoặc chọn khu vực trong bộ lọc.")
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  const radiusOptions = useMemo(
    () => [...new Set([1, 2, 3, 5, 10, 20, 50, radiusKm])].sort((a, b) => a - b),
    [radiusKm],
  )
  const changeRadius = (value: number) => {
    const next = new URLSearchParams(window.location.search)
    next.set("radiusKm", String(value))
    setRemotePage(1)
    setSearchParams(next)
  }
  const nearMapZoom = radiusKm <= 2 ? 14 : radiusKm <= 5 ? 13 : radiusKm <= 10 ? 12 : radiusKm <= 20 ? 11 : 10

  const clearNearSearch = () => {
    const next = new URLSearchParams(searchParams)
    next.delete("lat"); next.delete("lng"); next.delete("radiusKm")
    setRemotePage(1)
    setSearchParams(next)
  }

  const isNearSearch =
    searchParams.has("lat") &&
    searchParams.has("lng") &&
    isValidMapPosition(latitude, longitude)

  useEffect(() => {
    if (!isApiMode) return
    let current = true
    const params = new URLSearchParams({ page: String(remotePage), limit: "24" })
    if (appliedFilters.location) params.set("location", appliedFilters.location.replace(/^TP\.\s*/i, ""))
    if (keyword) params.set("q", keyword)
    if (appliedFilters.minPrice) params.set("minPrice", appliedFilters.minPrice)
    if (appliedFilters.maxPrice) params.set("maxPrice", appliedFilters.maxPrice)
    if (appliedFilters.roomType.length) params.set("type", appliedFilters.roomType.join(","))
    if (appliedFilters.amenities.length) params.set("amenities", appliedFilters.amenities.join(","))
    if (appliedFilters.areaRange === "under20") params.set("maxArea", "19.99")
    if (appliedFilters.areaRange === "20-30") { params.set("minArea", "20"); params.set("maxArea", "30") }
    if (appliedFilters.areaRange === "30-50") { params.set("minArea", "30.01"); params.set("maxArea", "50") }
    if (appliedFilters.areaRange === "over50") params.set("minArea", "50.01")
    if (isNearSearch) { params.set("lat", String(latitude)); params.set("lng", String(longitude)); params.set("radiusKm", String(radiusKm)) }
    params.set("sort", isNearSearch ? "nearby" : sort === "price-low" ? "price_asc" : sort === "price-high" ? "price_desc" : "newest")
    setLoadingRooms(true)
    setRequestError("")
    if (remotePage === 1) { setRemoteRooms([]); setRemoteTotal(0); setAiFallbackNote("") }
    const request = keyword
      ? apiRequest<{ items: RentalListing[]; total: number; fallbackNote?: string | null }>("ai/search", {
        method: "POST",
        body: JSON.stringify({ query: keyword }),
      })
      : apiRequest<{ items: RentalListing[]; total: number; fallbackNote?: string | null }>(`listings?${params.toString()}`)
    request
      .then((result) => {
        if (!current) return
        setAiFallbackNote(result.fallbackNote ?? "")
        setRemoteRooms((items) => remotePage === 1 ? result.items : [...items, ...result.items])
        setRemoteTotal(result.total)
      })
      .catch((error) => { if (current) setRequestError(error instanceof Error ? error.message : "Không thể tải danh sách phòng.") })
      .finally(() => { if (current) setLoadingRooms(false) })
    return () => { current = false }
  }, [appliedFilters, sort, isNearSearch, latitude, longitude, radiusKm, remotePage, keyword, requestVersion])

  useEffect(() => {
    const params = new URLSearchParams(queryString)
    const nextFilters = readFilters(params)
    setDraftFilters(nextFilters)
    setAppliedFilters(nextFilters)
    setSort(params.get("sort") ?? "newest")
    setRemotePage(1)
  }, [queryString])

  const matchingRooms = useMemo(() => {
    const location = normalize(appliedFilters.location)
    const cityLocation = location.replace(/^tp\.\s*/i, "")
    const minPrice = Number(appliedFilters.minPrice)
    const maxPrice = Number(appliedFilters.maxPrice)
    return (isApiMode ? remoteRooms : listings)
      .filter((room) => room.status === "active" && room.type !== "Chuyển nhượng")
      .filter((room) => !isNearSearch || (Number.isFinite(room.latitude) && Number.isFinite(room.longitude)))
      .filter((room) => !isNearSearch || distanceInKm(latitude, longitude, room.latitude, room.longitude) <= radiusKm)
      .filter((room) => {
        const matchesLocation =
          !location ||
          isApiMode ||
          normalize(room.location).includes(cityLocation)
        const matchesMinPrice =
          !appliedFilters.minPrice || room.priceValue >= minPrice
        const matchesMaxPrice =
          !appliedFilters.maxPrice || room.priceValue <= maxPrice
        const matchesAmenities = appliedFilters.amenities.every((amenity) =>
          matchesAmenity(room.amenities, amenity),
        )
        const matchesType =
          appliedFilters.roomType.length === 0 ||
          appliedFilters.roomType.includes(room.type)
        return (
          matchesLocation &&
          (!keyword || isApiMode || normalize(`${room.title} ${room.location} ${room.amenities.join(" ")}`).includes(normalize(keyword))) &&
          matchesMinPrice &&
          matchesMaxPrice &&
          matchesArea(room.areaValue, appliedFilters.areaRange) &&
          matchesAmenities &&
          matchesType
        )
      })
      .sort((a, b) => {
        const vipDiff = (b.vipPriority ?? 0) - (a.vipPriority ?? 0)
        if (vipDiff !== 0) return vipDiff
        if (isNearSearch) {
          return (
            distanceInKm(latitude, longitude, a.latitude, a.longitude) -
            distanceInKm(latitude, longitude, b.latitude, b.longitude)
          )
        }
        if (sort === "price-low") return a.priceValue - b.priceValue
        if (sort === "price-high") return b.priceValue - a.priceValue
        return 0
      })
  }, [appliedFilters, isNearSearch, latitude, longitude, radiusKm, sort, listings, remoteRooms, keyword])
  const locatedRooms = matchingRooms.filter((room): room is RentalListing & { latitude: number; longitude: number } => isValidMapPosition(room.latitude, room.longitude))

  const updateDraft = (next: Partial<SearchFilters>) => {
    setDraftFilters((current) => ({ ...current, ...next }))
  }

  const applyFilters = () => {
    const minimum = Number(draftFilters.minPrice)
    const maximum = Number(draftFilters.maxPrice)
    if (minimum < 0 || maximum < 0 || (draftFilters.minPrice && !Number.isFinite(minimum)) || (draftFilters.maxPrice && !Number.isFinite(maximum)) || (draftFilters.minPrice && draftFilters.maxPrice && minimum > maximum)) {
      setFilterError("Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất và không được âm.")
      return
    }
    setFilterError("")
    setRemotePage(1)
    const params = new URLSearchParams()
    if (keyword) params.set("q", keyword)
    if (draftFilters.location) params.set("location", draftFilters.location)
    if (draftFilters.minPrice) params.set("minPrice", draftFilters.minPrice)
    if (draftFilters.maxPrice) params.set("maxPrice", draftFilters.maxPrice)
    if (draftFilters.areaRange !== "all")
      params.set("areaRange", draftFilters.areaRange)
    if (draftFilters.roomType.length)
      params.set("type", draftFilters.roomType.join(","))
    if (draftFilters.amenities.length)
      params.set("amenities", draftFilters.amenities.join(","))
    if (isNearSearch) {
      params.set("lat", String(latitude))
      params.set("lng", String(longitude))
      params.set("radiusKm", String(radiusKm))
    }
    if (sort !== "newest") params.set("sort", sort)
    setSearchParams(params)
    setAppliedFilters(draftFilters)
    setFilterOpen(false)
  }

  const resetFilters = () => {
    setFilterError("")
    setRemotePage(1)
    setDraftFilters(defaultFilters)
    setAppliedFilters(defaultFilters)
    setSort("newest")
    setSearchParams({ location: defaultFilters.location })
  }

  const locationLabel = appliedFilters.location || "toàn quốc"

  return (
    <main className="page-bg public-search">
      <div className="container search-page">
        <div className="breadcrumbs">
          <Link to="/">Trang chủ</Link> <span>/</span> Tìm phòng tại {locationLabel}
        </div>
        <div className="mobile-filter-row">
          <Button
            variant="outline"
            icon="filter"
            onClick={() => setFilterOpen((open) => !open)}
          >
            Bộ lọc
          </Button>
          <span>{isApiMode ? remoteTotal : matchingRooms.length} kết quả</span>
        </div>
        <div className="search-layout">
          {filterOpen && (
          <div className="filter-sheet-backdrop" onClick={() => setFilterOpen(false)}>
            <div ref={filterDialogRef} className="filter-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Bộ lọc tìm kiếm">
              <div className="filter-sheet-header">
                <h3>Bộ lọc tìm kiếm</h3>
                <button
                  type="button"
                  className="filter-sheet-close"
                  onClick={() => setFilterOpen(false)}
                  aria-label="Đóng bộ lọc"
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
              <div className="filter-sheet-body">
                <Filters
                  filters={draftFilters}
                  onChange={updateDraft}
                  onApply={applyFilters}
                  onReset={resetFilters}
                  roomTypes={roomTypes}
                  amenities={amenities}
                  listingLocations={listingLocations}
                  idPrefix="mobile"
                  hideApplyButton
                />
              </div>
              {filterError && <p className="public-filter-error" role="alert">{filterError}</p>}
              <div className="filter-sheet-footer">
                <Button variant="outline" onClick={resetFilters}>
                  Đặt lại
                </Button>
                <Button onClick={applyFilters}>
                  Áp dụng bộ lọc
                </Button>
              </div>
            </div>
          </div>
        )}
          <div className="desktop-filter">
            <Filters
              filters={draftFilters}
              onChange={updateDraft}
              onApply={applyFilters}
              onReset={resetFilters}
              roomTypes={roomTypes}
              amenities={amenities}
              listingLocations={listingLocations}
            />
          </div>
          <section className="results" aria-busy={loadingRooms}>
            {filterError && !filterOpen && <p className="public-filter-error" role="alert">{filterError}</p>}
            {keyword && <div className="public-search-term">Kết quả AI cho <strong>“{keyword}”</strong><button type="button" aria-label="Xóa từ khóa tìm kiếm" onClick={() => { const next = new URLSearchParams(searchParams); next.delete("q"); setSearchParams(next) }}><Icon name="close" size={16}/></button></div>}
            {keyword && aiFallbackNote && <p className="public-search-fallback-note" role="status"><Icon name="search" size={15}/> {aiFallbackNote}</p>}
            <div className="results-head">
              <div>
                <h1>Phòng trọ tại {locationLabel}</h1>
                <p>
                  {isNearSearch ? `Trong bán kính ${radiusKm} km · ` : "Tìm thấy "}
                  <strong>{isApiMode ? remoteTotal : matchingRooms.length}</strong> phòng phù hợp
                </p>
              </div>
              <div className="view-actions">
                <label className="search-radius">
                  <span>Bán kính</span>
                  <select
                    aria-label="Bán kính tìm quanh tôi"
                    value={radiusKm}
                    onChange={(event) => changeRadius(Number(event.target.value))}
                  >
                    {radiusOptions.map((value) => (
                      <option key={value} value={value}>{value} km</option>
                    ))}
                  </select>
                </label>
                {isNearSearch ? (
                  <button type="button" className="search-near-me active" onClick={clearNearSearch} aria-pressed="true">
                    <Icon name="pin" size={16} /> Tắt tìm quanh tôi
                  </button>
                ) : (
                  <button type="button" className="search-near-me" onClick={searchNearMe} disabled={locating}>
                    <Icon name="pin" size={16} /> {locating ? "Đang định vị…" : "Tìm quanh tôi"}
                  </button>
                )}
                <select
                  aria-label="Sắp xếp kết quả"
                  value={sort}
                  onChange={(event) => { setRemotePage(1); setSort(event.target.value); const next = new URLSearchParams(searchParams); next.set("sort", event.target.value); setSearchParams(next) }}
                >
                  <option value="newest">Mới nhất</option>
                  <option value="price-low">Giá thấp nhất</option>
                  <option value="price-high">Giá cao nhất</option>
                </select>
                <button
                  className={!map ? "active" : ""}
                  onClick={() => setMap(false)}
                  aria-label="Xem dạng danh sách"
                  aria-pressed={!map}
                >
                  <Icon name="grid" size={17} />
                </button>
                <button
                  className={map ? "active" : ""}
                  onClick={() => setMap(true)}
                  aria-label="Xem vị trí phòng trên bản đồ"
                  aria-pressed={map}
                >
                  <Icon name="map" />
                </button>
              </div>
            </div>
            {requestError ? <section className="public-empty-state" role="alert"><Icon name="shield" size={26}/><h2>Chưa tải được danh sách phòng</h2><p>{requestError}</p><Button variant="outline" onClick={() => setRequestVersion((version) => version + 1)}>Thử lại</Button></section> : matchingRooms.length ? (
              map ? (
                locatedRooms.length ? <Suspense fallback={<div className="map-view map-loading">Đang tải bản đồ…</div>}><RoomMap listings={locatedRooms} center={isNearSearch ? [latitude, longitude] : [locatedRooms[0].latitude, locatedRooms[0].longitude]} zoom={isNearSearch ? nearMapZoom : 11} note="Vị trí do người đăng cung cấp; hãy xác nhận địa chỉ trước khi đi xem." /></Suspense> : <div className="public-empty-state"><Icon name="map" size={28}/><h2>Chưa có vị trí bản đồ cho các phòng này</h2><p>Bạn vẫn có thể xem ảnh và liên hệ người đăng từ danh sách.</p><Button variant="outline" onClick={() => setMap(false)}>Xem danh sách phòng</Button></div>
              ) : (
                <div className={matchingRooms.length === 4 ? "result-grid result-grid--balanced" : "result-grid"}>
                  {matchingRooms.map((room) => (
                    <RoomCard
                      key={room.id}
                      room={room}
                      onClick={() => navigate(`/phong/${room.id}`)}
                    />
                  ))}
                </div>
              )
            ) : loadingRooms ? <RoomCardSkeletonGrid count={6} /> : (
              <section className="empty-state search-empty-state">
                <span className="placeholder-icon">
                  <Icon name="search" size={28} />
                </span>
                <h2>Chưa tìm thấy phòng phù hợp</h2>
                <p>Thử mở rộng khu vực hoặc điều chỉnh khoảng giá và các tiện ích đã chọn để xem nhiều lựa chọn hơn.</p>
                <div style={{ display: "flex", gap: "10px", marginTop: "16px", flexWrap: "wrap", justifyContent: "center" }}>
                  <Button variant="outline" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                  <Button onClick={() => {
                    setDraftFilters(defaultFilters);
                    setAppliedFilters(defaultFilters);
                    navigate("/tim-phong?location=");
                  }}>
                    Xem tất cả phòng trọ
                  </Button>
                </div>
              </section>
            )}
            {loadingRooms && matchingRooms.length > 0 && <p className="result-count-note">Đang tải thêm tin phòng…</p>}
            {isApiMode && remoteRooms.length < remoteTotal && !loadingRooms && <div className="search-load-more"><Button variant="outline" onClick={() => setRemotePage((page) => page + 1)}>Xem thêm phòng</Button></div>}

            {/* Top môi giới hoạt động tại khu vực */}
            <section className="nhatot-detail-section search-top-brokers-section" aria-labelledby="search-top-brokers-title" style={{ marginTop: '24px' }}>
              <div className="nhatot-top-brokers-head">
                <span className="nhatot-trophy-icon" aria-hidden="true">
                  <svg viewBox="0 0 36 36" fill="none" className="size-full">
                    <path d="M10 6H26V15C26 19.4183 22.4183 23 18 23C13.5817 23 10 19.4183 10 15V6Z" fill="#FACC15" stroke="#CA8A04" strokeWidth="2" strokeLinejoin="round"/>
                    <path d="M10 9H5C4.44772 9 4 9.44772 4 10C4 13.3137 6.68629 16 10 16V9Z" fill="#FEF08A" stroke="#CA8A04" strokeWidth="2" strokeLinejoin="round"/>
                    <path d="M26 9H31C31.5523 9 32 9.44772 32 10C32 13.3137 29.3137 16 26 16V9Z" fill="#FEF08A" stroke="#CA8A04" strokeWidth="2" strokeLinejoin="round"/>
                    <path d="M18 23V29" stroke="#CA8A04" strokeWidth="2.5" strokeLinecap="round"/>
                    <path d="M12 31H24" stroke="#CA8A04" strokeWidth="3" strokeLinecap="round"/>
                    <circle cx="18" cy="13" r="3" fill="#EAB308"/>
                  </svg>
                </span>
                <div>
                  <h2 id="search-top-brokers-title">Top môi giới hoạt động tại {locationLabel === "toàn quốc" ? "khu vực tìm kiếm" : locationLabel}</h2>
                  <p>Kết nối với môi giới có tin đăng phù hợp với bạn</p>
                </div>
              </div>

              <div className="nhatot-brokers-list">
                {topBrokers.map((broker) => (
                  <Link
                    key={broker.id + broker.name}
                    to={broker.id ? `/nguoi-dung/${broker.id}` : "/tim-phong"}
                    className="nhatot-broker-item"
                  >
                    <img
                      className="nhatot-broker-avatar"
                      src={broker.avatarUrl || "/images/avatars/default-brand-avatar.png"}
                      alt={broker.name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.onerror = null
                        e.currentTarget.src = "/images/avatars/default-brand-avatar.png"
                      }}
                    />
                    <div>
                      <strong className="nhatot-broker-name">{broker.name}</strong>
                      <span className="nhatot-broker-count">{broker.count} tin đăng phù hợp</span>
                    </div>
                  </Link>
                ))}
              </div>

              <div className="nhatot-view-more-container">
                <button
                  type="button"
                  className="nhatot-view-more-btn"
                  onClick={() => {
                    window.scrollTo({ top: 0, behavior: "smooth" })
                  }}
                >
                  Xem thêm
                </button>
              </div>
            </section>
          </section>
        </div>
      </div>
    </main>
  )
}
