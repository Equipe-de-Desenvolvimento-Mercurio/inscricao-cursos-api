-- =========================================================
-- 002 — Ajustes para a API
--   * agendamento de tentativas dos envios de WhatsApp
--   * histórico de status dos cursos (métrica de lotação)
--   * busca sem acentos
--   * índices de apoio
-- =========================================================

-- ---------- Envios: fila com nova tentativa agendada ----------
ALTER TABLE envios_whatsapp
  ADD COLUMN proxima_tentativa_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN atualizado_em        TIMESTAMPTZ NOT NULL DEFAULT now();

DROP INDEX IF EXISTS idx_envios_pendentes;
CREATE INDEX idx_envios_fila      ON envios_whatsapp (proxima_tentativa_em) WHERE status = 'pendente';
CREATE INDEX idx_envios_inscricao ON envios_whatsapp (inscricao_id, criado_em DESC);

-- ---------- Histórico de status dos cursos ----------
CREATE TABLE cursos_status_historico (
  id         BIGSERIAL    PRIMARY KEY,
  curso_id   INT          NOT NULL REFERENCES cursos(id) ON DELETE CASCADE,
  status     status_curso NOT NULL,
  criado_em  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_cursos_status_hist ON cursos_status_historico (curso_id, criado_em);
CREATE INDEX idx_cursos_status_hist_status ON cursos_status_historico (status, criado_em);

-- Cursos que já existem: abertura na criação e, se não estiverem abertos,
-- o status atual na última atualização.
INSERT INTO cursos_status_historico (curso_id, status, criado_em)
SELECT id, 'aberto', criado_em FROM cursos;
INSERT INTO cursos_status_historico (curso_id, status, criado_em)
SELECT id, status, atualizado_em FROM cursos WHERE status <> 'aberto';

CREATE FUNCTION fn_cursos_status_historico() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO cursos_status_historico (curso_id, status) VALUES (NEW.id, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_cursos_status_historico
AFTER INSERT OR UPDATE OF status ON cursos
FOR EACH ROW EXECUTE FUNCTION fn_cursos_status_historico();

-- ---------- Busca sem acentos e sem maiúsculas ----------
-- translate() em vez da extensão unaccent: funciona em qualquer Postgres.
CREATE FUNCTION sem_acento(texto TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT lower(translate(texto,
    'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy'))
$$;

-- ---------- Índices de apoio ----------
CREATE INDEX idx_eventos_sessao  ON eventos_pagina (sessao, criado_em DESC);
CREATE INDEX idx_eventos_tipo    ON eventos_pagina (tipo, criado_em);
CREATE INDEX idx_inscricoes_status ON inscricoes (status);
