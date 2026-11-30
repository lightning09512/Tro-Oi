export interface AmenityGroup {
  label: string
  items: string[]
}

export const AMENITY_GROUPS: AmenityGroup[] = [
  {
    label: "Nội thất & Thiết bị",
    items: [
      "Máy lạnh",
      "Máy nước nóng",
      "Tủ lạnh",
      "Máy giặt",
      "Máy sấy",
      "Giường nệm",
      "Tủ quần áo",
      "Bàn làm việc",
      "Khu bếp riêng",
      "Lò vi sóng",
      "Tivi",
      "Sofa",
      "Máy lọc nước",
      "Nội thất đầy đủ",
    ],
  },
  {
    label: "Không gian & Kết cấu",
    items: [
      "WC riêng",
      "Gác lửng",
      "Ban công",
      "Cửa sổ",
      "Sân phơi",
      "Sân vườn",
    ],
  },
  {
    label: "An ninh & Tiện ích chung",
    items: [
      "Wi-Fi tốc độ cao",
      "Bãi đỗ xe",
      "Camera an ninh",
      "Khóa vân tay",
      "Thang máy",
      "Giờ giấc tự do",
      "Cho nuôi thú cưng",
      "Hồ bơi",
      "Phòng gym",
    ],
  },
]

export const ALL_PROJECT_AMENITIES: string[] = AMENITY_GROUPS.flatMap((group) => group.items)

export function normalizeAmenityText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim()
}

const CLIENT_AMENITY_SYNONYMS: Record<string, string[]> = {
  "ho boi": ["ho boi", "be boi", "boi"],
  "be boi": ["ho boi", "be boi", "boi"],
  "may nuoc nong": ["nuoc nong", "nong lanh"],
  "nong lanh": ["nuoc nong", "nong lanh"],
  "binh nong lanh": ["nuoc nong", "nong lanh"],
  "bai do xe": ["xe", "o to"],
  "san xe": ["xe", "o to"],
  "bai xe": ["xe", "o to"],
  "bai de xe": ["xe", "o to"],
  "cho de xe": ["xe", "o to"],
  "khu de xe": ["xe", "o to"],
  "cho do o to": ["o to", "xe"],
  "may lanh": ["may lanh", "dieu hoa"],
  "dieu hoa": ["may lanh", "dieu hoa"],
  "may giat": ["may giat"],
  "may say": ["may say"],
  "tu lanh": ["tu lanh"],
  "noi that": ["noi that"],
  "noi that day du": ["noi that"],
  "full noi that": ["noi that"],
  "gac lung": ["gac"],
  "gac": ["gac"],
  "ban cong": ["ban cong"],
  "cua so": ["cua so"],
  "thang may": ["thang may"],
  "khoa tu": ["khoa tu", "van tay"],
  "khoa van tay": ["khoa tu", "van tay"],
  "van tay": ["khoa tu", "van tay"],
  "wc rieng": ["wc", "ve sinh", "khep kin"],
  "ve sinh rieng": ["wc", "ve sinh", "khep kin"],
  "wc khep kin": ["wc", "ve sinh", "khep kin"],
  "bep": ["bep"],
  "bep rieng": ["bep"],
  "khu bep rieng": ["bep"],
  "wifi": ["wi-fi", "wifi", "internet"],
  "wi-fi": ["wi-fi", "wifi", "internet"],
  "wi-fi toc do cao": ["wi-fi", "wifi", "internet"],
  "camera": ["camera", "an ninh", "bao ve"],
  "camera an ninh": ["camera", "an ninh", "bao ve"],
  "gio giac tu do": ["tu do"],
  "tu do": ["tu do"],
  "san phoi": ["phoi"],
  "gym": ["gym"],
  "phong gym": ["gym"],
  "sauna": ["sauna"],
  "giuong": ["giuong"],
  "giuong nem": ["giuong"],
  "tu quan ao": ["tu quan ao", "giuong tu", "giuong va tu"],
  "tivi": ["tivi", "tv"],
  "may loc nuoc": ["loc nuoc"],
  "ban lam viec": ["ban lam viec"],
  "lo vi song": ["lo vi song"],
  "sofa": ["sofa"],
  "san vuon": ["san vuon"],
  "cho nuoi thu cung": ["thu cung"],
}

export function matchesAmenity(roomAmenities: string[], selectedAmenity: string): boolean {
  const cleanSelected = normalizeAmenityText(selectedAmenity)
  const patterns = CLIENT_AMENITY_SYNONYMS[cleanSelected] ?? [cleanSelected]
  return roomAmenities.some((item) => {
    const cleanItem = normalizeAmenityText(item)
    return patterns.some((pattern) => cleanItem.includes(pattern))
  })
}

export function mergeProjectAmenities(categoryAmenities: string[], extraSelected: string[] = []): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  const add = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    const key = normalizeAmenityText(trimmed)
    if (seen.has(key)) return
    seen.add(key)
    result.push(trimmed)
  }
  for (const name of ALL_PROJECT_AMENITIES) add(name)
  for (const name of categoryAmenities) add(name)
  for (const name of extraSelected) add(name)
  return result
}
