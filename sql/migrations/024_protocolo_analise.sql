-- Protocolo de exibição por unidade e ano (ex.: 2026/0001), independente do id interno.
ALTER TABLE analise ADD COLUMN IF NOT EXISTS protocolo VARCHAR(12);

WITH numeradas AS (
    SELECT id,
           EXTRACT(YEAR FROM COALESCE(data_criacao, CURRENT_TIMESTAMP))::int AS ano,
           ROW_NUMBER() OVER (
               PARTITION BY unidade_id, EXTRACT(YEAR FROM COALESCE(data_criacao, CURRENT_TIMESTAMP))
               ORDER BY id
           ) AS seq
      FROM analise
     WHERE protocolo IS NULL
)
UPDATE analise a
   SET protocolo = n.ano || '/' || LPAD(n.seq::text, 4, '0')
  FROM numeradas n
 WHERE a.id = n.id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_analise_protocolo ON analise (unidade_id, protocolo);
