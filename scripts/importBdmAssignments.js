import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import Papa from 'papaparse'
import { createClient } from '@supabase/supabase-js'

const applyMode = process.argv.includes('--apply')

const env = process.env
const supabaseUrl = env.VITE_SUPABASE_URL
const secretKey =
  env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !secretKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or SUPABASE_SECRET_KEY in .env'
  )
}

const supabase = createClient(supabaseUrl, secretKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

const csvPath = path.resolve(
  'data/processed/bdm-outlet-assignments-review.csv'
)

const parsed = Papa.parse(
  fs.readFileSync(csvPath, 'utf8'),
  {
    header: true,
    skipEmptyLines: true,
    delimiter: ',',
    transformHeader: (header) =>
      header.replace(/^\uFEFF/, '').trim(),
  }
)

if (parsed.errors.length) {
  throw new Error(`CSV errors: ${JSON.stringify(parsed.errors)}`)
}

const rows = parsed.data

if (rows.length !== 820) {
  throw new Error(`Expected 820 assignments, found ${rows.length}`)
}

const outletCodes = rows.map((row) => row.outlet_code)
const uniqueOutletCodes = new Set(outletCodes)

if (uniqueOutletCodes.size !== rows.length) {
  throw new Error('Duplicate outlet codes found in CSV')
}

for (const row of rows) {
  if (
    !row.outlet_code ||
    !row.bdm_code ||
    row.is_active !== 'true' ||
    row.assignment_status !== 'PROPOSED_REVIEW'
  ) {
    throw new Error(
      `Invalid assignment row: ${JSON.stringify(row)}`
    )
  }
}

async function fetchAll(table, column) {
  const pageSize = 1000
  let offset = 0
  const values = []

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(column)
      .range(offset, offset + pageSize - 1)

    if (error) {
      throw new Error(`${table} lookup failed: ${error.message}`)
    }

    values.push(...data.map((row) => row[column]))

    if (data.length < pageSize) break
    offset += pageSize
  }

  return new Set(values)
}

async function main() {
  console.log('Checking Supabase before import...')

  const [existingOutlets, existingBdms] = await Promise.all([
    fetchAll('outlets', 'outlet_code'),
    fetchAll('bdms', 'bdm_code'),
  ])

  const missingOutlets = rows.filter(
    (row) => !existingOutlets.has(row.outlet_code)
  )

  const missingBdms = rows.filter(
    (row) => !existingBdms.has(row.bdm_code)
  )

  if (missingOutlets.length || missingBdms.length) {
    throw new Error(
      `Reference check failed. Missing outlets: ${missingOutlets.length}; missing BDMs: ${missingBdms.length}`
    )
  }

  const { count, error: countError } = await supabase
    .from('outlet_assignments')
    .select('*', { count: 'exact', head: true })

  if (countError) {
    throw new Error(
      `Assignment count check failed: ${countError.message}`
    )
  }

  if (count !== 0) {
    throw new Error(
      `Import stopped: outlet_assignments already contains ${count} records.`
    )
  }

  const payload = rows.map((row) => ({
    outlet_code: row.outlet_code,
    bdm_code: row.bdm_code,
    is_active: true,
  }))

  console.log('\nPre-import validation passed.')
  console.log(`CSV assignments: ${payload.length}`)
  console.log(`Existing outlets: ${existingOutlets.size}`)
  console.log(`Existing BDMs: ${existingBdms.size}`)
  console.log(`Missing outlet references: ${missingOutlets.length}`)
  console.log(`Missing BDM references: ${missingBdms.length}`)
  console.log(`Existing assignments: ${count}`)

  if (!applyMode) {
    console.log('\nDRY RUN ONLY.')
    console.log('No Supabase records were modified.')
    console.log('Run with --apply to insert the assignments.')
    return
  }

  console.log('\nApplying assignments...')

  const { error: insertError } = await supabase
    .from('outlet_assignments')
    .insert(payload)

  if (insertError) {
    throw new Error(`Assignment insert failed: ${insertError.message}`)
  }

  const { count: finalCount, error: verifyError } = await supabase
    .from('outlet_assignments')
    .select('*', { count: 'exact', head: true })

  if (verifyError) {
    throw new Error(
      `Insert completed, but verification failed: ${verifyError.message}`
    )
  }

  console.log('\nImport request completed.')
  console.log(`Final assignment count: ${finalCount}`)

  if (finalCount !== 820) {
    throw new Error(
      `Expected 820 assignments after import, found ${finalCount}`
    )
  }

  console.log('SUCCESS: All 820 assignments are present.')
}

main().catch((error) => {
  console.error('\nERROR:', error.message)
  process.exitCode = 1
})
