-- Testes das regras de estoque no banco. Qualquer falha aborta com erro (ON_ERROR_STOP).
\set ON_ERROR_STOP on
\set QUIET on

create or replace function pg_temp.assert(cond boolean, msg text) returns void
language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

create or replace function pg_temp.expect_error(stmt text, expected text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FALHOU: esperava erro "%" em: %', expected, stmt;
exception when others then
  if position(expected in sqlerrm) = 0 then
    raise exception 'FALHOU: erro diferente. Esperado "%", veio "%"', expected, sqlerrm;
  end if;
  raise notice 'ok - erro esperado: %', expected;
end $$;

-- ===== Cadastro: voluntários por convite, ONG nova com CNPJ =====
select pg_temp.assert(public.is_valid_cnpj('11.222.333/0001-81'), 'CNPJ numérico válido');
select pg_temp.assert(public.is_valid_cnpj('12.ABC.345/01DE-35'), 'CNPJ alfanumérico (2026) válido');
select pg_temp.assert(not public.is_valid_cnpj('12.ABC.345/01DE-36'), 'CNPJ com DV errado é recusado');
select pg_temp.assert(not public.is_valid_cnpj('00.000.000/0000-00'), 'CNPJ repetido é recusado');
select pg_temp.assert(
  (select invite_code ~ '^[A-HJKMNP-Z2-9]{6}$' from public.organizations limit 1),
  'ONG existente ganhou código de convite');

create temp table seed as select id, invite_code from public.organizations limit 1;
grant select on seed to anon, authenticated;

-- O papel enviado pelo cliente é ignorado: entra como VOLUNTEER na ONG do convite
insert into auth.users (id, email, raw_user_meta_data)
select '00000000-0000-0000-0000-00000000000a', 'ana@ong.org',
       jsonb_build_object('name', 'Ana', 'role', 'ADMIN', 'invite_code', lower(invite_code))
  from seed;
insert into auth.users (id, email, raw_user_meta_data)
select '00000000-0000-0000-0000-00000000000b', 'beto@ong.org',
       jsonb_build_object('name', 'Beto', 'invite_code', invite_code)
  from seed;

select pg_temp.assert(
  (select role from public.profiles where email = 'ana@ong.org') = 'VOLUNTEER',
  'cadastro por convite cria VOLUNTEER (role do cliente é ignorado)');
select pg_temp.assert(
  (select org_id from public.profiles where email = 'ana@ong.org') = (select id from seed),
  'convite (sem diferenciar maiúsculas) leva à ONG certa');

select pg_temp.expect_error($$ insert into auth.users (email, raw_user_meta_data)
  values ('x@x.org', '{"name":"X","invite_code":"ZZZZZZ"}') $$, 'Código de convite inválido');
select pg_temp.expect_error($$ insert into auth.users (email, raw_user_meta_data)
  values ('x@x.org', '{"name":"X"}') $$, 'Código de convite inválido');

-- Caio cadastra uma ONG nova e vira coordenador
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000c', 'caio@outra.org',
   '{"name":"Caio","organization":{"cnpj":"12.ABC.345/01DE-35","name":"ONG Outra",
     "legal_name":"Associação Outra","phone":"(47) 99999-8888","city":"Itajaí","state":"sc",
     "cep":"88301-000","email":" Contato@Outra.org "}}');

select pg_temp.assert(
  (select role from public.profiles where email = 'caio@outra.org') = 'COORDINATOR',
  'quem cadastra a ONG vira COORDINATOR');
select pg_temp.assert(
  (select cnpj = '12ABC34501DE35' and state = 'SC' and phone = '47999998888' and cep = '88301000'
          and email = 'contato@outra.org' and not verified and created_by is not null
     from public.organizations where name = 'ONG Outra'),
  'dados da ONG gravados normalizados e pendentes de verificação');

select pg_temp.expect_error($$ insert into auth.users (email, raw_user_meta_data)
  values ('d@d.org', '{"name":"D","organization":{"cnpj":"12ABC34501DE35","name":"Dup",
     "legal_name":"Dup","phone":"4799999888","city":"X","state":"SC"}}') $$, 'Já existe uma ONG');
select pg_temp.expect_error($$ insert into auth.users (email, raw_user_meta_data)
  values ('d@d.org', '{"name":"D","organization":{"cnpj":"11222333000100","name":"Inv",
     "legal_name":"Inv","phone":"4799999888","city":"X","state":"SC"}}') $$, 'CNPJ inválido');
select pg_temp.expect_error($$ insert into auth.users (email, raw_user_meta_data)
  values ('d@d.org', '{"name":"D","organization":{"cnpj":"11222333000181","name":"Inc",
     "legal_name":"","phone":"1","city":"X","state":"ZZ"}}') $$, 'Dados da ONG incompletos');
select pg_temp.assert((select count(*) from public.organizations) = 2, 'cadastros recusados não criam ONG');

-- ===== Como Ana (authenticated) =====
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

select pg_temp.expect_error($$ insert into public.items (org_id, name, category, unit)
  values (public.current_org_id(), 'X', 'Higiene', 'Kg') $$, 'row-level security');

create temp table r as
  select public.register_entry('Feijão Preto 1kg', 'Alimentos', 10, 'Unidades', '2099-12-31') as j;
select pg_temp.assert((select (j->'item'->>'quantity')::int from r) = 10, 'entrada cria item com saldo 10');
select pg_temp.assert((select (j->'movement'->>'created_item')::boolean from r), 'movimento marca created_item');

select public.register_entry('  FEIJAO preto 1KG ', 'Alimentos', 5, 'Unidades', '2099-12-31');
select pg_temp.assert(
  (select quantity from public.items where name = 'Feijão Preto 1kg') = 15,
  'mesmo lote (sem acento/caixa) soma ao saldo');

select public.register_entry('Feijão Preto 1kg', 'Alimentos', 3, 'Unidades', '2099-06-30');
select pg_temp.assert((select count(*) from public.items) = 2, 'validade diferente cria lote separado');

select pg_temp.expect_error($$ select public.register_entry('Arroz', 'Alimentos', 0, 'Kg') $$,
  'A quantidade deve ser maior que zero.');

create temp table ex as
  select public.register_exit(
    (select id from public.items where expiration_date = '2099-12-31'), 4, 'direta', 'Família Lima') as j;
select pg_temp.assert((select (j->'item'->>'quantity')::int from ex) = 11, 'saída baixa o saldo (15 - 4 = 11)');

select pg_temp.expect_error(format($$ select public.register_exit(%L, 999, 'direta', 'X') $$,
  (select id from public.items where expiration_date = '2099-12-31')), 'Saldo insuficiente');
select pg_temp.expect_error(format($$ select public.register_exit(%L, 1, 'direta', '  ') $$,
  (select id from public.items where expiration_date = '2099-12-31')), 'Informe quem recebeu');
select pg_temp.expect_error(format($$ select public.register_exit(%L, 1, null, 'X') $$,
  (select id from public.items where expiration_date = '2099-12-31')), 'Motivo de saída inválido');

-- Desfazer saída devolve o saldo e marca o original
select public.undo_movement((select (j->'movement'->>'id')::uuid from ex));
select pg_temp.assert(
  (select quantity from public.items where expiration_date = '2099-12-31') = 15,
  'desfazer saída devolve o saldo');
select pg_temp.assert(
  (select reverted_at is not null from public.movements where id = (select (j->'movement'->>'id')::uuid from ex)),
  'movimento original marcado como desfeito');
select pg_temp.expect_error(format($$ select public.undo_movement(%L) $$,
  (select (j->'movement'->>'id')::uuid from ex)), 'já foi desfeita');

-- Desfazer a entrada que criou um item novo e ficou zerado remove o item
create temp table e2 as select public.register_entry('Fralda G (digitado errado)', 'Higiene', 7, 'Fardos', null, true) as j;
create temp table u2 as select public.undo_movement((select (j->'movement'->>'id')::uuid from e2)) as j;
select pg_temp.assert((select (j->>'item_deleted')::boolean from u2), 'entrada desfeita remove item criado por engano');
select pg_temp.assert(
  (select count(*) from public.movements where item_name = 'Fralda G (digitado errado)') = 2,
  'histórico mantém entrada e estorno');

-- Não dá para desfazer entrada já distribuída
create temp table e3 as select public.register_entry('Sabonete', 'Higiene', 5, 'Unidades', null, true) as j;
select public.register_exit((select (j->'item'->>'id')::uuid from e3), 5, 'descarte');
select pg_temp.expect_error(format($$ select public.undo_movement(%L) $$,
  (select (j->'movement'->>'id')::uuid from e3)), 'já foi distribuída');

-- ===== Como Beto (mesma ONG): vê os itens, mas não desfaz o que Ana fez =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.assert((select count(*) from public.items) = 3, 'colega da mesma ONG vê o estoque');
select pg_temp.expect_error(format($$ select public.undo_movement(%L) $$,
  (select (j->'movement'->>'id')::uuid from e3)), 'Só quem registrou');

-- ===== Como Caio (outra ONG): isolamento =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.assert((select count(*) from public.items) = 0, 'outra ONG não vê itens');
select pg_temp.assert((select count(*) from public.movements) = 0, 'outra ONG não vê movimentações');
select pg_temp.expect_error(format($$ select public.register_exit(%L, 1, 'descarte') $$,
  (select (j->'item'->>'id')::uuid from r)), 'Item não encontrado');

-- Caio só enxerga a própria ONG e, como coordenador, pode trocar o convite
select pg_temp.assert(
  (select count(*) = 1 and min(name) = 'ONG Outra' from public.organizations),
  'membro vê só a própria ONG');
create temp table codes as select invite_code as old from public.organizations;
select pg_temp.assert(
  (select public.regenerate_invite_code() <> old from codes), 'coordenação gera novo convite');
select pg_temp.assert(
  (select public.find_org_by_invite(old) is null from codes), 'convite antigo deixa de valer');

-- Foto: entra com o item e não vaza para outra ONG
create temp table img as
  select public.register_entry('Cesta', 'Alimentos', 2, 'Unidades', null, true, null, null,
                               'data:image/jpeg;base64,AAAA') as j;
select pg_temp.assert((select j->'item'->>'image' from img) = 'data:image/jpeg;base64,AAAA',
  'entrada grava a foto do item');
select pg_temp.assert(
  (select (public.set_item_image((select (j->'item'->>'id')::uuid from img), null))->>'image' is null),
  'foto pode ser removida');

-- ===== Como Beto (voluntário): não troca convite nem foto de outra ONG =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select pg_temp.expect_error($$ select public.regenerate_invite_code() $$, 'Só a coordenação');
select pg_temp.expect_error(format($$ select public.set_item_image(%L, 'x') $$,
  (select (j->'item'->>'id')::uuid from img)), 'Item não encontrado');

-- ===== Anônimo: só consulta convite e disponibilidade de CNPJ =====
reset role;
set role anon;
select pg_temp.assert(
  (select public.find_org_by_invite(lower(invite_code))->>'name' from seed)
    = 'ONG Esperança Viva — Unidade Central',
  'anônimo confere o nome da ONG pelo convite');
select pg_temp.assert(not public.cnpj_available('12.ABC.345/01DE-35'), 'CNPJ já usado aparece indisponível');
select pg_temp.assert(public.cnpj_available('11.222.333/0001-81'), 'CNPJ livre aparece disponível');
select pg_temp.expect_error($$ select count(*) from public.organizations $$, 'permission denied');
select pg_temp.assert((select count(*) from public.items) = 0, 'anônimo não vê itens (RLS)');
select pg_temp.expect_error($$ select public.register_entry('X', 'Higiene', 1, 'Kg') $$, 'permission denied');
select pg_temp.expect_error($$ select public.regenerate_invite_code() $$, 'permission denied');

reset role;

-- ===== Exclusão de conta =====
-- Edu entra na ONG do Caio (Caio é a única pessoa da coordenação)
insert into auth.users (id, email, raw_user_meta_data)
select '00000000-0000-0000-0000-00000000000e', 'edu@outra.org',
       jsonb_build_object('name', 'Edu', 'invite_code', invite_code)
  from public.organizations where name = 'ONG Outra';

set role anon;
select pg_temp.expect_error($$ select public.delete_my_account() $$, 'permission denied');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.expect_error($$ select public.delete_my_account() $$, 'única pessoa na coordenação');

-- Ana (voluntária da ONG demo) sai: a ONG continua, o histórico fica sem o nome dela
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select pg_temp.assert(
  (select (public.delete_my_account()->>'org_deleted')::boolean = false),
  'voluntária exclui a conta e a ONG continua');
reset role;
select pg_temp.assert(not exists (select 1 from auth.users where email = 'ana@ong.org'), 'login apagado');
select pg_temp.assert(not exists (select 1 from public.profiles where email = 'ana@ong.org'), 'perfil apagado');
select pg_temp.assert(
  (select count(*) > 0 and bool_and(volunteer_id is null and volunteer_name = 'Conta excluída')
     from public.movements where org_id = (select id from seed) and volunteer_name <> 'Beto'),
  'histórico mantido e anonimizado');
select pg_temp.assert(exists (select 1 from public.organizations where id = (select id from seed)),
  'ONG com outros membros não é apagada');

-- Edu sai; agora Caio é a única pessoa da ONG: a ONG e o estoque vão junto
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false);
select public.delete_my_account();
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select pg_temp.assert((select (public.delete_my_account()->>'org_deleted')::boolean),
  'último membro exclui a conta e a ONG');
reset role;
select pg_temp.assert(not exists (select 1 from public.organizations where name = 'ONG Outra'),
  'ONG apagada');
select pg_temp.assert(not exists (select 1 from public.items where name = 'Cesta'),
  'estoque da ONG apagado');

\echo 'TODOS OS TESTES DO BANCO PASSARAM'
