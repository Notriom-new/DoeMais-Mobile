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

-- Segunda ONG para testar isolamento
insert into public.organizations (id, name) values
  ('00000000-0000-0000-0000-0000000000b2', 'ONG Outra');

-- Cadastros: o trigger cria o perfil; papel enviado pelo cliente é ignorado
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@ong.org', '{"name":"Ana","role":"ADMIN"}'),
  ('00000000-0000-0000-0000-00000000000b', 'beto@ong.org', '{"name":"Beto"}'),
  ('00000000-0000-0000-0000-00000000000c', 'caio@outra.org',
   '{"name":"Caio","org_id":"00000000-0000-0000-0000-0000000000b2"}');

select pg_temp.assert(
  (select role from public.profiles where email = 'ana@ong.org') = 'VOLUNTEER',
  'cadastro sempre cria VOLUNTEER (role do cliente é ignorado)');
select pg_temp.assert(
  (select o.name from public.profiles p join public.organizations o on o.id = p.org_id
    where p.email = 'ana@ong.org') = 'ONG Esperança Viva — Unidade Central',
  'sem org_id, usuário vai para a ONG padrão');
select pg_temp.assert(
  (select org_id from public.profiles where email = 'caio@outra.org')
    = '00000000-0000-0000-0000-0000000000b2',
  'org_id do cadastro é respeitado');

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

-- ===== Anônimo: só lista ONGs =====
reset role;
set role anon;
select pg_temp.assert((select count(*) from public.organizations) = 2, 'anônimo lista ONGs (tela de cadastro)');
select pg_temp.assert((select count(*) from public.items) = 0, 'anônimo não vê itens (RLS)');
select pg_temp.expect_error($$ select public.register_entry('X', 'Higiene', 1, 'Kg') $$, 'permission denied');

reset role;
\echo 'TODOS OS TESTES DO BANCO PASSARAM'
