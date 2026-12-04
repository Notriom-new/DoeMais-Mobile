-- =====================================================================
-- DoeMais Mobile — schema inicial do Supabase
--
-- Princípios:
--  * Cada usuário pertence a uma ONG (organization). Tudo é isolado por ONG via RLS.
--  * O app NUNCA altera saldo direto nas tabelas: só pelas funções register_entry,
--    register_exit e undo_movement, que travam a linha do item (FOR UPDATE) e
--    registram a movimentação na mesma transação. Assim dois celulares dando baixa
--    ao mesmo tempo não deixam o saldo negativo.
--  * O papel (role) nunca vem do cliente: todo cadastro novo é VOLUNTEER.
--    Promova coordenadores pelo painel do Supabase (tabela profiles).
-- =====================================================================

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  role text not null default 'VOLUNTEER' check (role in ('VOLUNTEER', 'COORDINATOR', 'ADMIN')),
  org_id uuid not null references public.organizations (id),
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  category text not null check (category in ('Alimentos', 'Higiene', 'Vestuário', 'Medicamentos')),
  quantity integer not null default 0 check (quantity >= 0),
  unit text not null check (unit in ('Unidades', 'Kg', 'Litros', 'Fardos')),
  expiration_date date,
  is_non_perishable boolean not null default false,
  location text,
  source text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists items_org_idx on public.items (org_id);

create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  item_id uuid references public.items (id) on delete set null,
  item_name text not null,
  type text not null check (type in ('ENTRY', 'EXIT')),
  quantity integer not null check (quantity > 0),
  unit text,
  reason text check (reason in ('direta', 'cesta', 'repasse', 'descarte', 'doacao_recebida', 'estorno')),
  beneficiary text,
  volunteer_id uuid references auth.users (id) on delete set null,
  volunteer_name text,
  created_item boolean not null default false,
  reverts_movement_id uuid references public.movements (id),
  reverted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists movements_org_created_idx on public.movements (org_id, created_at desc);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select org_id from public.profiles where id = auth.uid();
$$;

create or replace function public.normalize_name(p text)
returns text
language sql
stable
as $$
  select lower(extensions.unaccent(trim(coalesce(p, ''))));
$$;

-- Cria o perfil automaticamente quando alguém se cadastra pelo app.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  select id into v_org
    from public.organizations
   where id = nullif(new.raw_user_meta_data ->> 'org_id', '')::uuid;

  if v_org is null then
    select id into v_org from public.organizations order by created_at limit 1;
  end if;

  insert into public.profiles (id, name, email, role, org_id)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    new.email,
    'VOLUNTEER',
    v_org
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.movements enable row level security;

-- Lista de ONGs é pública (tela de cadastro, antes do login).
drop policy if exists "organizations readable" on public.organizations;
create policy "organizations readable" on public.organizations
  for select to anon, authenticated using (true);

drop policy if exists "profiles same org" on public.profiles;
create policy "profiles same org" on public.profiles
  for select to authenticated using (org_id = public.current_org_id());

drop policy if exists "items same org" on public.items;
create policy "items same org" on public.items
  for select to authenticated using (org_id = public.current_org_id());

drop policy if exists "movements same org" on public.movements;
create policy "movements same org" on public.movements
  for select to authenticated using (org_id = public.current_org_id());

-- Sem políticas de insert/update/delete: escrita só pelas funções abaixo.

-- ---------------------------------------------------------------------
-- Operações de estoque (atômicas)
-- ---------------------------------------------------------------------

create or replace function public.register_entry(
  p_name text,
  p_category text,
  p_quantity integer,
  p_unit text,
  p_expiration_date date default null,
  p_is_non_perishable boolean default false,
  p_location text default null,
  p_source text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_user_name text;
  v_item public.items;
  v_mov public.movements;
  v_created boolean := false;
  v_exp date := case when p_is_non_perishable then null else p_expiration_date end;
begin
  if v_org is null then
    raise exception 'Usuário sem ONG vinculada.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Informe o nome do item doado.' using errcode = '22023';
  end if;

  select name into v_user_name from public.profiles where id = auth.uid();

  -- Mesmo lote = mesmo nome (sem acento/caixa), categoria, unidade e validade.
  select * into v_item
    from public.items
   where org_id = v_org
     and public.normalize_name(name) = public.normalize_name(p_name)
     and category = p_category
     and unit = p_unit
     and expiration_date is not distinct from v_exp
   order by created_at
   limit 1
   for update;

  if found then
    update public.items
       set quantity = quantity + p_quantity, updated_at = now()
     where id = v_item.id
     returning * into v_item;
  else
    insert into public.items (org_id, name, category, quantity, unit, expiration_date,
                              is_non_perishable, location, source)
    values (v_org, trim(p_name), p_category, p_quantity, p_unit, v_exp,
            coalesce(p_is_non_perishable, false), nullif(trim(p_location), ''),
            nullif(trim(p_source), ''))
    returning * into v_item;
    v_created := true;
  end if;

  insert into public.movements (org_id, item_id, item_name, type, quantity, unit, reason,
                                beneficiary, volunteer_id, volunteer_name, created_item)
  values (v_org, v_item.id, v_item.name, 'ENTRY', p_quantity, v_item.unit, 'doacao_recebida',
          nullif(trim(p_source), ''), auth.uid(), v_user_name, v_created)
  returning * into v_mov;

  return json_build_object('item', row_to_json(v_item), 'movement', row_to_json(v_mov));
end;
$$;

create or replace function public.register_exit(
  p_item_id uuid,
  p_quantity integer,
  p_reason text,
  p_beneficiary text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_user_name text;
  v_item public.items;
  v_mov public.movements;
begin
  if v_org is null then
    raise exception 'Usuário sem ONG vinculada.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('direta', 'cesta', 'repasse', 'descarte') then
    raise exception 'Motivo de saída inválido.' using errcode = '22023';
  end if;
  if p_reason <> 'descarte' and length(trim(coalesce(p_beneficiary, ''))) = 0 then
    raise exception 'Informe quem recebeu a doação.' using errcode = '22023';
  end if;

  select * into v_item from public.items
   where id = p_item_id and org_id = v_org
   for update;

  if not found then
    raise exception 'Item não encontrado no estoque.' using errcode = 'P0002';
  end if;
  if p_quantity > v_item.quantity then
    raise exception 'Saldo insuficiente em estoque para realizar esta saída.' using errcode = '22023';
  end if;

  select name into v_user_name from public.profiles where id = auth.uid();

  update public.items
     set quantity = quantity - p_quantity, updated_at = now()
   where id = v_item.id
   returning * into v_item;

  insert into public.movements (org_id, item_id, item_name, type, quantity, unit, reason,
                                beneficiary, volunteer_id, volunteer_name)
  values (v_org, v_item.id, v_item.name, 'EXIT', p_quantity, v_item.unit, p_reason,
          nullif(trim(p_beneficiary), ''), auth.uid(), v_user_name)
  returning * into v_mov;

  return json_build_object('item', row_to_json(v_item), 'movement', row_to_json(v_mov));
end;
$$;

-- Desfaz (estorna) uma movimentação: aplica a operação inversa e registra um
-- movimento de estorno. O original é marcado, nada é apagado do histórico.
-- Só quem registrou pode desfazer, e apenas nos primeiros 15 minutos.
create or replace function public.undo_movement(p_movement_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid := public.current_org_id();
  v_user_name text;
  v_orig public.movements;
  v_item public.items;
  v_rev public.movements;
  v_item_deleted boolean := false;
begin
  select * into v_orig from public.movements
   where id = p_movement_id and org_id = v_org
   for update;

  if not found then
    raise exception 'Movimentação não encontrada.' using errcode = 'P0002';
  end if;
  if v_orig.volunteer_id is distinct from auth.uid() then
    raise exception 'Só quem registrou a movimentação pode desfazê-la.' using errcode = '42501';
  end if;
  if v_orig.reverted_at is not null or v_orig.reverts_movement_id is not null then
    raise exception 'Esta movimentação já foi desfeita.' using errcode = '22023';
  end if;
  if v_orig.created_at < now() - interval '15 minutes' then
    raise exception 'O prazo para desfazer (15 minutos) expirou.' using errcode = '22023';
  end if;

  select * into v_item from public.items where id = v_orig.item_id for update;
  if not found then
    raise exception 'Item não encontrado no estoque.' using errcode = 'P0002';
  end if;

  if v_orig.type = 'ENTRY' then
    if v_item.quantity < v_orig.quantity then
      raise exception 'Não é possível desfazer: parte desta entrada já foi distribuída.' using errcode = '22023';
    end if;
    update public.items set quantity = quantity - v_orig.quantity, updated_at = now()
     where id = v_item.id returning * into v_item;
  else
    update public.items set quantity = quantity + v_orig.quantity, updated_at = now()
     where id = v_item.id returning * into v_item;
  end if;

  select name into v_user_name from public.profiles where id = auth.uid();

  insert into public.movements (org_id, item_id, item_name, type, quantity, unit, reason,
                                volunteer_id, volunteer_name, reverts_movement_id)
  values (v_org, v_item.id, v_item.name,
          case when v_orig.type = 'ENTRY' then 'EXIT' else 'ENTRY' end,
          v_orig.quantity, v_item.unit, 'estorno', auth.uid(), v_user_name, v_orig.id)
  returning * into v_rev;

  update public.movements set reverted_at = now() where id = v_orig.id;

  -- Entrada que criou o item e foi desfeita: remove o item que ficou vazio
  -- (ex.: nome digitado errado), mantendo o histórico.
  if v_orig.type = 'ENTRY' and v_orig.created_item and v_item.quantity = 0 then
    delete from public.items where id = v_item.id;
    v_item_deleted := true;
  end if;

  return json_build_object(
    'item', case when v_item_deleted then null else row_to_json(v_item) end,
    'item_id', v_item.id,
    'item_deleted', v_item_deleted,
    'movement', row_to_json(v_rev)
  );
end;
$$;

revoke all on function public.register_entry(text, text, integer, text, date, boolean, text, text) from public, anon;
revoke all on function public.register_exit(uuid, integer, text, text) from public, anon;
revoke all on function public.undo_movement(uuid) from public, anon;
grant execute on function public.register_entry(text, text, integer, text, date, boolean, text, text) to authenticated;
grant execute on function public.register_exit(uuid, integer, text, text) to authenticated;
grant execute on function public.undo_movement(uuid) to authenticated;

grant select on public.organizations to anon, authenticated;
grant select on public.profiles, public.items, public.movements to authenticated;

-- ---------------------------------------------------------------------
-- Realtime: outros celulares da mesma ONG recebem as alterações na hora.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.items, public.movements;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Dados iniciais
-- ---------------------------------------------------------------------
insert into public.organizations (name)
values ('ONG Esperança Viva — Unidade Central')
on conflict (name) do nothing;
