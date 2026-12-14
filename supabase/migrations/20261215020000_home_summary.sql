-- Richer book list for the home screen: entry count, this month's totals and a few member profiles.
drop function if exists public.list_my_books();

create function public.list_my_books()
returns table (
  id uuid, name text, currency text, role public.book_role, created_at timestamptz, updated_at timestamptz,
  member_count int, total_in numeric, total_out numeric, last_activity timestamptz,
  entry_count int, month_in numeric, month_out numeric, members jsonb
)
language sql stable security definer set search_path = public
as $$
  select b.id, b.name, b.currency, m.role, b.created_at, b.updated_at,
    (select count(*)::int from public.book_members x where x.book_id = b.id),
    coalesce(s.tin, 0), coalesce(s.tout, 0),
    greatest(b.updated_at, s.last_at),
    coalesce(s.cnt, 0),
    coalesce(s.min, 0), coalesce(s.mout, 0),
    coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email, 'full_name', p.full_name) order by x.created_at)
      from (select * from public.book_members x where x.book_id = b.id order by x.created_at limit 5) x
      join public.profiles p on p.id = x.user_id
    ), '[]'::jsonb)
  from public.books b
  join public.book_members m on m.book_id = b.id and m.user_id = auth.uid()
  left join lateral (
    select
      sum(t.amount) filter (where t.type = 'in') tin,
      sum(t.amount) filter (where t.type = 'out') tout,
      sum(t.amount) filter (where t.type = 'in' and t.txn_date >= date_trunc('month', current_date)) min,
      sum(t.amount) filter (where t.type = 'out' and t.txn_date >= date_trunc('month', current_date)) mout,
      count(*)::int cnt,
      max(t.updated_at) last_at
    from public.transactions t where t.book_id = b.id
  ) s on true
  order by 10 desc nulls last;
$$;

revoke execute on function public.list_my_books() from anon, public;
grant execute on function public.list_my_books() to authenticated;
