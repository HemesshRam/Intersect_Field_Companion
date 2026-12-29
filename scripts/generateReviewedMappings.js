
import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'

const dir = path.resolve('data/processed')

function readCsv(filename) {
  const filePath = path.join(dir, filename)

  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`)
  }

  const content = fs.readFileSync(filePath, 'utf8')

  const result = Papa.parse(content, {
    header: true,
    delimiter: ',',
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().replace(/^\uFEFF/, ''),
    transform: (value) => value.trim(),
  })

  if (result.errors.length > 0) {
    console.error(`CSV parsing errors in ${filename}:`)
    console.error(result.errors)
    throw new Error(`Failed to read ${filename}`)
  }

  return result.data
}
function writeCsv(filename, rows) {
  fs.writeFileSync(
    path.join(dir, filename),
    Papa.unparse(rows),
    'utf8',
  )
  console.log(`Created ${filename}: ${rows.length} records`)
}

// Explicitly approved town aliases.
const townAliases = {
  chennai: 'Chennai',
  madras: 'Chennai',

  cbe: 'Coimbatore',
  coimbatore: 'Coimbatore',

  dindigul: 'Dindigul',
  erode: 'Erode',
  karur: 'Karur',

  madurai: 'Madurai',
  mdu: 'Madurai',

  nellai: 'Tirunelveli',
  tirunelveli: 'Tirunelveli',

  salem: 'Salem',

  tanjore: 'Thanjavur',
  thanjavur: 'Thanjavur',

  tiruchirappalli: 'Trichy',
  trichy: 'Trichy',

  tiruppur: 'Tirupur',
  tirupur: 'Tirupur',

  vellore: 'Vellore',
}

const outlets = readCsv('outlets-normalized.csv')
const sourceTerritories = readCsv('territories-review.csv')

const territoryNames = new Map(
  sourceTerritories.map((row) => [
    row.territory_name.trim().toLowerCase(),
    row.territory_name.trim(),
  ]),
)

const canonicalTowns = [
  'Chennai',
  'Coimbatore',
  'Dindigul',
  'Erode',
  'Karur',
  'Madurai',
  'Salem',
  'Thanjavur',
  'Tirunelveli',
  'Tirupur',
  'Trichy',
  'Vellore',
]

const counts = new Map(
  canonicalTowns.map((town) => [town, 0]),
)

const unknownTowns = new Set()

// Validate and count every outlet town.
for (const outlet of outlets) {
  const originalTown = outlet.town?.trim()

  if (!originalTown) {
    unknownTowns.add('(blank town)')
    continue
  }

  const canonical = townAliases[originalTown.toLowerCase()]

  if (!canonical) {
    unknownTowns.add(originalTown)
    continue
  }

  counts.set(canonical, counts.get(canonical) + 1)
}

if (unknownTowns.size > 0) {
  throw new Error(
    `Unmapped towns found: ${[...unknownTowns].join(', ')}`,
  )
}

// Validate territory names against the actual BDM master.
for (const town of canonicalTowns) {
  if (!territoryNames.has(town.toLowerCase())) {
    throw new Error(`Missing territory in BDM master: ${town}`)
  }
}

// Create reviewed town-to-territory mapping.
const reviewedMappings = canonicalTowns.map((town) => ({
  canonical_town: town,
  territory_name: territoryNames.get(town.toLowerCase()),
  outlet_count: counts.get(town),
  review_status: 'APPROVED_BY_USER',
}))

// Create a separate reviewed territory file.
const reviewedTerritories = canonicalTowns.map((town) => ({
  territory_name: territoryNames.get(town.toLowerCase()),
  review_status: 'APPROVED_BY_USER',
}))

// Add the approved town-level territory to each outlet.
// No BDM assignment is inferred.
const territoryByTown = new Map(
  canonicalTowns.map((town) => [town, town]),
)

const outletsImportReady = outlets.map((outlet) => {
  const originalTown = outlet.town?.trim()
  const canonicalTown = townAliases[originalTown?.toLowerCase()]

  if (!canonicalTown) {
    throw new Error(
      `Unmapped town "${originalTown}" for outlet ${outlet.outlet_code}`,
    )
  }

  const territoryName = territoryByTown.get(canonicalTown)

  if (!territoryName) {
    throw new Error(
      `No territory found for town "${canonicalTown}"`,
    )
  }

  return {
    ...outlet,
    town: canonicalTown,
    territory_name: territoryName,
  }
})

const totalMapped = reviewedMappings.reduce(
  (sum, row) => sum + row.outlet_count,
  0,
)

if (totalMapped !== outlets.length) {
  throw new Error(
    `Outlet count mismatch: mapped ${totalMapped}, source ${outlets.length}`,
  )
}

if (reviewedTerritories.length !== 12) {
  throw new Error('Expected exactly 12 reviewed territories')
}

writeCsv('town-territory-mapping-reviewed.csv', reviewedMappings)
writeCsv('territories-reviewed.csv', reviewedTerritories)
writeCsv('outlets-import-ready.csv', outletsImportReady)

console.log('\nReviewed mapping generation successful.')
console.log(`Canonical towns: ${reviewedMappings.length}`)
console.log(`Territories: ${reviewedTerritories.length}`)
console.log(`Mapped outlets: ${totalMapped}`)
console.log('BDM-to-outlet assignments: NOT CREATED')
