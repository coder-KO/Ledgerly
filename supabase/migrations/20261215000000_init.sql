-- Ledgerly: shared expense books
-- Tables: profiles, books, book_members, book_invites, transactions, transaction_logs
-- Every write to transactions is recorded in transaction_logs by a trigger.

create extension if not exists citext;

-- ───────────────────────────── Types ─────────────────────────────
create type public.book_role as enum ('owner', 'editor', 'viewer');
create type public.txn_type as enum ('in', 'out');
create type public.log_action as enum ('created', 'updated', 'deleted');

-- ───────────────────────────── Tables ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email citext not null,
  full_name text,
  created_at timestamptz not null default now()
);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  currency text not null default 'INR' check (char_length(currency) = 3),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.book_members (
  book_id uuid not null references public.books (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.book_role not null default 'editor',
  created_at timestamptz not null default now(),
  primary key (book_id, user_id)
);
create index book_members_user_idx on public.book_members (user_id);

create table public.book_invites (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  email citext not null,
  role public.book_role not null default 'editor' check (role <> 'owner'),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (book_id, email)
);
create index book_invites_email_idx on public.book_invites (email);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  type public.txn_type not null,
  amount numeric(14, 2) not null check (amount > 0),
  description text check (char_length(description) <= 500),
  party text check (char_length(party) <= 120),
  category text check (char_length(category) <= 60),
  txn_date date not null default current_date,
  attachment_path text,
  attachment_name text,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index transactions_book_date_idx on public.transactions (book_id, txn_date desc, created_at desc);

-- Change log. transaction_id intentionally has no FK so history survives deletes.
create table public.transaction_logs (
  id bigint generated always as identity primary key,
  transaction_id uuid not null,
  book_id uuid not null references public.books (id) on delete cascade,
  action public.log_action not null,
  actor_id uuid references public.profiles (id) on delete set null,
  changes jsonb,      -- { field: { from, to } } for updates
  snapshot jsonb not null, -- row after create/update, row before delete
  created_at timestamptz not null default now()
);
create index transaction_logs_txn_idx on public.transaction_logs (transaction_id, created_at desc);
create index transaction_logs_book_idx on public.transaction_logs (book_id, created_at desc);

-- ───────────────────────────── Helpers ─────────────────────────────
create or replace function public.book_role_of(p_book uuid)
returns public.book_role
language sql stable security definer set search_path = public
as $$
  select role from public.book_members where book_id = p_book and user_id = auth.uid();
$$;

create or replace function public.is_book_member(p_book uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.book_members where book_id = p_book and user_id = auth.uid());
$$;

create or replace function public.can_edit_book(p_book uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.book_members
    where book_id = p_book and user_id = auth.uid() and role in ('owner', 'editor')
  );
$$;

create or replace function public.is_book_owner(p_book uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.book_members
    where book_id = p_book and user_id = auth.uid() and role = 'owner'
  );
$$;

-- For storage paths "<book_id>/<file>": compare as text so malformed paths never error.
create or replace function public.is_book_member_text(p_book text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.book_members where book_id::text = p_book and user_id = auth.uid());
$$;

create or replace function public.can_edit_book_text(p_book text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.book_members
    where book_id::text = p_book and user_id = auth.uid() and role in ('owner', 'editor')
  );
$$;

-- ───────────────────────────── Triggers ─────────────────────────────
-- New auth user → profile, and turn any pending invites into memberships.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;

  insert into public.book_members (book_id, user_id, role)
  select i.book_id, new.id, i.role from public.book_invites i where i.email = new.email::citext
  on conflict do nothing;

  delete from public.book_invites where email = new.email::citext;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_transaction()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.book_id := old.book_id; -- transactions never move between books
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  new.updated_at := now();
  new.description := nullif(trim(new.description), '');
  new.party := nullif(trim(new.party), '');
  new.category := nullif(trim(new.category), '');
  return new;
end;
$$;

create trigger transactions_touch
  before insert or update on public.transactions
  for each row execute function public.touch_transaction();

create or replace function public.log_transaction_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  diff jsonb := '{}'::jsonb;
  k text;
  o jsonb;
  n jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.transaction_logs (transaction_id, book_id, action, actor_id, snapshot)
    values (new.id, new.book_id, 'created', auth.uid(), to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    o := to_jsonb(old);
    n := to_jsonb(new);
    foreach k in array array['type', 'amount', 'description', 'party', 'category', 'txn_date', 'attachment_name'] loop
      if (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_object('from', o -> k, 'to', n -> k));
      end if;
    end loop;
    if diff <> '{}'::jsonb then
      insert into public.transaction_logs (transaction_id, book_id, action, actor_id, changes, snapshot)
      values (new.id, new.book_id, 'updated', auth.uid(), diff, n);
    end if;
    return new;
  else
    insert into public.transaction_logs (transaction_id, book_id, action, actor_id, snapshot)
    values (old.id, old.book_id, 'deleted', auth.uid(), to_jsonb(old));
    return old;
  end if;
end;
$$;

create trigger transactions_log
  after insert or update or delete on public.transactions
  for each row execute function public.log_transaction_change();

create or replace function public.touch_book()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.created_by := old.created_by;
  return new;
end;
$$;

create trigger books_touch
  before update on public.books
  for each row execute function public.touch_book();

-- ───────────────────────────── RPCs ─────────────────────────────
create or replace function public.create_book(p_name text, p_currency text default 'INR')
returns public.books
language plpgsql security definer set search_path = public
as $$
declare
  b public.books;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.books (name, currency, created_by)
  values (trim(p_name), upper(coalesce(p_currency, 'INR')), auth.uid())
  returning * into b;
  insert into public.book_members (book_id, user_id, role) values (b.id, auth.uid(), 'owner');
  return b;
end;
$$;

-- Books I belong to, with totals for the list screen.
create or replace function public.list_my_books()
returns table (
  id uuid, name text, currency text, role public.book_role, created_at timestamptz,
  updated_at timestamptz, member_count int, total_in numeric, total_out numeric, last_activity timestamptz
)
language sql stable security definer set search_path = public
as $$
  select b.id, b.name, b.currency, m.role, b.created_at, b.updated_at,
    (select count(*)::int from public.book_members x where x.book_id = b.id),
    coalesce((select sum(amount) from public.transactions t where t.book_id = b.id and t.type = 'in'), 0),
    coalesce((select sum(amount) from public.transactions t where t.book_id = b.id and t.type = 'out'), 0),
    greatest(b.updated_at, (select max(t.updated_at) from public.transactions t where t.book_id = b.id))
  from public.books b
  join public.book_members m on m.book_id = b.id and m.user_id = auth.uid()
  order by 10 desc nulls last;
$$;

-- Add someone by email. Existing users join immediately; others get access when they sign up.
create or replace function public.invite_member(p_book uuid, p_email text, p_role public.book_role default 'editor')
returns text
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid;
  e citext := lower(trim(p_email));
begin
  if not public.is_book_owner(p_book) then raise exception 'Only the book owner can add members'; end if;
  if p_role = 'owner' then raise exception 'Use transfer ownership instead'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;

  select id into uid from public.profiles where email = e;
  if uid is not null then
    insert into public.book_members (book_id, user_id, role) values (p_book, uid, p_role)
    on conflict (book_id, user_id) do nothing;
    return 'added';
  end if;

  insert into public.book_invites (book_id, email, role, invited_by)
  values (p_book, e, p_role, auth.uid())
  on conflict (book_id, email) do update set role = excluded.role;
  return 'invited';
end;
$$;

create or replace function public.set_member_role(p_book uuid, p_user uuid, p_role public.book_role)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_book_owner(p_book) then raise exception 'Only the book owner can change roles'; end if;
  if p_user = auth.uid() and p_role <> 'owner'
     and (select count(*) from public.book_members where book_id = p_book and role = 'owner') < 2 then
    raise exception 'A book needs at least one owner';
  end if;
  update public.book_members set role = p_role where book_id = p_book and user_id = p_user;
end;
$$;

create or replace function public.remove_member(p_book uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_user <> auth.uid() and not public.is_book_owner(p_book) then
    raise exception 'Only the book owner can remove members';
  end if;
  if (select role from public.book_members where book_id = p_book and user_id = p_user) = 'owner'
     and (select count(*) from public.book_members where book_id = p_book and role = 'owner') < 2 then
    raise exception 'A book needs at least one owner. Make someone else owner first, or delete the book.';
  end if;
  delete from public.book_members where book_id = p_book and user_id = p_user;
end;
$$;

-- ───────────────────────────── RLS ─────────────────────────────
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.book_members enable row level security;
alter table public.book_invites enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_logs enable row level security;

-- profiles: yourself, and people you share a book with
create policy "profiles: read self and co-members" on public.profiles for select to authenticated
  using (
    id = auth.uid() or exists (
      select 1 from public.book_members a
      join public.book_members b on a.book_id = b.book_id
      where a.user_id = auth.uid() and b.user_id = profiles.id
    )
  );
create policy "profiles: update self" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- books (creation goes through create_book)
create policy "books: members read" on public.books for select to authenticated
  using (public.is_book_member(id));
create policy "books: owners update" on public.books for update to authenticated
  using (public.is_book_owner(id)) with check (public.is_book_owner(id));
create policy "books: owners delete" on public.books for delete to authenticated
  using (public.is_book_owner(id));

-- members (changes go through RPCs)
create policy "members: members read" on public.book_members for select to authenticated
  using (public.is_book_member(book_id));

create policy "invites: owners read" on public.book_invites for select to authenticated
  using (public.is_book_owner(book_id));
create policy "invites: owners delete" on public.book_invites for delete to authenticated
  using (public.is_book_owner(book_id));

-- transactions
create policy "txns: members read" on public.transactions for select to authenticated
  using (public.is_book_member(book_id));
create policy "txns: editors insert" on public.transactions for insert to authenticated
  with check (public.can_edit_book(book_id));
create policy "txns: editors update" on public.transactions for update to authenticated
  using (public.can_edit_book(book_id)) with check (public.can_edit_book(book_id));
create policy "txns: editors delete" on public.transactions for delete to authenticated
  using (public.can_edit_book(book_id));

-- logs: read-only, written by trigger
create policy "logs: members read" on public.transaction_logs for select to authenticated
  using (public.is_book_member(book_id));

-- ───────────────────────────── Realtime ─────────────────────────────
alter publication supabase_realtime add table public.transactions, public.transaction_logs, public.book_members, public.books;

-- ───────────────────────────── Storage (receipts) ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('receipts', 'receipts', false, 10485760)
on conflict (id) do nothing;

create policy "receipts: members read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_book_member_text((storage.foldername(name))[1]));
create policy "receipts: editors upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.can_edit_book_text((storage.foldername(name))[1]));
create policy "receipts: editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.can_edit_book_text((storage.foldername(name))[1]));

-- Lock down helper/RPC execution to signed-in users
revoke execute on all functions in schema public from anon, public;
grant execute on function
  public.create_book(text, text),
  public.list_my_books(),
  public.invite_member(uuid, text, public.book_role),
  public.set_member_role(uuid, uuid, public.book_role),
  public.remove_member(uuid, uuid),
  public.book_role_of(uuid),
  public.is_book_member(uuid),
  public.can_edit_book(uuid),
  public.is_book_owner(uuid),
  public.is_book_member_text(text),
  public.can_edit_book_text(text)
to authenticated;
