const normalize = (value) => value
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[đĐ]/g, "d")
  .toLocaleLowerCase("vi")

const editDistance = (left, right) => {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex++) {
    let diagonal = previous[0]
    previous[0] = leftIndex
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex++) {
      const above = previous[rightIndex]
      previous[rightIndex] = Math.min(
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      )
      diagonal = above
    }
  }
  return previous[right.length]
}

export function correctDistrictTypos(query, districts) {
  const tokens = [...query.matchAll(/[\p{L}\p{N}]+/gu)]
  let bestMatch = null
  let ambiguous = false

  for (const entry of districts) {
    const district = typeof entry === "string" ? entry : entry.key
    const candidates = [district, ...(typeof entry === "string" ? [] : entry.aliases ?? [])]
    for (const candidate of candidates) {
      const expected = normalize(candidate).match(/[\p{L}\p{N}]+/gu) ?? []
      if (expected.length < 1) continue

      for (let start = 0; start <= tokens.length - expected.length; start++) {
        const actual = tokens.slice(start, start + expected.length).map((token) => normalize(token[0]))
        const distance = actual.reduce((total, token, index) => total + editDistance(token, expected[index]), 0)
        const characterCount = expected.reduce((total, token) => total + token.length, 0)
        if (expected.length === 1 && distance > 0) continue
        if (distance > Math.max(1, expected.length, Math.floor(characterCount * 0.2))) continue

        if (!bestMatch || distance < bestMatch.distance) {
          bestMatch = { district, distance, start, end: start + expected.length }
          ambiguous = false
        } else if (distance === bestMatch.distance && district !== bestMatch.district) {
          ambiguous = true
        }
      }
    }
  }

  if (!bestMatch || ambiguous) return query
  const firstToken = tokens[bestMatch.start]
  const lastToken = tokens[bestMatch.end - 1]
  const start = firstToken.index
  const end = lastToken.index + lastToken[0].length
  return `${query.slice(0, start)}${bestMatch.district}${query.slice(end)}`
}

export function withDistrictFilter(parsed, district) {
  if (!district || !parsed || typeof parsed !== "object") return parsed
  if (parsed.filters && typeof parsed.filters === "object") {
    return { ...parsed, filters: { ...parsed.filters, district } }
  }
  return { ...parsed, district }
}
