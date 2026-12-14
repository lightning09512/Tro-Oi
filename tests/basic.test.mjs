import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

function calculateCommissionFee(baseVnd, ratePercent) {
  if (!Number.isFinite(baseVnd) || baseVnd <= 0) return 0
  if (!Number.isFinite(ratePercent) || ratePercent <= 0) return 0
  return Math.round((baseVnd * ratePercent) / 100)
}

function isValidListingPrice(price) {
  return typeof price === "number" && Number.isFinite(price) && price > 0
}

test("calculateCommissionFee calculates 5% - 10% platform fee accurately", () => {
  assert.equal(calculateCommissionFee(2000000, 10), 200000)
  assert.equal(calculateCommissionFee(3500000, 5), 175000)
  assert.equal(calculateCommissionFee(-100000, 10), 0)
})

test("isValidListingPrice rejects non-positive or invalid values", () => {
  assert.equal(isValidListingPrice(2500000), true)
  assert.equal(isValidListingPrice(0), false)
  assert.equal(isValidListingPrice(-500000), false)
  assert.equal(isValidListingPrice(Number.NaN), false)
})

test("core project entry files exist", () => {
  const root = process.cwd()
  assert.equal(fs.existsSync(path.join(root, "server", "index.js")), true)
  assert.equal(fs.existsSync(path.join(root, "src", "App.tsx")), true)
  assert.equal(fs.existsSync(path.join(root, "package.json")), true)
})
