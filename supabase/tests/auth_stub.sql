-- Stub mínimo do que o Supabase fornece (schema auth, roles, auth.uid()),
-- para testar as migrations num Postgres comum. NÃO aplicar no Supabase.
create role anon nologin;
create role authenticated nologin;

create schema auth;
grant usage on schema auth to anon, authenticated;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);

create function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

grant usage on schema public to anon, authenticated;

-- Como no Supabase: tudo que for criado em public recebe GRANT ALL para anon/authenticated.
-- A proteção real vem do RLS e dos REVOKEs explícitos da migration.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
