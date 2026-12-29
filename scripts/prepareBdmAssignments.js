import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'

const DATA_DIR = path.resolve('data/processed')

function readCsv(filename) {
  const filePath = path.join(DATA_DIR, filename)
  const content = fs.readFileSync(filePath, 'utf8')

  const result = Papa.parse(content, {
    header: true,
    skipEmptyLines: true,
    delimiter: ',',
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim(),
  })

  if (result.errors.length) {
    throw new Error(
      `${filename}: ${JSON.stringify(result.errors)}`
    )
  }

  return result.data
}

function clean(value) {
  const result = String(value ?? '').trim()
  return result || null
}

const bdms = readCsv('bdms-normalized.csv')
const outlets = readCsv('outlets-import-ready.csv')

const bdmByTerritory = new Map()

for (const bdm of bdms) {
  const territory = clean(bdm.territory)

  if (!territory || bdmByTerritory.has(territory)) {
    throw new Error(`Missing or duplicate BDM territory: ${territory}`)
  }

  bdmByTerritory.set(territory, bdm)
}

const seenOutletCodes = new Set()
const assignments = []

for (const outlet of outlets) {
  const outletCode = clean(outlet.outlet_code)
  const territory = clean(outlet.territory_name)

  if (!outletCode) {
    throw new Error('An outlet is missing its outlet code')
  }

  if (seenOutletCodes.has(outletCode)) {
    throw new Error(`Duplicate outlet code: ${outletCode}`)
  }

  seenOutletCodes.add(outletCode)

  const bdm = bdmByTerritory.get(territory)

  if (!bdm) {
    throw new Error(
      `No BDM found for outlet ${outletCode}, territory ${territory}`
    )
  }

  const outletName = clean(outlet.outlet_name)
  const status = clean(outlet.status)
  const phone = clean(outlet.phone)
  const latitude = clean(outlet.latitude)
  const longitude = clean(outlet.longitude)

  const flags = []

  if (!outletName) flags.push('MISSING_OUTLET_NAME')
  if (!status) flags.push('MISSING_STATUS')
  if (!phone) flags.push('MISSING_PHONE')
  if (!latitude || !longitude) flags.push('MISSING_COORDINATES')

  assignments.push({
    outlet_code: outletCode,
    outlet_name: outletName,
    territory_name: territory,
    bdm_code: clean(bdm['bdm_code']),
    bdm_name: clean(bdm['name']),
    outlet_status: status,
    is_active: true,
    assignment_status: 'PROPOSED_REVIEW',
    data_quality_flags: flags.join(';'),
  })
}

if (assignments.length !== outlets.length) {
  throw new Error('Assignment count does not match outlet count')
}

const outputPath = path.join(
  DATA_DIR,
  'bdm-outlet-assignments-review.csv'
)

const csv = Papa.unparse(assignments)
fs.writeFileSync(outputPath, csv, 'utf8')

console.log('Assignment preparation completed.')
console.log(`BDMs: ${bdms.length}`)
console.log(`Outlets: ${outlets.length}`)
console.log(`Proposed assignments: ${assignments.length}`)

console.log('\nOutlet status distribution:')

const statusCounts = {}

for (const assignment of assignments) {
  const status = assignment.outlet_status || 'MISSING'
  statusCounts[status] = (statusCounts[status] || 0) + 1
}

for (const [status, count] of Object.entries(statusCounts)) {
  console.log(`${status}: ${count}`)
}

console.log('\nData quality flags:')

const flagCounts = {}

for (const assignment of assignments) {
  if (!assignment.data_quality_flags) continue

  for (const flag of assignment.data_quality_flags.split(';')) {
    flagCounts[flag] = (flagCounts[flag] || 0) + 1
  }
}

for (const [flag, count] of Object.entries(flagCounts)) {
  console.log(`${flag}: ${count}`)
}

console.log(`\nOutput: ${outputPath}`)
console.log('Status: PROPOSED_REVIEW')
console.log('No Supabase records were modified.')
