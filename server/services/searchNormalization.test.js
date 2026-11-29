import assert from "node:assert/strict"
import test from "node:test"
import { correctDistrictTypos, withDistrictFilter } from "./searchNormalization.js"

const districts = [
  "Bình Thạnh",
  "Thủ Đức",
  "Gò Vấp",
  "Tân Bình",
  "Quận 1",
  { key: "Quận 8", aliases: ["q 8", "q8"] },
]

test("corrects a misspelled Vietnamese district after stripping accents", () => {
  assert.equal(correctDistrictTypos("bìmh thamh", districts), "Bình Thạnh")
})

test("corrects a missing final letter in Thủ Đức", () => {
  assert.equal(correctDistrictTypos("thủ đứn", districts), "Thủ Đức")
})

test("recognizes Quận 8 abbreviation with or without a space", () => {
  assert.equal(correctDistrictTypos("q 8", districts), "Quận 8")
  assert.equal(correctDistrictTypos("q8", districts), "Quận 8")
  assert.equal(correctDistrictTypos("q9", districts), "q9")
})

test("corrects a typo in Quận 8", () => {
  assert.equal(correctDistrictTypos("quậm 8", districts), "Quận 8")
})

test("preserves other search terms while normalizing the district", () => {
  assert.equal(
    correctDistrictTypos("phòng có ban công ở binh thamh", districts),
    "phòng có ban công ở Bình Thạnh",
  )
})

test("does not rewrite unrelated search text", () => {
  assert.equal(correctDistrictTypos("phòng gần trường đại học", districts), "phòng gần trường đại học")
})

test("does not guess when two districts are equally close", () => {
  assert.equal(correctDistrictTypos("binh thanh", ["Bình Thạnh", "Bình Thành"]), "binh thanh")
})

test("preserves the AI parser's other filters while enforcing the recognized district", () => {
  assert.deepEqual(
    withDistrictFilter({ filters: { amenities: ["balcony"] } }, "Quận 8"),
    { filters: { amenities: ["balcony"], district: "Quận 8" } },
  )
})
