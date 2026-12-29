import fs from 'node:fs'
import path from 'node:path'
import Papa from 'papaparse'

const rawDir = path.resolve('data/raw')
const outputDir = path.resolve('data/processed')

fs.mkdirSync(outputDir, { recursive: true })

function readCsv(filename) {
  const content = fs.readFileSync(path.join(rawDir, filename), 'utf8')

  const result = Papa.parse(content, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
    transform: (value) => value.trim(),
  })

  if (result.errors.length) {
    throw new Error(`CSV parsing failed for ${filename}`)
  }

  return result.data
}

function clean(value) {
  return value === undefined || value === null || value === ''
    ? null
    : value
}

function toNumber(value) {
  const cleaned = clean(value)
  if (cleaned === null) return null

  const number = Number(cleaned)

  if (!Number.isFinite(number)) {
    throw new Error(`Invalid number: ${value}`)
  }

  return number
}
function normalizeCreditTerms(value) {
  const cleaned = clean(value)

  if (cleaned === null) {
    return {
      credit_days: null,
      payment_terms: null,
    }
  }

  if (cleaned.toUpperCase() === 'COD') {
    return {
      credit_days: null,
      payment_terms: 'COD',
    }
  }

  const normalized = cleaned.match(/^(\d+)(?:\s+days?)?$/i)

  if (!normalized) {
    throw new Error(`Unknown credit terms: ${value}`)
  }

  return {
    credit_days: Number(normalized[1]),
    payment_terms: 'CREDIT',
  }
}

function toDate(value) {
  if (!value) return null

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new Error(`Invalid date: ${value}`)
    }

    return value
  }

  // DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value.split('/').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new Error(`Invalid date: ${value}`)
    }

    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }

  // DD-MMM-YY (for example, 22-Jul-21)
  const abbreviatedDate = value.match(/^(\d{2})-([A-Za-z]{3})-(\d{2})$/)
  if (abbreviatedDate) {
    const [, dayText, monthText, yearText] = abbreviatedDate
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
    const month = months.indexOf(monthText.toLowerCase()) + 1
    const day = Number(dayText)
    const year = 2000 + Number(yearText)
    const date = new Date(Date.UTC(year, month - 1, day))

    if (
      month === 0 ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new Error(`Invalid date: ${value}`)
    }

    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }

  throw new Error(`Unsupported date format: ${value}`)
}

function writeCsv(filename, rows) {
  const csv = Papa.unparse(rows)
  fs.writeFileSync(path.join(outputDir, filename), csv, 'utf8')
  console.log(`Created ${filename}: ${rows.length} records`)
}

// 1. BDMs
const bdms = readCsv('bdms.csv').map((row) => ({
  bdm_code: clean(row['BDM Code']),
  name: clean(row.Name),
  territory: clean(row.Territory),
  phone: clean(row.Phone),
  joined_date: toDate(row.Joined),
}))

writeCsv('bdms-normalized.csv', bdms)

// 2. Outlets
const outlets = readCsv('outlets.csv').map((row) => {
  const creditTerms = normalizeCreditTerms(row['Credit Days'])

  return {
    outlet_code: clean(row['Outlet Code']),
    outlet_name: clean(row['Outlet Name']),
    outlet_type: clean(row.Type),
    town: clean(row.Town),
    owner_name: clean(row['Owner Name']),
    phone: clean(row.Phone),
    onboarded_date: toDate(row.Onboarded),
    credit_days: creditTerms.credit_days,
    payment_terms: creditTerms.payment_terms,
    latitude: toNumber(row.Latitude),
    longitude: toNumber(row.Longitude),
    status: clean(row.Status),
  }
})

writeCsv('outlets-normalized.csv', outlets)

// 3. Monthly billing
const billing = readCsv('billing-monthly.csv').map((row) => {
  const month = clean(row.Month)

  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error(`Invalid billing month: ${month}`)
  }

  return {
    outlet_code: clean(row['Outlet Code']),
    billing_month: `${month}-01`,
    units: toNumber(row.Units),
    billing_value: toNumber(row.Value),
  }
})

writeCsv('billing-monthly-normalized.csv', billing)

// 4. Historical visits
const visits = readCsv('visit-log.csv').map((row) => ({
  visit_id: clean(row['Visit ID']),
  bdm_code: clean(row['BDM Code']),
  outlet_code: clean(row['Outlet Code']),
  visit_date: toDate(row['Visit Date']),
  check_in: clean(row['Check In']),
  duration_minutes: toNumber(row['Duration (mins)']),
  purpose: clean(row.Purpose),
  remarks: clean(row.Remarks),
  source: 'HISTORICAL_IMPORT',
  verification_status: 'NOT_VERIFIED',
}))

writeCsv('visit-log-normalized.csv', visits)

console.log('\nCSV normalization completed successfully.')
console.log('Original files were not modified.')
