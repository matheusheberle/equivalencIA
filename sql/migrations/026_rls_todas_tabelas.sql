-- Liga o Row Level Security em todas as tabelas do schema public.
-- Sem políticas, a API pública do Supabase (chaves anon/authenticated) não lê nem
-- altera nada. O app conecta como "postgres" (dono das tabelas, BYPASSRLS) e não é afetado.
-- Rode de novo sempre que uma migração criar tabela nova.
DO $$
DECLARE t record;
BEGIN
    FOR t IN
        SELECT c.relname
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
    END LOOP;
END $$;
