import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'

const inputDir = path.resolve('data/processed')
const outputDir = path.resolve('data/processed')

function readCsv(filename) {
  const content = fs.readFileSync(path.join(inputDir, filename), 'utf8')

  return Papa.parse(content, {
    header: true,
    skipEmptyLines: true,
  }).data
}

function writeCsv(filename, rows) {
  fs.writeFileSync(
    path.join(outputDir, filename),
    Papa.unparse(rows),
    'utf8',
  )
  console.log(`Created ${filename}: ${rows.length} records`)
}

const bdms = readCsv('bdms-normalized.csv')
const outlets = readCsv('outlets-normalized.csv')

// Extract distinct territory names from the BDM master.
const territoryMap = new Map()

for (const bdm of bdms) {
  const territory = bdm.territory?.trim()
  if (!territory) continue

  const key = territory.toLowerCase()

  if (!territoryMap.has(key)) {
    territoryMap.set(key, territory)
  }
}

const territories = [...territoryMap.values()]
  .sort((a, b) => a.localeCompare(b))
  .map((name) => ({ territory_name: name }))

// Extract exact town spellings and their outlet counts.
const townMap = new Map()

for (const outlet of outlets) {
  const town = outlet.town?.trim()
  if (!town) continue

  if (!townMap.has(town)) {
    townMap.set(town, 0)
  }

  townMap.set(town, townMap.get(town) + 1)
}

const towns = [...townMap.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([town, outlet_count]) => ({
    town,
    outlet_count,
    territory_name: '',
    review_status: 'PENDING',
  }))

writeCsv('territories-review.csv', territories)
writeCsv('town-territory-mapping.csv', towns)

console.log('\nTerritory preparation completed.')
console.log(`Unique territories: ${territories.length}`)
console.log(`Unique town spellings: ${towns.length}`)
console.log('No automatic territory assignments were made.')
