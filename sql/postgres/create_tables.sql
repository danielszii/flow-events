-- Script DDL para PostgreSQL - Flow Events
CREATE TABLE IF NOT EXISTS usuarios (
  id VARCHAR(36) PRIMARY KEY,
  cpf VARCHAR(20) NOT NULL UNIQUE,
  nome VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  criado_em TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS eventos (
  id VARCHAR(36) PRIMARY KEY,
  titulo VARCHAR(255) NOT NULL,
  descricao TEXT,
  data_hora_inicio TIMESTAMPTZ NOT NULL,
  data_hora_fim TIMESTAMPTZ NOT NULL,
  limite_ingressos_cpf INT NOT NULL,
  estado VARCHAR(50) NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS sub_sessoes (
  id VARCHAR(36) PRIMARY KEY,
  evento_id VARCHAR(36) NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  titulo VARCHAR(255) NOT NULL,
  descricao TEXT NOT NULL,
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('PALESTRA', 'WORKSHOP')),
  data_hora_inicio TIMESTAMPTZ NOT NULL,
  data_hora_fim TIMESTAMPTZ NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL,
  CHECK (data_hora_fim > data_hora_inicio)
);

CREATE TABLE IF NOT EXISTS participacoes_subsessoes (
  id VARCHAR(36) PRIMARY KEY,
  usuario_id VARCHAR(36) NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  evento_id VARCHAR(36) NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  subsessao_id VARCHAR(36) NOT NULL REFERENCES sub_sessoes(id) ON DELETE CASCADE,
  inscrito_em TIMESTAMPTZ NOT NULL,
  CONSTRAINT uq_participacoes_subsessao_usuario UNIQUE (subsessao_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS cupons (
  id VARCHAR(36) PRIMARY KEY,
  evento_id VARCHAR(36) NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  codigo VARCHAR(32) NOT NULL,
  percentual_desconto INT NOT NULL CHECK (percentual_desconto BETWEEN 1 AND 100),
  limite_usos INT NOT NULL CHECK (limite_usos > 0),
  criado_em TIMESTAMPTZ NOT NULL,
  expira_em TIMESTAMPTZ,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT uq_cupons_evento_codigo UNIQUE (evento_id, codigo)
);

ALTER TABLE cupons ADD COLUMN IF NOT EXISTS expira_em TIMESTAMPTZ;
ALTER TABLE cupons ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS lotes (
  id VARCHAR(36) PRIMARY KEY,
  evento_id VARCHAR(36) NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  nome VARCHAR(255) NOT NULL,
  preco NUMERIC(12, 2) NOT NULL,
  quantidade_total INT NOT NULL,
  data_hora_inicio_venda TIMESTAMPTZ NOT NULL,
  data_hora_fim_venda TIMESTAMPTZ NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS inscricoes (
  id VARCHAR(36) PRIMARY KEY,
  usuario_id VARCHAR(36) NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  evento_id VARCHAR(36) NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  lote_id VARCHAR(36) NOT NULL REFERENCES lotes(id) ON DELETE CASCADE,
  estado VARCHAR(50) NOT NULL,
  reservado_em TIMESTAMPTZ NOT NULL,
  expira_em TIMESTAMPTZ NOT NULL,
  confirmado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL,
  cupom_id VARCHAR(36) REFERENCES cupons(id),
  valor_original_centavos BIGINT CHECK (valor_original_centavos >= 0),
  valor_desconto_centavos BIGINT CHECK (valor_desconto_centavos >= 0),
  valor_final_centavos BIGINT CHECK (valor_final_centavos >= 0)
);

ALTER TABLE inscricoes ADD COLUMN IF NOT EXISTS cupom_id VARCHAR(36) REFERENCES cupons(id);
ALTER TABLE inscricoes ADD COLUMN IF NOT EXISTS valor_original_centavos BIGINT;
ALTER TABLE inscricoes ADD COLUMN IF NOT EXISTS valor_desconto_centavos BIGINT;
ALTER TABLE inscricoes ADD COLUMN IF NOT EXISTS valor_final_centavos BIGINT;

CREATE TABLE IF NOT EXISTS pagamentos (
  id VARCHAR(36) PRIMARY KEY,
  inscricao_id VARCHAR(36) NOT NULL REFERENCES inscricoes(id) ON DELETE CASCADE,
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos > 0),
  moeda CHAR(3) NOT NULL,
  estado VARCHAR(20) NOT NULL CHECK (
    estado IN ('PENDENTE', 'APROVADO', 'RECUSADO', 'CANCELADO', 'ESTORNADO')
  ),
  provedor VARCHAR(100),
  provedor_pagamento_id VARCHAR(255),
  chave_idempotencia VARCHAR(255) NOT NULL UNIQUE,
  url_pagamento TEXT,
  criado_em TIMESTAMPTZ NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL,
  pago_em TIMESTAMPTZ,
  CONSTRAINT uq_pagamentos_provedor_referencia
    UNIQUE (provedor, provedor_pagamento_id)
);

CREATE INDEX IF NOT EXISTS idx_inscricoes_ativas_lote
  ON inscricoes (lote_id, estado, expira_em);

CREATE INDEX IF NOT EXISTS idx_inscricoes_ativas_cpf
  ON inscricoes (evento_id, usuario_id, estado, expira_em);

CREATE TABLE IF NOT EXISTS fila_espera (
  id VARCHAR(36) PRIMARY KEY,
  usuario_id VARCHAR(36) NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  evento_id VARCHAR(36) NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
  lote_id VARCHAR(36) NOT NULL REFERENCES lotes(id) ON DELETE CASCADE,
  estado VARCHAR(50) NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL,
  cupom_id VARCHAR(36) REFERENCES cupons(id),
  valor_original_centavos BIGINT CHECK (valor_original_centavos >= 0),
  valor_desconto_centavos BIGINT CHECK (valor_desconto_centavos >= 0),
  valor_final_centavos BIGINT CHECK (valor_final_centavos >= 0)
  ,CONSTRAINT uq_fila_espera_usuario_lote UNIQUE (usuario_id, lote_id)
);

ALTER TABLE fila_espera ADD COLUMN IF NOT EXISTS cupom_id VARCHAR(36) REFERENCES cupons(id);
ALTER TABLE fila_espera ADD COLUMN IF NOT EXISTS valor_original_centavos BIGINT;
ALTER TABLE fila_espera ADD COLUMN IF NOT EXISTS valor_desconto_centavos BIGINT;
ALTER TABLE fila_espera ADD COLUMN IF NOT EXISTS valor_final_centavos BIGINT;

CREATE SEQUENCE IF NOT EXISTS fila_espera_ordem_seq;

DO $$
BEGIN
  LOCK TABLE fila_espera IN ACCESS EXCLUSIVE MODE;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'fila_espera'::regclass AND attname = 'ordem' AND NOT attisdropped
  ) THEN
    ALTER TABLE fila_espera ADD COLUMN ordem BIGINT;
    -- As entradas existentes conservam a ordem antiga; as novas recebem números positivos.
    WITH antigas AS (
      SELECT id, row_number() OVER (ORDER BY criado_em, id) - count(*) OVER () - 1 AS ordem
      FROM fila_espera
    )
    UPDATE fila_espera f SET ordem = antigas.ordem FROM antigas WHERE f.id = antigas.id;
    ALTER TABLE fila_espera
      ALTER COLUMN ordem SET DEFAULT nextval('fila_espera_ordem_seq'),
      ALTER COLUMN ordem SET NOT NULL;
    ALTER SEQUENCE fila_espera_ordem_seq OWNED BY fila_espera.ordem;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS cupom_usos (
  id VARCHAR(36) PRIMARY KEY,
  cupom_id VARCHAR(36) NOT NULL REFERENCES cupons(id) ON DELETE CASCADE,
  referencia_tipo VARCHAR(20) NOT NULL CHECK (
    referencia_tipo IN ('INSCRICAO', 'FILA_ESPERA')
  ),
  referencia_id VARCHAR(36) NOT NULL UNIQUE,
  estado VARCHAR(20) NOT NULL CHECK (
    estado IN ('RESERVADO', 'CONFIRMADO', 'LIBERADO')
  ),
  criado_em TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lotes_evento ON lotes (evento_id);
CREATE INDEX IF NOT EXISTS idx_sub_sessoes_evento_inicio
  ON sub_sessoes (evento_id, data_hora_inicio, id);
CREATE INDEX IF NOT EXISTS idx_participacoes_subsessao_usuario
  ON participacoes_subsessoes (usuario_id, subsessao_id);
CREATE INDEX IF NOT EXISTS idx_inscricoes_lote ON inscricoes (lote_id);
CREATE INDEX IF NOT EXISTS idx_inscricoes_usuario ON inscricoes (usuario_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fila_espera_lote_ordem ON fila_espera (lote_id, ordem);
CREATE INDEX IF NOT EXISTS idx_pagamentos_inscricao_estado
  ON pagamentos (inscricao_id, estado);
CREATE INDEX IF NOT EXISTS idx_cupom_usos_cupom_estado
  ON cupom_usos (cupom_id, estado);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pagamentos_inscricao_pendente
  ON pagamentos (inscricao_id)
  WHERE estado = 'PENDENTE';
