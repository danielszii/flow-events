import { Pagamento, PagamentoProps, EstadoPagamento } from "../../../dominio/entidades/Pagamento";
import { PagamentoRepositorio } from "../../../dominio/repositorios/PagamentoRepositorio";
import { EstadoInscricao, Inscricao } from "../../../dominio/entidades/Inscricao";
import { PagamentoInvalidoError } from "../../../dominio/erros/PagamentoInvalidoError";
import { conexaoPostgres } from "./PostgresConexao";

type PagamentoRow = Omit<
  PagamentoProps,
  "criado_em" | "atualizado_em" | "pago_em"
> & {
  criado_em: Date | string;
  atualizado_em: Date | string;
  pago_em: Date | string | null;
};

export class PagamentoRepositorioPostgres implements PagamentoRepositorio {
  public async buscarPorId(id: string): Promise<Pagamento | null> {
    const result = await conexaoPostgres.query<PagamentoRow>(
      `SELECT id, inscricao_id, valor_centavos, moeda, estado, provedor,
              provedor_pagamento_id, chave_idempotencia, url_pagamento,
              criado_em, atualizado_em, pago_em
       FROM pagamentos WHERE id = $1 LIMIT 1`,
      [id],
    );
    return result.rows[0] ? this.toEntity(result.rows[0]) : null;
  }

  public async buscarPorChaveIdempotencia(chave: string): Promise<Pagamento | null> {
    const result = await conexaoPostgres.query<PagamentoRow>(
      `SELECT id, inscricao_id, valor_centavos, moeda, estado, provedor,
              provedor_pagamento_id, chave_idempotencia, url_pagamento,
              criado_em, atualizado_em, pago_em
       FROM pagamentos WHERE chave_idempotencia = $1 LIMIT 1`,
      [chave],
    );
    return result.rows[0] ? this.toEntity(result.rows[0]) : null;
  }

  public async buscarPendentePorInscricao(inscricao_id: string): Promise<Pagamento | null> {
    const result = await conexaoPostgres.query<PagamentoRow>(
      `SELECT id, inscricao_id, valor_centavos, moeda, estado, provedor,
              provedor_pagamento_id, chave_idempotencia, url_pagamento,
              criado_em, atualizado_em, pago_em
       FROM pagamentos
       WHERE inscricao_id = $1 AND estado = $2
       LIMIT 1`,
      [inscricao_id, EstadoPagamento.PENDENTE],
    );
    return result.rows[0] ? this.toEntity(result.rows[0]) : null;
  }

  public async buscarPorReferenciaDoProvedor(
    provedor: string,
    referencia: string,
  ): Promise<Pagamento | null> {
    const result = await conexaoPostgres.query<PagamentoRow>(
      `SELECT id, inscricao_id, valor_centavos, moeda, estado, provedor,
              provedor_pagamento_id, chave_idempotencia, url_pagamento,
              criado_em, atualizado_em, pago_em
       FROM pagamentos
       WHERE provedor = $1 AND provedor_pagamento_id = $2
       LIMIT 1`,
      [provedor, referencia],
    );
    return result.rows[0] ? this.toEntity(result.rows[0]) : null;
  }

  public async salvar(pagamento: Pagamento): Promise<void> {
    const props = pagamento.toPersistence();
    await conexaoPostgres.query(
      `INSERT INTO pagamentos (
        id, inscricao_id, valor_centavos, moeda, estado, provedor,
        provedor_pagamento_id, chave_idempotencia, url_pagamento,
        criado_em, atualizado_em, pago_em
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        props.id,
        props.inscricao_id,
        props.valor_centavos,
        props.moeda,
        props.estado,
        props.provedor,
        props.provedor_pagamento_id,
        props.chave_idempotencia,
        props.url_pagamento,
        props.criado_em,
        props.atualizado_em,
        props.pago_em,
      ],
    );
  }

  public async atualizar(pagamento: Pagamento): Promise<void> {
    const props = pagamento.toPersistence();
    const result = await conexaoPostgres.query(
      `UPDATE pagamentos SET
        estado = $1, provedor = $2, provedor_pagamento_id = $3,
        url_pagamento = $4, atualizado_em = $5, pago_em = $6
       WHERE id = $7`,
      [
        props.estado,
        props.provedor,
        props.provedor_pagamento_id,
        props.url_pagamento,
        props.atualizado_em,
        props.pago_em,
        props.id,
      ],
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new Error(`Pagamento com ID ${props.id} não encontrado`);
    }
  }

  public async recusarPagamentoPendente(pagamento: Pagamento): Promise<void> {
    const props = pagamento.toPersistence();
    const result = await conexaoPostgres.query(
      `UPDATE pagamentos SET estado = $1, atualizado_em = $2
       WHERE id = $3 AND estado = $4`,
      [props.estado, props.atualizado_em, props.id, EstadoPagamento.PENDENTE],
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new PagamentoInvalidoError(`Pagamento ${props.id} não está mais pendente`);
    }
  }

  public async confirmarPagamentoAtomico(
    pagamento: Pagamento,
    inscricao: Inscricao,
  ): Promise<void> {
    const pagamentoProps = pagamento.toPersistence();
    const inscricaoProps = inscricao.toPersistence();
    if (
      pagamentoProps.estado !== EstadoPagamento.APROVADO
      || inscricaoProps.estado !== EstadoInscricao.CONFIRMADA
      || !pagamentoProps.pago_em
      || inscricaoProps.confirmado_em !== pagamentoProps.pago_em
      || pagamentoProps.inscricao_id !== inscricaoProps.id
    ) {
      throw new PagamentoInvalidoError("Pagamento e inscrição incompatíveis para confirmação");
    }

    const client = await conexaoPostgres.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT l.id
         FROM lotes l
         INNER JOIN inscricoes i ON i.lote_id = l.id
         WHERE i.id = $1
         FOR UPDATE OF l`,
        [inscricaoProps.id],
      );
      const atual = await client.query<{
        pagamento_estado: string;
        inscricao_estado: string;
        expira_em: Date | string;
      }>(
        `SELECT p.estado AS pagamento_estado,
                i.estado AS inscricao_estado,
                i.expira_em
         FROM pagamentos p
         INNER JOIN inscricoes i ON i.id = p.inscricao_id
         WHERE p.id = $1 AND i.id = $2
         FOR UPDATE OF p, i`,
        [pagamentoProps.id, inscricaoProps.id],
      );
      const linha = atual.rows[0];
      if (!linha) {
        throw new PagamentoInvalidoError("Pagamento ou inscrição não encontrados");
      }
      if (
        linha.pagamento_estado !== EstadoPagamento.PENDENTE
        || linha.inscricao_estado !== EstadoInscricao.PENDENTE
        || new Date(
          linha.expira_em instanceof Date ? linha.expira_em.getTime() : linha.expira_em,
        ).getTime() <= new Date(pagamentoProps.pago_em).getTime()
      ) {
        throw new PagamentoInvalidoError("Pagamento ou reserva não podem mais ser confirmados");
      }

      const confirmacao = await client.query(
        `UPDATE inscricoes
         SET estado = $1, confirmado_em = $2
         WHERE id = $3 AND expira_em > clock_timestamp()`,
        [inscricaoProps.estado, inscricaoProps.confirmado_em, inscricaoProps.id],
      );
      if (confirmacao.rowCount === 0) {
        throw new PagamentoInvalidoError("A reserva expirou antes do processamento da confirmação");
      }
      if (inscricaoProps.cupom_id) {
        const usoCupom = await client.query(
          `UPDATE cupom_usos SET estado = 'CONFIRMADO'
           WHERE referencia_tipo = 'INSCRICAO' AND referencia_id = $1
             AND cupom_id = $2 AND estado = 'RESERVADO'`,
          [inscricaoProps.id, inscricaoProps.cupom_id],
        );
        if (usoCupom.rowCount !== 1) {
          throw new PagamentoInvalidoError(
            `Uso do cupom da inscrição ${inscricaoProps.id} não foi encontrado`,
          );
        }
      }
      await client.query(
        `UPDATE pagamentos
         SET estado = $1, atualizado_em = $2, pago_em = $3
         WHERE id = $4`,
        [
          pagamentoProps.estado,
          pagamentoProps.atualizado_em,
          pagamentoProps.pago_em,
          pagamentoProps.id,
        ],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private toEntity(row: PagamentoRow): Pagamento {
    return Pagamento.fromPersistence({
      id: row.id,
      inscricao_id: row.inscricao_id,
      valor_centavos: Number(row.valor_centavos),
      moeda: row.moeda,
      estado: row.estado as EstadoPagamento,
      provedor: row.provedor,
      provedor_pagamento_id: row.provedor_pagamento_id,
      chave_idempotencia: row.chave_idempotencia,
      url_pagamento: row.url_pagamento,
      criado_em: this.toIsoString(row.criado_em),
      atualizado_em: this.toIsoString(row.atualizado_em),
      pago_em: row.pago_em === null ? null : this.toIsoString(row.pago_em),
    });
  }

  private toIsoString(value: Date | string): string {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new Error("Data inválida ao carregar pagamento do banco");
    }
    return date.toISOString();
  }
}
