
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import Papa from 'papaparse'
import { createClient } from '@supabase/supabase-js'

const DATA_DIR = path.resolve('data/processed')
const BATCH_SIZE = 250
const APPLY = process.argv.includes('--apply')

const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseKey =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Supabase URL or secret key is missing from .env')
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

function readCsv(filename) {
  const filePath = path.join(DATA_DIR, filename)

  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing CSV file: ${filename}`)
  }

  const content = fs.readFileSync(filePath, 'utf8')

  const result = Papa.parse(content, {
    header: true,
    delimiter: ',',
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().replace(/^\uFEFF/, ''),
    transform: (value) => value.trim(),
  })

  if (result.errors.length) {
    throw new Error(
      `CSV parsing failed for ${filename}: ${JSON.stringify(result.errors)}`,
    )
  }

  return result.data
}

function nullable(value) {
  return value === '' || value === undefined ? null : value
}

function numberOrNull(value) {
  const cleaned = nullable(value)
  if (cleaned === null) return null

  const number = Number(cleaned)
  if (!Number.isFinite(number)) {
    throw new Error(`Invalid number: ${value}`)
  }

  return number
}

function monthToDate(value) {
  if (/^\d{4}-\d{2}$/.test(value)) {
    return `${value}-01`
  }
  return value
}

async function upsertBatches(table, rows, conflictColumn) {
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE)

    const { error } = await supabase
      .from(table)
      .upsert(batch, { onConflict: conflictColumn })

    if (error) {
      throw new Error(`${table} import failed: ${error.message}`)
    }

    console.log(`${table}: ${Math.min(i + batch.length, rows.length)}/${rows.length}`)
  }
}

function assertUnique(rows, key, label) {
  const values = rows.map((row) => row[key])
  if (values.some((value) => !value)) {
    throw new Error(`${label} contains an empty ${key}`)
  }

  if (new Set(values).size !== values.length) {
    throw new Error(`${label} contains duplicate ${key} values`)
  }
}

async function main() {
  console.log('Reading and validating CSV files...')

  const bdmsRaw = readCsv('bdms-normalized.csv')
  const territoriesRaw = readCsv('territories-reviewed.csv')
  const townMappingsRaw = readCsv('town-territory-mapping-reviewed.csv')
  const outletsRaw = readCsv('outlets-import-ready.csv')
  const billingRaw = readCsv('billing-monthly-normalized.csv')
  const visitsRaw = readCsv('visit-log-normalized.csv')

  const bdms = bdmsRaw.map((row) => ({
    bdm_code: row.bdm_code,
    name: row.name,
    territory: row.territory,
    phone: nullable(row.phone),
    joined_date: nullable(row.joined_date),
  }))

  const territories = territoriesRaw.map((row) => ({
    territory_name: row.territory_name,
  }))

  const townMappings = townMappingsRaw.map((row) => ({
    canonical_town: row.canonical_town,
    territory_name: row.territory_name,
  }))

  const outlets = outletsRaw.map((row) => ({
    outlet_code: row.outlet_code,
    outlet_name: nullable(row.outlet_name),
    outlet_type: nullable(row.outlet_type),
    town: row.town,
    owner_name: nullable(row.owner_name),
    phone: nullable(row.phone),
    onboarded_date: nullable(row.onboarded_date),
    credit_days: numberOrNull(row.credit_days),
    payment_terms: nullable(row.payment_terms),
    latitude: numberOrNull(row.latitude),
    longitude: numberOrNull(row.longitude),
    status: nullable(row.status),
  }))

  const billing = billingRaw.map((row) => ({
    outlet_code: row.outlet_code,
    billing_month: monthToDate(row.billing_month),
    units: numberOrNull(row.units),
    billing_value: numberOrNull(row.billing_value),
  }))

  const visits = visitsRaw.map((row) => ({
    visit_id: row.visit_id,
    bdm_code: row.bdm_code,
    outlet_code: row.outlet_code,
    visit_date: row.visit_date,
    check_in: nullable(row.check_in),
    duration_minutes: numberOrNull(row.duration_minutes),
    purpose: nullable(row.purpose),
    remarks: nullable(row.remarks),
    source: 'HISTORICAL_IMPORT',
    verification_status: 'NOT_VERIFIED',
  }))

  assertUnique(bdms, 'bdm_code', 'BDMs')
  assertUnique(territories, 'territory_name', 'Territories')
  assertUnique(outlets, 'outlet_code', 'Outlets')
  assertUnique(visits, 'visit_id', 'Visits')

  const territoryNames = new Set(
    territories.map((row) => row.territory_name),
  )

  const bdmCodes = new Set(bdms.map((row) => row.bdm_code))
  const outletCodes = new Set(outlets.map((row) => row.outlet_code))

  for (const bdm of bdms) {
    if (!territoryNames.has(bdm.territory)) {
      throw new Error(
        `BDM ${bdm.bdm_code} references unknown territory ${bdm.territory}`,
      )
    }
  }

  for (const mapping of townMappings) {
    if (!territoryNames.has(mapping.territory_name)) {
      throw new Error(
        `Town ${mapping.canonical_town} references unknown territory`,
      )
    }
  }

  for (const outlet of outlets) {
    if (!townMappings.some((mapping) =>
      mapping.canonical_town === outlet.town
    )) {
      throw new Error(
        `Outlet ${outlet.outlet_code} has unmapped town ${outlet.town}`,
      )
    }
  }

  for (const row of billing) {
    if (!outletCodes.has(row.outlet_code)) {
      throw new Error(`Billing references unknown outlet ${row.outlet_code}`)
    }
  }

  for (const visit of visits) {
    if (!bdmCodes.has(visit.bdm_code)) {
      throw new Error(`Visit ${visit.visit_id} references unknown BDM`)
    }
    if (!outletCodes.has(visit.outlet_code)) {
      throw new Error(`Visit ${visit.visit_id} references unknown outlet`)
    }
  }

  console.log('\nValidation passed. Import plan:')
  console.table([
    { table: 'bdms', records: bdms.length },
    { table: 'territories', records: territories.length },
    { table: 'territory_towns', records: townMappings.length },
    { table: 'outlets', records: outlets.length },
    { table: 'billing_monthly', records: billing.length },
    { table: 'visits', records: visits.length },
  ])

  if (!APPLY) {
    console.log('\nDRY RUN ONLY. No database records were changed.')
    console.log('Run with --apply to perform the import.')
    return
  }

  console.log('\nStarting Supabase import...')

  await upsertBatches('bdms', bdms, 'bdm_code')
  await upsertBatches('territories', territories, 'territory_name')

  const { data: territoryRows, error: territoryError } =
    await supabase
      .from('territories')
      .select('territory_id, territory_name')

  if (territoryError) {
    throw new Error(`Could not retrieve territories: ${territoryError.message}`)
  }

  const territoryIds = new Map(
    territoryRows.map((row) => [
      row.territory_name,
      row.territory_id,
    ]),
  )

  const territoryTownRows = townMappings.map((row) => ({
    territory_id: territoryIds.get(row.territory_name),
    town_name: row.canonical_town,
  }))

  if (territoryTownRows.some((row) => !row.territory_id)) {
    throw new Error('Could not resolve all territory IDs')
  }

  await upsertBatches(
    'territory_towns',
    territoryTownRows,
    'territory_id,town_name',
  )

  await upsertBatches('outlets', outlets, 'outlet_code')

  await upsertBatches(
    'billing_monthly',
    billing,
    'outlet_code,billing_month',
  )

  await upsertBatches('visits', visits, 'visit_id')

  console.log('\nImport requests completed.')
  console.log('Next: verify database record counts in Supabase.')
}

main().catch((error) => {
  console.error('\nIMPORT STOPPED:', error.message)
  process.exitCode = 1
})
