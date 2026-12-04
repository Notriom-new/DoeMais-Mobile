-- =====================================================================
-- DoeMais Mobile — ONGs com CNPJ, convites de voluntários e fotos de itens
--
--  * Uma ONG se cadastra pelo app (CNPJ, razão social, contato, endereço).
--    Quem cadastra vira COORDINATOR dessa ONG.
--  * Voluntários entram numa ONG pelo código de convite (6 caracteres),
--    que a coordenação compartilha. A lista de ONGs deixa de ser pública.
--  * O CNPJ é validado (dígitos verificadores), aceitando o formato
--    alfanumérico da Receita (jul/2026). "verified" fica falso até um
--    administrador da plataforma conferir o cadastro.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------

create or replace function public.normalize_cnpj(p text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p, ''), '[^0-9A-Za-z]', '', 'g'));
$$;

-- Módulo 11 com (ASCII − 48) de cada caractere: vale para CNPJ numérico e alfanumérico.
create or replace function public.is_valid_cnpj(p text)
returns boolean
language plpgsql
immutable
as $$
declare
  c text := public.normalize_cnpj(p);
  w1 int[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  w2 int[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  s int := 0;
  r int;
  d1 int;
  d2 int;
begin
  if c !~ '^[0-9A-Z]{12}[0-9]{2}$' or c = repeat(substr(c, 1, 1), 14) then
    return false;
  end if;
  for i in 1..12 loop
    s := s + (ascii(substr(c, i, 1)) - 48) * w1[i];
  end loop;
  r := s % 11;
  d1 := case when r < 2 then 0 else 11 - r end;
  s := 0;
  for i in 1..13 loop
    s := s + (ascii(substr(substr(c, 1, 12) || d1::text, i, 1)) - 48) * w2[i];
  end loop;
  r := s % 11;
  d2 := case when r < 2 then 0 else 11 - r end;
  return right(c, 2) = d1::text || d2::text;
end;
$$;

-- Sem 0/O e 1/I/L, que se confundem quando ditados ou escritos à mão.
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.organizations where invite_code = code);
  end loop;
  return code;
end;
$$;

-- ---------------------------------------------------------------------
-- Organizações: dados cadastrais
-- ---------------------------------------------------------------------

-- Duas ONGs podem ter o mesmo nome fantasia; o que identifica é o CNPJ.
alter table public.organizations drop constraint if exists organizations_name_key;

alter table public.organizations
  add column if not exists cnpj text,
  add column if not exists legal_name text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists cep text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists address text,
  add column if not exists invite_code text,
  add column if not exists verified boolean not null default false,
  add column if not exists created_by uuid references auth.users (id) on delete set null;

update public.organizations set invite_code = public.generate_invite_code() where invite_code is null;

alter table public.organizations
  alter column invite_code set not null,
  alter column invite_code set default public.generate_invite_code();

do $$
begin
  alter table public.organizations add constraint organizations_cnpj_key unique (cnpj);
exception when duplicate_object or duplicate_table then null;
end $$;
do $$
begin
  alter table public.organizations add constraint organizations_invite_code_key unique (invite_code);
exception when duplicate_object or duplicate_table then null;
end $$;
do $$
begin
  alter table public.organizations add constraint organizations_cnpj_valid
    check (cnpj is null or public.is_valid_cnpj(cnpj));
exception when duplicate_object then null;
end $$;

-- ONG nova se apresenta só aos próprios membros (nada de lista pública).
drop policy if exists "organizations readable" on public.organizations;
drop policy if exists "organizations own" on public.organizations;
create policy "organizations own" on public.organizations
  for select to authenticated using (id = public.current_org_id());
revoke select on public.organizations from anon;

-- ---------------------------------------------------------------------
-- Cadastro: cria a ONG (coordenação) ou entra por convite (voluntário)
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  o jsonb := meta -> 'organization';
  v_org uuid;
  v_role text := 'VOLUNTEER';
  v_cnpj text;
begin
  if o is not null and jsonb_typeof(o) = 'object' then
    v_cnpj := public.normalize_cnpj(o ->> 'cnpj');
    if not public.is_valid_cnpj(v_cnpj) then
      raise exception 'CNPJ inválido.' using errcode = '22023';
    end if;
    if exists (select 1 from public.organizations where cnpj = v_cnpj) then
      raise exception 'Já existe uma ONG cadastrada com este CNPJ.' using errcode = '23505';
    end if;
    if length(trim(coalesce(o ->> 'name', ''))) < 3
       or length(trim(coalesce(o ->> 'legal_name', ''))) < 3
       or length(regexp_replace(coalesce(o ->> 'phone', ''), '\D', '', 'g')) < 10
       or length(trim(coalesce(o ->> 'city', ''))) < 2
       or upper(coalesce(o ->> 'state', '')) not in (
         'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
         'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') then
      raise exception 'Dados da ONG incompletos.' using errcode = '22023';
    end if;

    insert into public.organizations (name, cnpj, legal_name, phone, email, cep, city, state,
                                      address, created_by)
    values (
      trim(o ->> 'name'),
      v_cnpj,
      trim(o ->> 'legal_name'),
      regexp_replace(o ->> 'phone', '\D', '', 'g'),
      nullif(lower(trim(o ->> 'email')), ''),
      nullif(regexp_replace(coalesce(o ->> 'cep', ''), '\D', '', 'g'), ''),
      trim(o ->> 'city'),
      upper(o ->> 'state'),
      nullif(trim(o ->> 'address'), ''),
      new.id
    )
    returning id into v_org;
    v_role := 'COORDINATOR';
  else
    select id into v_org
      from public.organizations
     where invite_code = upper(regexp_replace(coalesce(meta ->> 'invite_code', ''), '[^0-9A-Za-z]', '', 'g'));
    if v_org is null then
      raise exception 'Código de convite inválido.' using errcode = '22023';
    end if;
  end if;

  insert into public.profiles (id, name, email, role, org_id)
  values (
    new.id,
    coalesce(nullif(trim(meta ->> 'name'), ''), split_part(new.email, '@', 1)),
    new.email,
    v_role,
    v_org
  );
  return new;
end;
$$;

-- Consultas permitidas antes do login (o trigger acima não consegue devolver
-- mensagens legíveis ao app, então o app confere antes de cadastrar).
create or replace function public.find_org_by_invite(p_code text)
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object('id', id, 'name', name, 'city', city, 'state', state)
    from public.organizations
   where invite_code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
$$;

create or replace function public.cnpj_available(p_cnpj text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (select 1 from public.organizations where cnpj = public.normalize_cnpj(p_cnpj));
$$;

create or replace function public.regenerate_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_org uuid;
  v_code text;
begin
  select role, org_id into v_role, v_org from public.profiles where id = auth.uid();
  if v_role is null or v_role not in ('COORDINATOR', 'ADMIN') then
    raise exception 'Só a coordenação pode gerar um novo código.' using errcode = '42501';
  end if;
  v_code := public.generate_invite_code();
  update public.organizations set invite_code = v_code where id = v_org;
  return v_code;
end;
$$;

revoke all on function public.find_org_by_invite(text) from public;
revoke all on function public.cnpj_available(text) from public;
revoke all on function public.regenerate_invite_code() from public, anon;
grant execute on function public.find_org_by_invite(text) to anon, authenticated;
grant execute on function public.cnpj_available(text) to anon, authenticated;
grant execute on function public.regenerate_invite_code() to authenticated;

-- ---------------------------------------------------------------------
-- Fotos dos itens (JPEG pequeno em base64, gerado pelo app; ~20 KB)
-- ---------------------------------------------------------------------

alter table public.items add column if not exists image text;
do $$
begin
  alter table public.items add constraint items_image_size check (image is null or length(image) <= 300000);
exception when duplicate_object then null;
end $$;

drop function if exists public.register_entry(text, text, integer, text, date, boolean, text, text);

create or replace function public.register_entry(
  p_name text,
  p_category text,
  p_quantity integer,
  p_unit text,
  p_expiration_date date default null,
  p_is_non_perishable boolean default false,
  p_location text default null,
  p_source text default null,
  p_image text default null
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
       set quantity = quantity + p_quantity,
           image = coalesce(image, nullif(p_image, '')),
           updated_at = now()
     where id = v_item.id
     returning * into v_item;
  else
    insert into public.items (org_id, name, category, quantity, unit, expiration_date,
                              is_non_perishable, location, source, image)
    values (v_org, trim(p_name), p_category, p_quantity, p_unit, v_exp,
            coalesce(p_is_non_perishable, false), nullif(trim(p_location), ''),
            nullif(trim(p_source), ''), nullif(p_image, ''))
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

create or replace function public.set_item_image(p_item_id uuid, p_image text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.items;
begin
  update public.items
     set image = nullif(p_image, ''), updated_at = now()
   where id = p_item_id and org_id = public.current_org_id()
   returning * into v_item;
  if not found then
    raise exception 'Item não encontrado no estoque.' using errcode = 'P0002';
  end if;
  return row_to_json(v_item);
end;
$$;

revoke all on function public.register_entry(text, text, integer, text, date, boolean, text, text, text) from public, anon;
revoke all on function public.set_item_image(uuid, text) from public, anon;
grant execute on function public.register_entry(text, text, integer, text, date, boolean, text, text, text) to authenticated;
grant execute on function public.set_item_image(uuid, text) to authenticated;
