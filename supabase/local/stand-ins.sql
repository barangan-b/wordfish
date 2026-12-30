-- Local versions of the parts of Supabase that duels use. Never run this on Supabase.
create role anon nologin;
create role authenticated nologin;

create schema auth;
grant usage on schema auth to anon, authenticated;

create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create schema realtime;

create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void
language plpgsql
as $$
begin
  perform pg_notify('realtime', jsonb_build_object('topic', topic, 'payload', payload)::text);
end
$$;
