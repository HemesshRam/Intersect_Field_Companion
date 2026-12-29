
import { supabase } from '../lib/supabase'

function getLocalDateTimeParts(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')

  return {
    date: `${year}-${month}-${day}`,
    time: `${hours}:${minutes}:${seconds}`,
  }
}

/**
 * Fetch visits belonging to the logged-in BDM.
 */
export async function getBdmVisits(bdmCode, limit = 50) {
  if (!bdmCode) {
    throw new Error('BDM code is required')
  }

  const { data, error } = await supabase
    .from('visits')
    .select(`
      visit_id,
      bdm_code,
      outlet_code,
      visit_date,
      check_in,
      duration_minutes,
      purpose,
      remarks,
      source,
      checkin_time,
      checkout_time,
      latitude,
      longitude,
      gps_accuracy,
      verification_status,
      created_at
    `)
    .eq('bdm_code', bdmCode)
    .order('visit_date', { ascending: false })
    .limit(limit)

  if (error) throw new Error(error.message)

  return data || []
}

/**
 * Fetch pending or in-progress follow-ups.
 */
export async function getPendingFollowUps(bdmCode) {
  if (!bdmCode) {
    throw new Error('BDM code is required')
  }

  const { data, error } = await supabase
    .from('follow_ups')
    .select(`
      follow_up_id,
      visit_id,
      outlet_code,
      bdm_code,
      action_description,
      due_date,
      status,
      created_at
    `)
    .eq('bdm_code', bdmCode)
    .in('status', ['PENDING', 'IN_PROGRESS'])
    .order('due_date', { ascending: true })

  if (error) throw new Error(error.message)

  return data || []
}

/**
 * Create a visit and record GPS-assisted check-in.
 * Location must come from getCurrentLocation().
 */
export async function createVisit(visit) {
  const {
    visit_id,
    bdm_code,
    outlet_code,
    purpose,
    remarks = null,
    location,
    visit_date,
    check_in,
    checkin_time,
    outlet_distance_m,
    nearest_outlet_code,
    nearest_outlet_margin_m,
    location_check_status,
  } = visit || {}

  if (!visit_id || !bdm_code || !outlet_code || !purpose) {
    throw new Error(
      'Visit ID, BDM code, outlet code and purpose are required'
    )
  }

  if (
    !location ||
    !Number.isFinite(location.latitude) ||
    !Number.isFinite(location.longitude) ||
    !Number.isFinite(location.accuracy)
  ) {
    throw new Error('A valid GPS location is required for check-in')
  }

  if (
    location.latitude < -90 ||
    location.latitude > 90 ||
    location.longitude < -180 ||
    location.longitude > 180 ||
    location.accuracy < 0
  ) {
    throw new Error('GPS location values are invalid')
  }

  const now = new Date()
  const localParts = getLocalDateTimeParts(now)

  const { data, error } = await supabase
    .from('visits')
    .insert({
      visit_id,
      bdm_code,
      outlet_code,
      visit_date: visit_date || localParts.date,
      check_in: check_in || localParts.time,
      checkin_time: checkin_time || now.toISOString(),
      latitude: location.latitude,
      longitude: location.longitude,
      gps_accuracy: location.accuracy,
      outlet_distance_m,
      nearest_outlet_code,
      nearest_outlet_margin_m,
      location_check_status,
      purpose,
      remarks,
      source: 'APPLICATION',
      verification_status: 'NOT_VERIFIED',
    })
    .select()
    .single()

  if (error) throw new Error(error.message)

  return data
}

/**
 * Record check-out and calculate visit duration.
 * Does not modify GPS evidence or verification status.
 */
export async function checkOutVisit(
  visitId,
  savedCheckoutTime = null,
  savedDurationMinutes = null
) {
  if (!visitId) {
    throw new Error('Visit ID is required')
  }

  const { data: visit, error: fetchError } = await supabase
    .from('visits')
    .select('visit_id, checkin_time, checkout_time, duration_minutes, source')
    .eq('visit_id', visitId)
    .single()

  if (fetchError) throw new Error(fetchError.message)

  if (visit.source !== 'APPLICATION') {
    throw new Error('Only application visits can be checked out here')
  }

  if (!visit.checkin_time) {
    throw new Error('This visit does not have a check-in timestamp')
  }

  if (visit.checkout_time) {
    return visit
  }

  const checkoutTime = savedCheckoutTime
    ? new Date(savedCheckoutTime)
    : new Date()
  const checkinTime = new Date(visit.checkin_time)
  const calculatedDuration =
    (checkoutTime.getTime() - checkinTime.getTime()) / 60000

  if (
    !Number.isFinite(calculatedDuration) ||
    calculatedDuration < 0
  ) {
    throw new Error('Invalid visit duration')
  }

  const durationMinutes =
    Number.isFinite(savedDurationMinutes) &&
    savedDurationMinutes >= 0
      ? savedDurationMinutes
      : Math.round(calculatedDuration * 100) / 100

  const { data, error } = await supabase
    .from('visits')
    .update({
      checkout_time: checkoutTime.toISOString(),
      duration_minutes: durationMinutes,
    })
    .eq('visit_id', visitId)
    .is('checkout_time', null)
    .select()
    .maybeSingle()

  if (error) throw new Error(error.message)

  if (!data) {
    const { data: existing, error: retryError } = await supabase
      .from('visits')
      .select('visit_id, checkin_time, checkout_time, duration_minutes, source')
      .eq('visit_id', visitId)
      .single()

    if (retryError) throw new Error(retryError.message)
    if (!existing.checkout_time) {
      throw new Error('Checkout could not be confirmed')
    }

    return existing
  }

  return data
}

/**
 * Record checklist responses for a visit.
 */
export async function saveChecklistResponses(visitId, responses = []) {
  if (!visitId) {
    throw new Error('Visit ID is required')
  }

  if (!Array.isArray(responses)) {
    throw new Error('Checklist responses must be an array')
  }

  if (responses.length > 5) {
    throw new Error('A maximum of 5 checklist responses is allowed')
  }

  if (responses.length === 0) return []

  const records = responses.map((item) => {
    if (!item.question?.trim() || !item.response?.trim()) {
      throw new Error('Each checklist question and response is required')
    }

    return {
      visit_id: visitId,
      question: item.question.trim(),
      response: item.response.trim(),
    }
  })

  const { data, error } = await supabase
    .from('visit_checklist_responses')
    .insert(records)
    .select()

  if (error) throw new Error(error.message)

  return data || []
}

/**
 * Create a follow-up action for a visit.
 */
export async function createFollowUp({
  visitId,
  outletCode,
  bdmCode,
  actionDescription,
  dueDate,
}) {
  if (
    !visitId ||
    !outletCode ||
    !bdmCode ||
    !actionDescription?.trim() ||
    !dueDate
  ) {
    throw new Error('All follow-up fields are required')
  }

  const { data, error } = await supabase
    .from('follow_ups')
    .insert({
      visit_id: visitId,
      outlet_code: outletCode,
      bdm_code: bdmCode,
      action_description: actionDescription.trim(),
      due_date: dueDate,
      status: 'PENDING',
    })
    .select()
    .single()

  if (error) throw new Error(error.message)

  return data
}

/**
 * Update follow-up status.
 */
export async function updateFollowUpStatus(followUpId, status) {
  const allowedStatuses = [
    'PENDING',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
  ]

  if (!followUpId || !allowedStatuses.includes(status)) {
    throw new Error('Invalid follow-up ID or status')
  }

  const { data, error } = await supabase
    .from('follow_ups')
    .update({ status })
    .eq('follow_up_id', followUpId)
    .select()
    .single()

  if (error) throw new Error(error.message)

  return data
}
