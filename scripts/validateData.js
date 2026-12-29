import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'

const rawDir = path.resolve('data/raw')

function readCsv(filename) {
  const content = fs.readFileSync(path.join(rawDir, filename), 'utf8')
  const result = Papa.parse(content, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
    transform: (value) => value.trim(),
  })

  if (result.errors.length) {
    console.warn(`Parsing warnings in ${filename}:`, result.errors.slice(0, 5))
  }

  return result.data
}

const bdms = readCsv('bdms.csv')
const outlets = readCsv('outlets.csv')
const billing = readCsv('billing-monthly.csv')
const visits = readCsv('visit-log.csv')

const bdmCodes = new Set(bdms.map((r) => r['BDM Code']))
const outletCodes = new Set(outlets.map((r) => r['Outlet Code']))

function duplicates(values) {
  const seen = new Set()
  const repeated = new Set()

  for (const value of values) {
    if (!value) continue
    if (seen.has(value)) repeated.add(value)
    seen.add(value)
  }

  return [...repeated]
}

function validDate(value) {
  if (!value) return false

  // ISO date: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
  }

  // Indian-style date: DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value.split('/').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
  }

  return false
}

function numeric(value) {
  return value !== '' && Number.isFinite(Number(value))
}

const billingKeys = billing.map(
  (r) => `${r['Outlet Code']}|${r.Month}`,
)

const invalidBillingMonths = billing.filter(
  (r) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(r.Month),
)

const invalidBillingNumbers = billing.filter(
  (r) =>
    !numeric(r.Units) ||
    !numeric(r.Value) ||
    Number(r.Units) < 0 ||
    Number(r.Value) < 0,
)

const billingUnknownOutlets = billing.filter(
  (r) => !outletCodes.has(r['Outlet Code']),
)

const invalidVisitDates = visits.filter(
  (r) => !validDate(r['Visit Date']),
)

const visitsUnknownBdms = visits.filter(
  (r) => !bdmCodes.has(r['BDM Code']),
)

const visitsUnknownOutlets = visits.filter(
  (r) => !outletCodes.has(r['Outlet Code']),
)

const missingOutletNames = outlets.filter(
  (r) => !r['Outlet Name'],
)

const invalidCoordinates = outlets.filter((r) => {
  const lat = r.Latitude
  const lon = r.Longitude

  if (!lat && !lon) return false
  if (!numeric(lat) || !numeric(lon)) return true

  return (
    Number(lat) < -90 ||
    Number(lat) > 90 ||
    Number(lon) < -180 ||
    Number(lon) > 180
  )
})

const incompleteCoordinates = outlets.filter(
  (r) => Boolean(r.Latitude) !== Boolean(r.Longitude),
)

const report = {
  recordCounts: {
    bdms: bdms.length,
    outlets: outlets.length,
    billing: billing.length,
    visits: visits.length,
    total: bdms.length + outlets.length + billing.length + visits.length,
  },

  duplicateChecks: {
    bdmCodes: duplicates(bdms.map((r) => r['BDM Code'])),
    outletCodes: duplicates(outlets.map((r) => r['Outlet Code'])),
    visitIds: duplicates(visits.map((r) => r['Visit ID'])),
    outletMonthBillingKeys: duplicates(billingKeys),
  },

  missingData: {
    outletNames: missingOutletNames.length,
    outletNameExamples: missingOutletNames.slice(0, 10).map(
      (r) => r['Outlet Code'],
    ),
  },

  foreignKeyChecks: {
    billingUnknownOutlets: billingUnknownOutlets.length,
    billingUnknownOutletExamples: billingUnknownOutlets.slice(0, 10),
    visitsUnknownBdms: visitsUnknownBdms.length,
    visitsUnknownBdmExamples: visitsUnknownBdms.slice(0, 10),
    visitsUnknownOutlets: visitsUnknownOutlets.length,
    visitsUnknownOutletExamples: visitsUnknownOutlets.slice(0, 10),
  },

  dateAndBillingChecks: {
    invalidVisitDates: invalidVisitDates.length,
    invalidVisitDateExamples: invalidVisitDates.slice(0, 10),
    invalidBillingMonths: invalidBillingMonths.length,
    invalidBillingMonthExamples: invalidBillingMonths.slice(0, 10),
    invalidBillingNumbers: invalidBillingNumbers.length,
    invalidBillingNumberExamples: invalidBillingNumbers.slice(0, 10),
  },

  coordinateChecks: {
    invalidCoordinates: invalidCoordinates.length,
    invalidCoordinateExamples: invalidCoordinates.slice(0, 10),
    incompleteCoordinates: incompleteCoordinates.length,
    incompleteCoordinateExamples: incompleteCoordinates.slice(0, 10),
  },
}

console.log('\n========== DEEP DATA VALIDATION ==========\n')
console.log(JSON.stringify(report, null, 2))

fs.mkdirSync('data/processed', { recursive: true })

fs.writeFileSync(
  'data/processed/deep-validation-report.json',
  JSON.stringify(report, null, 2),
)

console.log('\nReport saved to data/processed/deep-validation-report.json')