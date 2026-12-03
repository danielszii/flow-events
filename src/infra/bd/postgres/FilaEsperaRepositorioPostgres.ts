import { FilaEspera, FilaEsperaProps } from "../../../dominio/entidades/FilaEspera";
import { FilaEsperaRepositorio } from "../../../dominio/repositorios/FilaEsperaRepositorio";
import { conexaoPostgres } from "./PostgresConexao";
import { Inscricao } from "../../../dominio/entidades/Inscricao";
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
};

export class FilaEsperaRepositorioPostgres implements FilaEsperaRepositorio {
  public async buscarPorUsuarioELote(usuario_id: string, lote_id: string): Promise<FilaEspera | null> {
    const result = await conexaoPostgres.query<FilaEsperaRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado, criado_em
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
      `SELECT id, usuario_id, evento_id, lote_id, estado, criado_em
       FROM fila_espera
       WHERE lote_id = $1
       ORDER BY criado_em ASC`,
      [lote_id]
    );

    return result.rows.map((row) => this.toEntity(row));
  }

  public async salvar(entrada: FilaEspera): Promise<void> {
    const props = entrada.toPersistence();

    await conexaoPostgres.query(
      `INSERT INTO fila_espera (
        id, usuario_id, evento_id, lote_id, estado, criado_em
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        props.id,
        props.usuario_id,
        props.evento_id,
        props.lote_id,
        "AGUARDANDO",
        props.criado_em,
      ]
    );
  }

  public async remover(id: string): Promise<void> {
    const result = await conexaoPostgres.query(
      "DELETE FROM fila_espera WHERE id = $1",
      [id]
    );

    if ((result.rowCount ?? 0) === 0) {
      throw new Error(`Entrada de fila ${id} não encontrada`);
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
          const entrada = FilaEspera.create(
            input.usuario_id,
            input.evento_id,
            input.lote_id,
            input.reservado_em,
          );
          await client.query(
            `INSERT INTO fila_espera (
               id, usuario_id, evento_id, lote_id, estado, criado_em
             ) VALUES ($1, $2, $3, $4, 'AGUARDANDO', $5)
             ON CONFLICT (usuario_id, lote_id) DO NOTHING`,
            [
              entrada.id,
              entrada.usuario_id,
              entrada.evento_id,
              entrada.lote_id,
              entrada.criado_em,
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
        );
        await client.query(
          `INSERT INTO inscricoes (
             id, usuario_id, evento_id, lote_id, estado,
             reservado_em, expira_em, confirmado_em, criado_em
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)`,
          [
            inscricao.id,
            inscricao.usuario_id,
            inscricao.evento_id,
            inscricao.lote_id,
            inscricao.estado,
            inscricao.reservado_em,
            inscricao.expira_em,
            inscricao.criado_em,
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
        `SELECT id, usuario_id, evento_id, lote_id, estado, criado_em
         FROM fila_espera
         WHERE id = $1 AND lote_id = $2
         LIMIT 1
         FOR UPDATE`,
        [input.entrada_id, input.lote_id],
      );
      if (entrada.rows.length === 0) {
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
      );
      await client.query(
        `INSERT INTO inscricoes (
           id, usuario_id, evento_id, lote_id, estado,
           reservado_em, expira_em, confirmado_em, criado_em
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, $8)`,
        [
          inscricao.id,
          inscricao.usuario_id,
          inscricao.evento_id,
          inscricao.lote_id,
          inscricao.estado,
          inscricao.reservado_em,
          inscricao.expira_em,
          inscricao.criado_em,
        ],
      );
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
    });
  }
}
