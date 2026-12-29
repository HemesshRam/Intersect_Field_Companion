import { supabase } from '../lib/supabase'

/**
 * Fetch all billing history for outlets assigned to a BDM.
 * Returns billing records grouped by outlet through the caller.
 */
export async function getAssignedBillingHistory(bdmCode) {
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

  const records = []
  const batchSize = 100

  for (let i = 0; i < outletCodes.length; i += batchSize) {
    const batch = outletCodes.slice(i, i + batchSize)

    const { data, error } = await supabase
      .from('billing_monthly')
      .select('outlet_code, billing_month, units, billing_value')
      .in('outlet_code', batch)
      .order('billing_month', { ascending: true })

    if (error) {
      throw new Error(error.message)
    }

    records.push(...(data || []))
  }

  return records
}

/**
 * Calculate billing trends for one outlet.
 */
export function calculateBillingTrend(records = []) {
  const sorted = [...records].sort(
    (a, b) => new Date(a.billing_month) - new Date(b.billing_month)
  )

  if (sorted.length < 2) {
    return {
      direction: 'INSUFFICIENT_DATA',
      percentageChange: null,
    }
  }

  const previous = Number(sorted[sorted.length - 2].billing_value)
  const latest = Number(sorted[sorted.length - 1].billing_value)

  if (!Number.isFinite(previous) || !Number.isFinite(latest)) {
    return {
      direction: 'INSUFFICIENT_DATA',
      percentageChange: null,
    }
  }

  if (previous === 0) {
    return {
      direction: latest > 0 ? 'INCREASED' : 'UNCHANGED',
      percentageChange: null,
    }
  }

  const percentageChange = ((latest - previous) / previous) * 100

  return {
    direction:
      percentageChange < -5
        ? 'DECLINING'
        : percentageChange > 5
          ? 'INCREASED'
          : 'STABLE',
    percentageChange: Number(percentageChange.toFixed(1)),
  }
}
