import { supabase } from '../lib/supabase'

const PAGE_SIZE = 20

/**
 * Fetch outlets assigned to a BDM.
 * Supabase RLS provides an additional access-control layer.
 */
export async function getAssignedOutlets({
  bdmCode,
  page = 1,
  search = '',
  status = 'ALL',
  town = 'ALL',
} = {}) {
  if (!bdmCode) {
    throw new Error('BDM code is required')
  }

  if (!Number.isInteger(page) || page < 1) {
    throw new Error('Page must be a positive integer')
  }

  // 1. Fetch this BDM's active outlet assignments.
  const { data: assignments, error: assignmentError } = await supabase
    .from('outlet_assignments')
    .select('outlet_code')
    .eq('bdm_code', bdmCode)
    .eq('is_active', true)

  if (assignmentError) {
    throw new Error(assignmentError.message)
  }

  const outletCodes = (assignments || []).map(
    (assignment) => assignment.outlet_code
  )

  if (outletCodes.length === 0) {
    return {
      outlets: [],
      total: 0,
      page,
      pageSize: PAGE_SIZE,
      totalPages: 0,
    }
  }

  // 2. Query only assigned outlets.
  let query = supabase
    .from('outlets')
    .select(
      `
        outlet_code,
        outlet_name,
        outlet_type,
        town,
        owner_name,
        phone,
        onboarded_date,
        credit_days,
        latitude,
        longitude,
        status,
        payment_terms
      `,
      { count: 'exact' }
    )
    .in('outlet_code', outletCodes)

  // 3. Search outlet code, name, town or owner.
  const searchTerm = search.trim().replace(/[,%()]/g, '')

  if (searchTerm) {
    query = query.or(
      [
        `outlet_code.ilike.%${searchTerm}%`,
        `outlet_name.ilike.%${searchTerm}%`,
        `town.ilike.%${searchTerm}%`,
        `owner_name.ilike.%${searchTerm}%`,
      ].join(',')
    )
  }

  // 4. Apply status filter.
  if (status !== 'ALL') {
    if (status === 'MISSING') {
      query = query.or('status.is.null,status.eq.')
    } else {
      query = query.ilike('status', status)
    }
  }

  // 5. Apply town filter.
  if (town !== 'ALL') {
    query = query.eq('town', town)
  }

  // 6. Pagination and sorting.
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  const { data, error, count } = await query
    .order('outlet_code', { ascending: true })
    .range(from, to)

  if (error) {
    throw new Error(error.message)
  }

  return {
    outlets: data || [],
    total: count || 0,
    page,
    pageSize: PAGE_SIZE,
    totalPages: Math.ceil((count || 0) / PAGE_SIZE),
  }
}

/**
 * Fetch distinct towns from the BDM's assigned outlets.
 */
export async function getAssignedTowns(bdmCode) {
  if (!bdmCode) {
    throw new Error('BDM code is required')
  }

  const { data: assignments, error: assignmentError } = await supabase
    .from('outlet_assignments')
    .select('outlet_code')
    .eq('bdm_code', bdmCode)
    .eq('is_active', true)

  if (assignmentError) {
    throw new Error(assignmentError.message)
  }

  const outletCodes = (assignments || []).map(
    (assignment) => assignment.outlet_code
  )

  if (outletCodes.length === 0) return []

  const { data, error } = await supabase
    .from('outlets')
    .select('town')
    .in('outlet_code', outletCodes)
    .not('town', 'is', null)
    .order('town')

  if (error) {
    throw new Error(error.message)
  }

  return [...new Set((data || []).map((item) => item.town))]
}

/**
 * Fetch one outlet by code.
 */
export async function getOutletByCode(outletCode) {
  if (!outletCode) {
    throw new Error('Outlet code is required')
  }

  const { data, error } = await supabase
    .from('outlets')
    .select('*')
    .eq('outlet_code', outletCode)
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

/**
 * Fetch an outlet only if it is actively assigned to this BDM.
 */
export async function getAssignedOutletByCode(bdmCode, outletCode) {
  if (!bdmCode || !outletCode) {
    throw new Error('BDM code and outlet code are required')
  }

  // Verify active BDM assignment first.
  const { data: assignment, error: assignmentError } = await supabase
    .from('outlet_assignments')
    .select('outlet_code')
    .eq('bdm_code', bdmCode)
    .eq('outlet_code', outletCode)
    .eq('is_active', true)
    .maybeSingle()

  if (assignmentError) {
    throw new Error(assignmentError.message)
  }

  if (!assignment) {
    throw new Error('This outlet is not assigned to your account')
  }

  const { data, error } = await supabase
    .from('outlets')
    .select(`
      outlet_code,
      outlet_name,
      outlet_type,
      town,
      owner_name,
      phone,
      onboarded_date,
      credit_days,
      latitude,
      longitude,
      status,
      payment_terms
    `)
    .eq('outlet_code', outletCode)
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

/**
 * Fetch monthly billing history for an assigned outlet.
 */
export async function getOutletBillingHistory(bdmCode, outletCode) {
  if (!bdmCode || !outletCode) {
    throw new Error('BDM code and outlet code are required')
  }

  // Verify assignment before retrieving billing records.
  const { data: assignment, error: assignmentError } = await supabase
    .from('outlet_assignments')
    .select('outlet_code')
    .eq('bdm_code', bdmCode)
    .eq('outlet_code', outletCode)
    .eq('is_active', true)
    .maybeSingle()

  if (assignmentError) {
    throw new Error(assignmentError.message)
  }

  if (!assignment) {
    throw new Error('This outlet is not assigned to your account')
  }

  const { data, error } = await supabase
    .from('billing_monthly')
    .select('billing_month, units, billing_value')
    .eq('outlet_code', outletCode)
    .order('billing_month', { ascending: true })

  if (error) {
    throw new Error(error.message)
  }

  return data || []
}

/**
 * Fetch all assigned outlets with valid GPS coordinates for the map.
 * Uses pagination so the map is not limited to the directory's 20 rows.
 */
export async function getAssignedOutletsForMap(bdmCode) {
  if (!bdmCode) {
    throw new Error('BDM code is required')
  }

  const { data: assignments, error: assignmentError } = await supabase
    .from('outlet_assignments')
    .select('outlet_code')
    .eq('bdm_code', bdmCode)
    .eq('is_active', true)

  if (assignmentError) {
    throw new Error(assignmentError.message)
  }

  const outletCodes = (assignments || []).map(
    (assignment) => assignment.outlet_code
  )

  if (outletCodes.length === 0) {
    return { outlets: [], missingCoordinates: 0 }
  }

  const outlets = []
  const batchSize = 100

  for (let i = 0; i < outletCodes.length; i += batchSize) {
    const batch = outletCodes.slice(i, i + batchSize)

    const { data, error } = await supabase
      .from('outlets')
      .select(`
        outlet_code,
        outlet_name,
        town,
        owner_name,
        phone,
        latitude,
        longitude,
        status
      `)
      .in('outlet_code', batch)

    if (error) {
      throw new Error(error.message)
    }

    outlets.push(...(data || []))
  }

  const validOutlets = outlets.filter((outlet) => {
    const lat = Number(outlet.latitude)
    const lng = Number(outlet.longitude)

    return (
      outlet.latitude !== null &&
      outlet.longitude !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    )
  })

  return {
    outlets: validOutlets,
    missingCoordinates: outlets.length - validOutlets.length,
  }
}
