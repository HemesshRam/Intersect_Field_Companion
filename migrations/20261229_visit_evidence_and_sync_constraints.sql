-- Review and run this idempotent migration in Supabase SQL Editor after
-- reviewing the duplicate preflight queries. It does not change
-- verification_status.

alter table public.visits
  add column if not exists outlet_distance_m numeric,
  add column if not exists nearest_outlet_code text,
  add column if not exists nearest_outlet_margin_m numeric,
  add column if not exists location_check_status text;

-- Preflight for duplicate checklist answers and follow-ups. Resolve any rows
-- returned by these queries before creating the unique indexes below.
-- select visit_id, question, count(*) from public.visit_checklist_responses
-- group by visit_id, question having count(*) > 1;
-- select visit_id, action_description, due_date, count(*) from public.follow_ups
-- group by visit_id, action_description, due_date having count(*) > 1;

create unique index if not exists visit_checklist_responses_visit_question_uidx
  on public.visit_checklist_responses (visit_id, question);

create unique index if not exists follow_ups_visit_action_due_uidx
  on public.follow_ups (visit_id, action_description, due_date);
