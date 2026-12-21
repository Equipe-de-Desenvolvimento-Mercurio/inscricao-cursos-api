-- =========================================================
-- Sistema de Inscrição em Cursos — Colégio Mercúrio
-- Esquema do banco (PostgreSQL / Neon)
-- =========================================================

CREATE EXTENSION IF NOT EXISTS citext;

-- ---------- Tipos ----------
CREATE TYPE status_curso      AS ENUM ('aberto', 'lotado', 'encerrado');
CREATE TYPE status_inscricao  AS ENUM ('ativa', 'cancelada');
CREATE TYPE status_envio      AS ENUM ('pendente', 'enviado', 'falhou');
CREATE TYPE tipo_evento       AS ENUM ('visita', 'inscricao');

-- ---------- Equipe (login do painel) ----------
CREATE TABLE usuarios (
  id              SERIAL PRIMARY KEY,
  nome            VARCHAR(120)  NOT NULL,
  email           CITEXT        NOT NULL UNIQUE,
  senha_hash      VARCHAR(255)  NOT NULL,           -- bcrypt/argon2
  ativo           BOOLEAN       NOT NULL DEFAULT TRUE,
  ultimo_login_em TIMESTAMPTZ,
  criado_em       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- ---------- Cursos ----------
CREATE TABLE cursos (
  id              SERIAL PRIMARY KEY,
  nome            VARCHAR(120)  NOT NULL,
  slug            VARCHAR(140)  NOT NULL UNIQUE,    -- ex.: robotica-educacional
  descricao       TEXT,
  dias_semana     VARCHAR(80)   NOT NULL,           -- ex.: "Terças e Quintas"
  horario_inicio  TIME          NOT NULL,
  horario_fim     TIME          NOT NULL,
  carga_horaria   SMALLINT,                         -- em horas
  local           VARCHAR(160)  NOT NULL,           -- ex.: "Laboratório de Tecnologia, Bloco B"
  vagas           SMALLINT      CHECK (vagas IS NULL OR vagas > 0),  -- NULL = sem limite
  status          status_curso  NOT NULL DEFAULT 'aberto',
  criado_por      INT REFERENCES usuarios(id),
  atualizado_por  INT REFERENCES usuarios(id),
  criado_em       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  atualizado_em   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CHECK (horario_fim > horario_inicio)
);

-- ---------- Inscrições ----------
CREATE TABLE inscricoes (
  id                  SERIAL PRIMARY KEY,
  curso_id            INT NOT NULL REFERENCES cursos(id) ON DELETE RESTRICT,  -- curso com inscritos não pode ser apagado
  nome                VARCHAR(80)  NOT NULL,
  sobrenome           VARCHAR(120) NOT NULL,
  telefone            VARCHAR(20)  NOT NULL,        -- só dígitos, com 55 + DDD
  consentimento_lgpd  BOOLEAN      NOT NULL CHECK (consentimento_lgpd),
  consentimento_em    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  origem              VARCHAR(30),                  -- whatsapp, instagram, cartaz, site...
  status              status_inscricao NOT NULL DEFAULT 'ativa',
  atualizado_por      INT REFERENCES usuarios(id),
  criado_em           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  atualizado_em       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Bloqueia inscrição repetida no mesmo curso (só conta as ativas)
CREATE UNIQUE INDEX uq_inscricao_curso_telefone
  ON inscricoes (curso_id, telefone) WHERE status = 'ativa';

CREATE INDEX idx_inscricoes_curso     ON inscricoes (curso_id);
CREATE INDEX idx_inscricoes_criado_em ON inscricoes (criado_em DESC);

-- ---------- Envios de WhatsApp (Bot Conversa) ----------
CREATE TABLE envios_whatsapp (
  id               SERIAL PRIMARY KEY,
  inscricao_id     INT NOT NULL REFERENCES inscricoes(id) ON DELETE CASCADE,
  subscriber_id    VARCHAR(40),                     -- id do contato no Bot Conversa
  status           status_envio NOT NULL DEFAULT 'pendente',
  tentativas       SMALLINT     NOT NULL DEFAULT 0,
  erro             TEXT,
  enviado_em       TIMESTAMPTZ,
  criado_em        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_envios_pendentes ON envios_whatsapp (status) WHERE status <> 'enviado';

-- ---------- Métricas (sem dados pessoais) ----------
CREATE TABLE eventos_pagina (
  id          BIGSERIAL PRIMARY KEY,
  tipo        tipo_evento  NOT NULL,
  curso_id    INT REFERENCES cursos(id) ON DELETE SET NULL,
  origem      VARCHAR(30),                          -- vem do ?origem= do link
  sessao      VARCHAR(64),                          -- id aleatório do navegador, não identifica a pessoa
  criado_em   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_eventos_criado_em ON eventos_pagina (criado_em);

-- ---------- Sessões do login (connect-pg-simple) ----------
CREATE TABLE sessoes (
  sid     VARCHAR      PRIMARY KEY,
  sess    JSON         NOT NULL,
  expire  TIMESTAMP(6) NOT NULL
);
CREATE INDEX idx_sessoes_expire ON sessoes (expire);

-- ---------- Visão útil para o painel ----------
CREATE VIEW vw_cursos_resumo AS
SELECT c.id, c.nome, c.status, c.vagas,
       COUNT(i.id) FILTER (WHERE i.status = 'ativa') AS inscritos,
       c.vagas - COUNT(i.id) FILTER (WHERE i.status = 'ativa') AS vagas_restantes
FROM cursos c
LEFT JOIN inscricoes i ON i.curso_id = c.id
GROUP BY c.id;