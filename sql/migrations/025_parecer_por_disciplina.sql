-- Parecer da IA para cada disciplina de origem sem sugestão (motivo de não haver par).
CREATE TABLE IF NOT EXISTS analise_ia_parecer_origem (
    analysis_id INTEGER NOT NULL REFERENCES analise(id) ON DELETE CASCADE,
    discipline_extra_id INTEGER NOT NULL REFERENCES disciplina_extraida(id) ON DELETE CASCADE,
    verdict VARCHAR(32) NOT NULL CHECK (verdict IN ('no_match', 'insufficient_data', 'error')),
    reason TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (analysis_id, discipline_extra_id)
);

ALTER TABLE analise_ia_parecer_origem ENABLE ROW LEVEL SECURITY;
