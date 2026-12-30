-- Local versions of the parts of Supabase that duels use. Never run this on Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;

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

-- Realtime checks who may listen by reading this table as the player.
create table realtime.messages (
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false
);
alter table realtime.messages enable row level security;
grant usage on schema realtime to anon, authenticated;
grant select, insert on realtime.messages to anon, authenticated;

create function realtime.topic() returns text
language sql stable
as $$ select nullif(current_setting('realtime.topic', true), '') $$;

create table auth.users (
  id uuid primary key,
  is_anonymous boolean not null default false,
  created_at timestamptz,
  last_sign_in_at timestamptz
);
create table auth.sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz,
  updated_at timestamptz,
  -- Without a time zone in Supabase too. It holds UTC.
  refreshed_at timestamp
);
