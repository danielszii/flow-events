import { PoolClient } from "pg";
import { FilaEspera, FilaEsperaProps } from "../../../dominio/entidades/FilaEspera";
import { FilaEsperaRepositorio } from "../../../dominio/repositorios/FilaEsperaRepositorio";
import { conexaoPostgres } from "./PostgresConexao";
import { Inscricao, PrecoInscricao } from "../../../dominio/entidades/Inscricao";
import { Usuario } from "../../../dominio/entidades/Usuario";
import {
  PromocaoAtomicaInput,
  PromocaoAtomicaResultado,
  ReservaAtomicaInput,
  ReservaAtomicaResultado,
} from "../../../dominio/repositorios/FilaEsperaRepositorio";

type FilaEsperaRow = {
  id: string;
  usuario_id: string;
  evento_id: string;
  lote_id: string;
  estado: string;
  criado_em: Date | string;
  cupom_id: string | null;
  valor_original_centavos: string | number | null;
  valor_desconto_centavos: string | number | null;
  valor_final_centavos: string | number | null;
};

export class FilaEsperaRepositorioPostgres implements FilaEsperaRepositorio {
  public async buscarPorUsuarioELote(usuario_id: string, lote_id: string): Promise<FilaEspera | null> {
    const result = await conexaoPostgres.query<FilaEsperaRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado, criado_em,
              cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
       FROM fila_espera
       WHERE usuario_id = $1 AND lote_id = $2
       LIMIT 1`,
      [usuario_id, lote_id]
    );

    const row = result.rows[0];
    return row ? this.toEntity(row) : null;
  }

  public async listarPorLoteEmOrdemDeEntrada(lote_id: string): Promise<FilaEspera[]> {
    const result = await conexaoPostgres.query<FilaEsperaRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado, criado_em,
              cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
       FROM fila_espera
       WHERE lote_id = $1
       ORDER BY ordem ASC`,
      [lote_id]
    );

    return result.rows.map((row) => this.toEntity(row));
  }

  public async salvar(entrada: FilaEspera): Promise<void> {
    const props = entrada.toPersistence();

    await conexaoPostgres.query(
      `INSERT INTO fila_espera (
        id, usuario_id, evento_id, lote_id, estado, criado_em,
        cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        props.id,
        props.usuario_id,
        props.evento_id,
        props.lote_id,
        "AGUARDANDO",
        props.criado_em,
        props.cupom_id ?? null,
        props.valor_original_centavos ?? null,
        props.valor_desconto_centavos ?? null,
        props.valor_final_centavos ?? null,
      ]
    );
  }

  public async remover(id: string): Promise<void> {
    const client = await conexaoPostgres.connect();
    try {
      await client.query("BEGIN");
      const entrada = await client.query<{ cupom_id: string | null }>(
        "SELECT cupom_id FROM fila_espera WHERE id = $1 FOR UPDATE",
        [id],
      );
      if (!entrada.rows[0]) {
        throw new Error(`Entrada de fila ${id} não encontrada`);
      }
      if (entrada.rows[0].cupom_id) {
        const uso = await client.query(
          `UPDATE cupom_usos SET estado = 'LIBERADO'
           WHERE referencia_tipo = 'FILA_ESPERA' AND referencia_id = $1
             AND cupom_id = $2 AND estado = 'RESERVADO'`,
          [id, entrada.rows[0].cupom_id],
        );
        if (uso.rowCount !== 1) {
          throw new Error(`Uso do cupom da entrada ${id} não foi encontrado`);
        }
      }
      await client.query("DELETE FROM fila_espera WHERE id = $1", [id]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async reservarAtomica(input: ReservaAtomicaInput): Promise<ReservaAtomicaResultado> {
      const cpf = Usuario.normalizarCpf(input.cpf);
      const client = await conexaoPostgres.connect();

      try {
        await client.query("BEGIN");
        // O limite por CPF vale para todos os lotes do evento.
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array($1::text, $2::text)::text, 0))",
          [input.evento_id, cpf],
        );
        await client.query(
          "SELECT id FROM lotes WHERE id = $1 FOR UPDATE",
          [input.lote_id],
        );

        const existente = await client.query<{ id: string }>(
          `SELECT id FROM fila_espera
           WHERE usuario_id = $1 AND lote_id = $2
           LIMIT 1`,
          [input.usuario_id, input.lote_id],
        );
        if (existente.rows.length > 0) {
          await client.query("ROLLBACK");
          return { tipo: "JA_NA_FILA" };
        }

        const cpfAtivo = await client.query<{ quantidade: string }>(
          `SELECT COUNT(*)::text AS quantidade
           FROM inscricoes i
           INNER JOIN usuarios u ON u.id = i.usuario_id
           WHERE i.evento_id = $1
             AND translate(u.cpf, '.- ', '') = $2
             AND (
               i.estado IN ('CONFIRMADA', 'ATENDIDA')
               OR (i.estado = 'PENDENTE' AND i.expira_em > $3)
             )`,
          [input.evento_id, cpf, input.reservado_em.toISOString()],
        );
        if (Number(cpfAtivo.rows[0]?.quantidade ?? 0) >= input.limite_ingressos_cpf) {
          await client.query("ROLLBACK");
          return { tipo: "LIMITE_CPF_EXCEDIDO" };
        }

        const filaNaFrente = await client.query<{ id: string }>(
          `SELECT id
           FROM fila_espera
           WHERE lote_id = $1
           ORDER BY ordem ASC
           LIMIT 1
           FOR UPDATE`,
          [input.lote_id],
        );
        const ocupadas = await client.query<{ quantidade: string }>(
          `SELECT COUNT(*)::text AS quantidade
           FROM inscricoes
           WHERE lote_id = $1
             AND (
               estado IN ('CONFIRMADA', 'ATENDIDA')
               OR (estado = 'PENDENTE' AND expira_em > $2)
             )`,
          [input.lote_id, input.reservado_em.toISOString()],
        );
        if (
          filaNaFrente.rows.length > 0
          || Number(ocupadas.rows[0]?.quantidade ?? 0) >= input.quantidade_total
        ) {
          const entrada = FilaEspera.create(
            input.usuario_id,
            input.evento_id,
            input.lote_id,
            input.reservado_em,
            input.preco,
          );
          const erroCupom = await this.reservarUsoCupom(
            client,
            input.preco?.cupom_id,
            input.evento_id,
            "FILA_ESPERA",
            entrada.id,
            input.reservado_em,
          );
          if (erroCupom) {
            await client.query("ROLLBACK");
            return { tipo: erroCupom };
          }
          await client.query(
            `INSERT INTO fila_espera (
               id, usuario_id, evento_id, lote_id, estado, criado_em,
               cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
             ) VALUES ($1, $2, $3, $4, 'AGUARDANDO', $5, $6, $7, $8, $9)
             ON CONFLICT (usuario_id, lote_id) DO NOTHING`,
            [
              entrada.id,
              entrada.usuario_id,
              entrada.evento_id,
              entrada.lote_id,
              entrada.criado_em,
              entrada.cupom_id,
              entrada.valor_original_centavos,
              entrada.valor_desconto_centavos,
              entrada.valor_final_centavos,
            ],
          );
          await client.query("COMMIT");
          return { tipo: "FILA_ESPERA", entrada };
        }

        const inscricao = Inscricao.create(
          input.usuario_id,
          input.evento_id,
          input.lote_id,
          input.reservado_em,
          input.preco,
        );
        const erroCupom = await this.reservarUsoCupom(
          client,
          input.preco?.cupom_id,
          input.evento_id,
          "INSCRICAO",
          inscricao.id,
          input.reservado_em,
        );
        if (erroCupom) {
          await client.query("ROLLBACK");
          return { tipo: erroCupom };
        }
        await client.query(
          `INSERT INTO inscricoes (
             id, usuario_id, evento_id, lote_id, estado,
             reservado_em, expira_em, confirmado_em, criado_em,
             cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8, $9, $10, $11, $12)`,
          [
            inscricao.id,
            inscricao.usuario_id,
            inscricao.evento_id,
            inscricao.lote_id,
            inscricao.estado,
            inscricao.reservado_em,
            inscricao.expira_em,
            inscricao.criado_em,
            inscricao.cupom_id,
            inscricao.valor_original_centavos,
            inscricao.valor_desconto_centavos,
            inscricao.valor_final_centavos,
          ],
        );
        await client.query("COMMIT");
        return { tipo: "RESERVA", inscricao };
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
  }

  public async promoverAtomica(input: PromocaoAtomicaInput): Promise<PromocaoAtomicaResultado> {
    const cpf = Usuario.normalizarCpf(input.cpf);
    const client = await conexaoPostgres.connect();

    try {
      await client.query("BEGIN");
      // O limite por CPF vale para todos os lotes do evento.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended(jsonb_build_array($1::text, $2::text)::text, 0))",
        [input.evento_id, cpf],
      );
      await client.query(
        "SELECT id FROM lotes WHERE id = $1 FOR UPDATE",
        [input.lote_id],
      );

      const entrada = await client.query<FilaEsperaRow>(
        `SELECT id, usuario_id, evento_id, lote_id, estado, criado_em,
                cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
         FROM fila_espera
         WHERE lote_id = $1
         ORDER BY ordem ASC
         LIMIT 1
         FOR UPDATE`,
        [input.lote_id],
      );
      if (entrada.rows.length === 0 || entrada.rows[0].id !== input.entrada_id) {
        await client.query("ROLLBACK");
        return null;
      }

      const ocupadas = await client.query<{ quantidade: string }>(
        `SELECT COUNT(*)::text AS quantidade
         FROM inscricoes
         WHERE lote_id = $1
           AND (
             estado IN ('CONFIRMADA', 'ATENDIDA')
             OR (estado = 'PENDENTE' AND expira_em > $2)
           )`,
        [input.lote_id, input.reservado_em.toISOString()],
      );
      if (Number(ocupadas.rows[0]?.quantidade ?? 0) >= input.quantidade_total) {
        await client.query("ROLLBACK");
        return null;
      }

      const cpfAtivo = await client.query<{ quantidade: string }>(
        `SELECT COUNT(*)::text AS quantidade
         FROM inscricoes i
         INNER JOIN usuarios u ON u.id = i.usuario_id
         WHERE i.evento_id = $1
           AND translate(u.cpf, '.- ', '') = $2
           AND (
             i.estado IN ('CONFIRMADA', 'ATENDIDA')
             OR (i.estado = 'PENDENTE' AND i.expira_em > $3)
           )`,
        [input.evento_id, cpf, input.reservado_em.toISOString()],
      );
      if (Number(cpfAtivo.rows[0]?.quantidade ?? 0) >= input.limite_ingressos_cpf) {
        await client.query("ROLLBACK");
        return null;
      }

      const inscricao = Inscricao.create(
        input.usuario_id,
        input.evento_id,
        input.lote_id,
        input.reservado_em,
        this.precoDaEntrada(entrada.rows[0]),
      );
      await client.query(
        `INSERT INTO inscricoes (
           id, usuario_id, evento_id, lote_id, estado,
           reservado_em, expira_em, confirmado_em, criado_em,
           cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8, $9, $10, $11, $12)`,
        [
          inscricao.id,
          inscricao.usuario_id,
          inscricao.evento_id,
          inscricao.lote_id,
          inscricao.estado,
          inscricao.reservado_em,
          inscricao.expira_em,
          inscricao.criado_em,
          inscricao.cupom_id,
          inscricao.valor_original_centavos,
          inscricao.valor_desconto_centavos,
          inscricao.valor_final_centavos,
        ],
      );
      if (entrada.rows[0].cupom_id) {
        const usoTransferido = await client.query(
          `UPDATE cupom_usos SET referencia_tipo = 'INSCRICAO', referencia_id = $1
           WHERE referencia_tipo = 'FILA_ESPERA' AND referencia_id = $2
             AND cupom_id = $3 AND estado = 'RESERVADO'`,
          [inscricao.id, input.entrada_id, entrada.rows[0].cupom_id],
        );
        if (usoTransferido.rowCount !== 1) {
          throw new Error(`Uso do cupom da entrada ${input.entrada_id} não foi encontrado`);
        }
      }
      await client.query(
        "DELETE FROM fila_espera WHERE id = $1",
        [input.entrada_id],
      );
      await client.query("COMMIT");
      return inscricao;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private toEntity(row: FilaEsperaRow): FilaEspera {
    return FilaEspera.fromPersistence({
      id: row.id,
      usuario_id: row.usuario_id,
      evento_id: row.evento_id,
      lote_id: row.lote_id,
      criado_em: new Date(row.criado_em).toISOString(),
      cupom_id: row.cupom_id,
      valor_original_centavos: row.valor_original_centavos === null
        ? null
        : Number(row.valor_original_centavos),
      valor_desconto_centavos: row.valor_desconto_centavos === null
        ? null
        : Number(row.valor_desconto_centavos),
      valor_final_centavos: row.valor_final_centavos === null
        ? null
        : Number(row.valor_final_centavos),
    });
  }

  private async reservarUsoCupom(
    client: PoolClient,
    cupom_id: string | null | undefined,
    evento_id: string,
    referencia_tipo: "INSCRICAO" | "FILA_ESPERA",
    referencia_id: string,
    reservadoEm: Date,
  ): Promise<"CUPOM_INVALIDO" | "CUPOM_SEM_USOS" | null> {
    if (!cupom_id) return null;

    const cupom = await client.query<{ limite_usos: number }>(
      `SELECT limite_usos FROM cupons
       WHERE id = $1 AND evento_id = $2 AND ativo
         AND (expira_em IS NULL OR expira_em > $3)
       FOR UPDATE`,
      [cupom_id, evento_id, reservadoEm],
    );
    if (!cupom.rows[0]) return "CUPOM_INVALIDO";

    const usos = await client.query<{ quantidade: string }>(
      `SELECT COUNT(*)::text AS quantidade FROM cupom_usos
       WHERE cupom_id = $1 AND estado IN ('RESERVADO', 'CONFIRMADO')`,
      [cupom_id],
    );
    if (Number(usos.rows[0]?.quantidade ?? 0) >= cupom.rows[0].limite_usos) {
      return "CUPOM_SEM_USOS";
    }

    await client.query(
      `INSERT INTO cupom_usos (
         id, cupom_id, referencia_tipo, referencia_id, estado, criado_em
       ) VALUES ($1, $2, $3, $4, 'RESERVADO', clock_timestamp())`,
      [crypto.randomUUID(), cupom_id, referencia_tipo, referencia_id],
    );
    return null;
  }

  private precoDaEntrada(entrada: FilaEsperaRow): PrecoInscricao | undefined {
    if (
      entrada.valor_original_centavos === null
      || entrada.valor_desconto_centavos === null
      || entrada.valor_final_centavos === null
    ) {
      return undefined;
    }

    return {
      cupom_id: entrada.cupom_id,
      valor_original_centavos: Number(entrada.valor_original_centavos),
      valor_desconto_centavos: Number(entrada.valor_desconto_centavos),
      valor_final_centavos: Number(entrada.valor_final_centavos),
    };
  }
}
