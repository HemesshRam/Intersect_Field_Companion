import { supabase } from '../lib/supabase'
import { createVisit, checkOutVisit } from './visitService'

export async function syncLocalVisit(localVisit) {
  if (!localVisit?.visit_id || !localVisit?.bdm_code) {
    throw new Error('Invalid local visit data')
  }

  const visitId = localVisit.visit_id

  // 1. Confirm whether the server already has this visit.
  const { data: existingVisit, error: fetchError } = await supabase
    .from('visits')
    .select('visit_id, checkout_time')
    .eq('visit_id', visitId)
    .maybeSingle()

  if (fetchError) throw new Error(fetchError.message)

  // 2. Create the visit only when it does not exist.
  if (!existingVisit) {
    const location = localVisit.location || {
      latitude: localVisit.latitude,
      longitude: localVisit.longitude,
      accuracy: localVisit.gps_accuracy,
    }

    await createVisit({
      ...localVisit,
      location,
    })
  }

  // 3. Synchronize checkout using the saved local timestamp.
  if (localVisit.checkout_time) {
    await checkOutVisit(
      visitId,
      localVisit.checkout_time,
      localVisit.duration_minutes
    )
  }

  // 4. Upload only checklist responses not already on the server.
  const responses = (localVisit.responses || []).filter(
    (item) => item.question?.trim() && item.response?.trim()
  )

  const { data: existingResponses, error: responseError } =
    await supabase
      .from('visit_checklist_responses')
      .select('question')
      .eq('visit_id', visitId)

  if (responseError) throw new Error(responseError.message)

  const existingQuestions = new Set(
    (existingResponses || []).map((item) => item.question)
  )

  const missingResponses = responses
    .filter((item) => !existingQuestions.has(item.question.trim()))
    .map((item) => ({
      visit_id: visitId,
      question: item.question.trim(),
      response: item.response.trim(),
    }))

  if (missingResponses.length > 0) {
    const { error } = await supabase
      .from('visit_checklist_responses')
      .upsert(missingResponses, {
        onConflict: 'visit_id,question',
        ignoreDuplicates: true,
      })

    if (error) throw new Error(error.message)
  }

  // 5. Create the follow-up only if it does not already exist.
  const action = localVisit.action?.trim()
  const dueDate = localVisit.due_date

  if (action && dueDate) {
    const { data: existingFollowUp, error: followUpError } =
      await supabase
        .from('follow_ups')
        .select('follow_up_id')
        .eq('visit_id', visitId)
        .eq('action_description', action)
        .eq('due_date', dueDate)
        .maybeSingle()

    if (followUpError) throw new Error(followUpError.message)

    if (!existingFollowUp) {
      const { error } = await supabase
        .from('follow_ups')
        .upsert({
          visit_id: visitId,
          outlet_code: localVisit.outlet_code,
          bdm_code: localVisit.bdm_code,
          action_description: action,
          due_date: dueDate,
          status: 'PENDING',
        }, {
          onConflict: 'visit_id,action_description,due_date',
          ignoreDuplicates: true,
        })

      if (error) throw new Error(error.message)
    }
  }

  return {
    visit_id: visitId,
    sync_status: 'SYNCED',
  }
}
