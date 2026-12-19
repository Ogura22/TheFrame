-- Permissões da API (Data API) nas tabelas do app.
--
-- Projetos Supabase criados recentemente não dão mais GRANT automático às
-- roles anon/authenticated/service_role nas tabelas do schema public: sem
-- isto o app recebe "permission denied" (42501) até no próprio perfil. Os
-- projetos antigos já têm essas permissões, então rodar lá não muda nada.
--
-- Quem pode ver/alterar cada linha continua sendo decidido pelo RLS, que
-- está ligado em todas as tabelas do app.
-- Pode rodar mais de uma vez.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public
  to anon, authenticated, service_role;
grant usage, select on all sequences in schema public
  to anon, authenticated, service_role;
grant execute on all functions in schema public
  to anon, authenticated, service_role;

-- Tabelas, sequências e funções criadas depois por migrações.
alter default privileges in schema public
  grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to anon, authenticated, service_role;
alter default privileges in schema public
  grant execute on functions to anon, authenticated, service_role;
