-- =====================================================================
-- DoeMais Mobile — exclusão de conta pelo próprio usuário
-- (exigência da Google Play para apps com cadastro; direito do titular na LGPD)
--
--  * Apaga o login (auth.users) e o perfil.
--  * O histórico do estoque da ONG é mantido para auditoria, mas sem o nome
--    de quem saiu ("Conta excluída").
--  * Se a pessoa era a única da ONG, a ONG e o estoque dela também são apagados.
--  * Se era a única da coordenação e ainda há outros membros, a exclusão é
--    recusada: alguém precisa assumir a coordenação antes (senão a ONG fica
--    sem quem gere convites).
-- =====================================================================

create or replace function public.delete_my_account()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org uuid;
  v_others int := 0;
  v_other_coordinators int := 0;
  v_org_deleted boolean := false;
begin
  if v_uid is null then
    raise exception 'Sessão encerrada. Entre novamente.' using errcode = '42501';
  end if;

  select role, org_id into v_role, v_org from public.profiles where id = v_uid;

  if v_org is not null then
    -- Trava a ONG: duas pessoas da coordenação saindo juntas não deixam a ONG sem ninguém.
    perform 1 from public.organizations where id = v_org for update;

    select count(*) filter (where id <> v_uid),
           count(*) filter (where id <> v_uid and role in ('COORDINATOR', 'ADMIN'))
      into v_others, v_other_coordinators
      from public.profiles
     where org_id = v_org;

    if v_role in ('COORDINATOR', 'ADMIN') and v_others > 0 and v_other_coordinators = 0 then
      raise exception 'Você é a única pessoa na coordenação desta ONG. Antes de excluir a conta, outra pessoa precisa assumir a coordenação.'
        using errcode = '22023';
    end if;
  end if;

  update public.movements set volunteer_name = 'Conta excluída' where volunteer_id = v_uid;

  -- profiles: on delete cascade; movements.volunteer_id e organizations.created_by: set null.
  delete from auth.users where id = v_uid;

  if v_org is not null and v_others = 0 then
    delete from public.organizations where id = v_org; -- itens e movimentações em cascata
    v_org_deleted := true;
  end if;

  return json_build_object('org_deleted', v_org_deleted);
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
