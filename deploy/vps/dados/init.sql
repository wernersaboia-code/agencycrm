-- Roda uma vez, quando o volume do banco nasce vazio. Cria só papéis e schemas;
-- as tabelas de login e de arquivos são criadas pelo GoTrue e pelo storage-api,
-- e as do site chegam pelo importar.mjs (depois, pelas migrations do Prisma).
\set ON_ERROR_STOP on
\getenv app_senha APP_DB_PASSWORD
\getenv auth_senha AUTH_DB_PASSWORD
\getenv storage_senha STORAGE_DB_PASSWORD

-- Papéis que o storage-api assume conforme o token da requisição.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator nologin noinherit;
grant anon, authenticated, service_role to authenticator;

create role supabase_auth_admin login noinherit createrole password :'auth_senha';
create role supabase_storage_admin login noinherit createrole password :'storage_senha';
grant anon, authenticated, service_role to supabase_storage_admin;

create schema auth authorization supabase_auth_admin;
create schema storage authorization supabase_storage_admin;
create schema extensions;
grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
alter role supabase_auth_admin set search_path = auth;
alter role supabase_storage_admin set search_path = storage;
grant create on database easyprospect to supabase_auth_admin, supabase_storage_admin;

create extension if not exists pgcrypto schema extensions;
create extension if not exists "uuid-ossp" schema extensions;

-- O site: dono só do `public`. Não lê senhas nem sessões.
create role easyprospect login password :'app_senha';
alter schema public owner to easyprospect;
revoke all on schema public from public;
