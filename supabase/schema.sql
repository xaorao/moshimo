create table if not exists public.worlds (
  id text primary key,
  title text not null,
  prompt text not null default '',
  mode text not null default 'understand',
  program text not null,
  state jsonb not null default '{}'::jsonb,
  parent_id text references public.worlds(id) on delete set null,
  published boolean not null default false,
  owner_id text,
  edit_key_hash text not null,
  views integer not null default 0,
  remixes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists worlds_published_idx on public.worlds (published, views desc, created_at desc);

alter table public.worlds enable row level security;

create or replace function public.bump_world(world_id text, field text)
returns void language plpgsql security definer as $$
begin
  if field = 'views' then
    update public.worlds set views = views + 1 where id = world_id;
  elsif field = 'remixes' then
    update public.worlds set remixes = remixes + 1 where id = world_id;
  end if;
end;
$$;

create table if not exists public.world_versions (
  id bigserial primary key,
  world_id text not null references public.worlds(id) on delete cascade,
  title text not null,
  program text not null,
  state jsonb not null default '{}'::jsonb,
  at timestamptz not null
);

create index if not exists world_versions_world_idx on public.world_versions (world_id, at desc);

alter table public.world_versions enable row level security;

create table if not exists public.docs (
  kind text not null,
  id text not null,
  data jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);

alter table public.docs add column if not exists version integer not null default 0;

create or replace function public.docs_bump_version() returns trigger language plpgsql as $$
begin
  if new.version is not distinct from old.version then
    new.version := old.version + 1;
  end if;
  return new;
end
$$;

drop trigger if exists docs_bump_version on public.docs;
create trigger docs_bump_version before update on public.docs for each row execute function public.docs_bump_version();

create index if not exists docs_kind_updated_idx on public.docs (kind, updated_at desc);

alter table public.docs enable row level security;

create table if not exists public.spend (
  id uuid primary key default gen_random_uuid(),
  ledger text not null,
  at timestamptz not null default now(),
  usd numeric not null,
  held boolean not null default true,
  detail jsonb not null default '{}'::jsonb
);

create index if not exists spend_ledger_idx on public.spend (ledger);

alter table public.spend enable row level security;

create or replace function public.spend_hold(p_ledger text, p_amount numeric, p_cap numeric, p_detail jsonb) returns uuid language plpgsql as $$
declare
  total numeric;
  rid uuid;
begin
  perform pg_advisory_xact_lock(hashtext('spend:' || p_ledger));
  select coalesce(sum(usd), 0) into total from public.spend where ledger = p_ledger;
  if p_cap is not null and total + p_amount > p_cap then
    return null;
  end if;
  insert into public.spend (ledger, usd, detail) values (p_ledger, p_amount, coalesce(p_detail, '{}'::jsonb)) returning id into rid;
  return rid;
end
$$;

create or replace function public.spend_settle(p_id uuid, p_usd numeric, p_detail jsonb) returns void language sql as $$
  update public.spend set usd = p_usd, held = false, detail = detail || coalesce(p_detail, '{}'::jsonb), at = now() where id = p_id and held;
$$;

create or replace function public.spend_total(p_ledger text) returns numeric language sql stable as $$
  select coalesce(sum(usd), 0) from public.spend where ledger = p_ledger and not held;
$$;
