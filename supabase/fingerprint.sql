-- Lists everything the duel rules consist of. Run it on two databases to see whether they match.
-- Leaves out what differs between Postgres versions.
with mine as (
  select p.*, p.pronamespace::regnamespace::text as schema
  from pg_proc p
  where p.pronamespace = 'duel'::regnamespace
    or p.pronamespace = 'public'::regnamespace and p.proname like 'duel\_%'
),
tables as (
  select c.oid, c.relname, c.relrowsecurity from pg_class c
  where c.relnamespace = 'duel'::regnamespace and c.relkind = 'r'
)
select 'function' as kind,
  format('%s.%s(%s)', schema, proname, pg_get_function_arguments(oid)) as name,
  concat_ws(' ', md5(prosrc), provolatile, case when prosecdef then 'definer' else 'invoker' end,
    proconfig::text, 'for',
    (
      select string_agg(r.rolname, ',' order by r.rolname) from pg_roles r
      where r.rolname in ('anon', 'authenticated', 'service_role')
        and has_function_privilege(r.oid, mine.oid, 'execute')
    )
  ) as detail
from mine
union all
select 'column', format('%s.%s', t.relname, a.attname),
  concat_ws(' ', format_type(a.atttypid, a.atttypmod), case when a.attnotnull then 'required' end,
    pg_get_expr(d.adbin, d.adrelid))
from tables t
join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
left join pg_attrdef d on d.adrelid = t.oid and d.adnum = a.attnum
union all
select 'table', relname, case when relrowsecurity then 'locked' else 'open' end
  || case when has_table_privilege('authenticated', oid, 'select, insert, update, delete')
    or has_table_privilege('anon', oid, 'select, insert, update, delete') then ' readable' else '' end
from tables
union all
select 'index', i.indexrelid::regclass::text, case when i.indisunique then 'unique' else 'plain' end
from pg_index i join tables t on t.oid = i.indrelid
union all
select 'policy', p.polname, concat_ws(' ', p.polrelid::regclass::text, p.polcmd,
  (select string_agg(r.rolname, ',' order by r.rolname) from pg_roles r where r.oid = any (p.polroles)))
from pg_policy p
where p.polrelid = 'realtime.messages'::regclass or p.polrelid in (select oid from tables)
union all
select 'settings', 'duel.settings', (to_jsonb(s) - 'list_version')::text from duel.settings s
order by 1, 2;
