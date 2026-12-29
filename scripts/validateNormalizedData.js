import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import Papa from 'papaparse'

const dir = path.resolve('data/processed')

const files = [
  ['bdms-normalized.csv', 12],
  ['outlets-normalized.csv', 820],
  ['billing-monthly-normalized.csv', 2142],
  ['visit-log-normalized.csv', 5904],
]

function readCsv(filename) {
  const content = fs.readFileSync(path.join(dir, filename), 'utf8')
  return Papa.parse(content, {
    header: true,
    skipEmptyLines: true,
  }).data
}

let failed = false

for (const [filename, expected] of files) {
  const rows = readCsv(filename)
  const passed = rows.length === expected

  console.log(
    `${passed ? 'PASS' : 'FAIL'} ${filename}: ${rows.length}/${expected}`,
  )

  if (!passed) failed = true
}

const outlets = readCsv('outlets-normalized.csv')
const billing = readCsv('billing-monthly-normalized.csv')
const visits = readCsv('visit-log-normalized.csv')

const codCount = outlets.filter(
  (r) => r.payment_terms === 'COD' && r.credit_days === '',
).length

const creditCount = outlets.filter(
  (r) => r.payment_terms === 'CREDIT' && r.credit_days !== '',
).length

const missingNames = outlets.filter((r) => !r.outlet_name).length

const historicalVisits = visits.filter(
  (r) =>
    r.source === 'HISTORICAL_IMPORT' &&
    r.verification_status === 'NOT_VERIFIED',
).length

const invalidBillingMonths = billing.filter(
  (r) => !/^\d{4}-\d{2}-01$/.test(r.billing_month),
).length

console.log('\nDetailed checks:')
console.log({ codCount, creditCount, missingNames })
console.log({ historicalVisits, invalidBillingMonths })

if (
  codCount !== 103 ||
  missingNames !== 9 ||
  historicalVisits !== 5904 ||
  invalidBillingMonths !== 0
) {
  failed = true
}

if (failed) {
  console.error('\nValidation failed. Do not import yet.')
  process.exitCode = 1
} else {
  console.log('\nAll normalized-data checks passed.')
}
