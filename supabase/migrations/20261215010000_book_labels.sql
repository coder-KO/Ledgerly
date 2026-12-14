-- Per-book lists of parties and categories, managed by members.
-- Transactions keep the name as text (so history stays readable); these tables are the book's list.

create table public.book_labels (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  kind text not null check (kind in ('party', 'category')),
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index book_labels_unique on public.book_labels (book_id, kind, lower(name));

alter table public.book_labels enable row level security;
create policy "labels: members read" on public.book_labels for select to authenticated
  using (public.is_book_member(book_id));
create policy "labels: editors insert" on public.book_labels for insert to authenticated
  with check (public.can_edit_book(book_id));
-- rename / delete go through RPCs so transactions stay in sync

create or replace function public.trim_label()
returns trigger language plpgsql as $$
begin
  new.name := trim(new.name);
  return new;
end;
$$;
create trigger book_labels_trim before insert on public.book_labels
  for each row execute function public.trim_label();

-- Any name used on a transaction is added to the book's list automatically.
create or replace function public.sync_labels_from_transaction()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.party is not null then
    insert into public.book_labels (book_id, kind, name, created_by)
    values (new.book_id, 'party', new.party, auth.uid()) on conflict do nothing;
  end if;
  if new.category is not null then
    insert into public.book_labels (book_id, kind, name, created_by)
    values (new.book_id, 'category', new.category, auth.uid()) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger transactions_sync_labels after insert or update of party, category on public.transactions
  for each row execute function public.sync_labels_from_transaction();

-- Rename a party/category everywhere in the book (each changed transaction is logged).
create or replace function public.rename_label(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  l public.book_labels;
  n text := trim(p_name);
begin
  select * into l from public.book_labels where id = p_id;
  if l is null or not public.can_edit_book(l.book_id) then raise exception 'Not allowed'; end if;
  if n = '' then raise exception 'Name cannot be empty'; end if;
  if exists (select 1 from public.book_labels where book_id = l.book_id and kind = l.kind and lower(name) = lower(n) and id <> l.id) then
    raise exception '"%" already exists', n;
  end if;
  update public.book_labels set name = n where id = l.id;
  if l.kind = 'party' then
    update public.transactions set party = n where book_id = l.book_id and lower(party) = lower(l.name);
  else
    update public.transactions set category = n where book_id = l.book_id and lower(category) = lower(l.name);
  end if;
end;
$$;

-- Delete a party/category and clear it from the book's transactions (each change is logged).
create or replace function public.delete_label(p_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  l public.book_labels;
  cnt int;
begin
  select * into l from public.book_labels where id = p_id;
  if l is null or not public.can_edit_book(l.book_id) then raise exception 'Not allowed'; end if;
  if l.kind = 'party' then
    update public.transactions set party = null where book_id = l.book_id and lower(party) = lower(l.name);
  else
    update public.transactions set category = null where book_id = l.book_id and lower(category) = lower(l.name);
  end if;
  get diagnostics cnt = row_count;
  delete from public.book_labels where id = l.id;
  return cnt;
end;
$$;

-- Backfill from existing transactions
insert into public.book_labels (book_id, kind, name, created_by)
select distinct on (book_id, lower(party)) book_id, 'party', party, created_by from public.transactions where party is not null
on conflict do nothing;
insert into public.book_labels (book_id, kind, name, created_by)
select distinct on (book_id, lower(category)) book_id, 'category', category, created_by from public.transactions where category is not null
on conflict do nothing;

alter publication supabase_realtime add table public.book_labels;

revoke execute on function public.trim_label(), public.sync_labels_from_transaction(), public.rename_label(uuid, text), public.delete_label(uuid) from anon, public;
grant execute on function public.rename_label(uuid, text), public.delete_label(uuid) to authenticated;
