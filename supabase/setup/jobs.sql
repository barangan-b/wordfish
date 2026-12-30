-- Clean-up on a schedule. Run it once on a new Supabase project. Running it again changes nothing,
-- because a job replaces the one with the same name. Times are UTC.
create extension if not exists pg_cron with schema pg_catalog;

-- Ends matches both players walked away from, and deletes those that ended over 7 days ago.
select cron.schedule('duel-sweep', '*/5 * * * *', 'select duel.sweep()');

-- Deletes guests nobody has used for 30 days.
select cron.schedule('duel-forget-guests', '17 4 * * *', 'select duel.forget_guests()');

-- The log of these jobs would grow forever.
select cron.schedule(
  'duel-forget-job-runs', '27 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
