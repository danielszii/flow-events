import { EstadoInscricao } from "../../../dominio/entidades/Inscricao";
import {
  ParticipacaoSubsessao,
  ParticipacaoSubsessaoProps,
} from "../../../dominio/entidades/ParticipacaoSubsessao";
import {
  InscricaoSubsessaoResultado,
  ParticipacaoSubsessaoRepositorio,
} from "../../../dominio/repositorios/ParticipacaoSubsessaoRepositorio";
import { conexaoPostgres } from "./PostgresConexao";

type ParticipacaoSubsessaoRow = Omit<ParticipacaoSubsessaoProps, "inscrito_em"> & {
  inscrito_em: Date | string;
};

export class ParticipacaoSubsessaoRepositorioPostgres implements ParticipacaoSubsessaoRepositorio {
  public async inscreverAtomica(
    participacao: ParticipacaoSubsessao,
  ): Promise<InscricaoSubsessaoResultado> {
    const client = await conexaoPostgres.connect();
    try {
      await client.query("BEGIN");

      const usuario = await client.query(
        "SELECT id FROM usuarios WHERE id = $1 FOR UPDATE",
        [participacao.usuario_id],
      );
      if (!usuario.rows[0]) {
        await client.query("COMMIT");
        return "USUARIO_NAO_ENCONTRADO";
      }

      const subsessao = await client.query<{
        data_hora_inicio: Date | string;
        data_hora_fim: Date | string;
      }>(
        `SELECT data_hora_inicio, data_hora_fim
         FROM sub_sessoes
         WHERE id = $1 AND evento_id = $2
         FOR SHARE`,
        [participacao.subsessao_id, participacao.evento_id],
      );
      if (!subsessao.rows[0]) {
        await client.query("COMMIT");
        return "SUBSESSAO_NAO_ENCONTRADA";
      }

      const inscricaoConfirmada = await client.query(
        `SELECT id FROM inscricoes
         WHERE usuario_id = $1 AND evento_id = $2 AND estado = $3
         LIMIT 1
         FOR SHARE`,
        [
          participacao.usuario_id,
          participacao.evento_id,
          EstadoInscricao.CONFIRMADA,
        ],
      );
      if (!inscricaoConfirmada.rows[0]) {
        await client.query("COMMIT");
        return "INSCRICAO_EVENTO_NAO_CONFIRMADA";
      }

      const existente = await client.query(
        `SELECT id FROM participacoes_subsessoes
         WHERE usuario_id = $1 AND subsessao_id = $2`,
        [participacao.usuario_id, participacao.subsessao_id],
      );
      if (existente.rows[0]) {
        await client.query("COMMIT");
        return "JA_INSCRITO";
      }

      const conflito = await client.query(
        `SELECT p.id
         FROM participacoes_subsessoes p
         INNER JOIN sub_sessoes s ON s.id = p.subsessao_id
         WHERE p.usuario_id = $1
           AND p.subsessao_id <> $2
           AND s.data_hora_inicio < $3
           AND s.data_hora_fim > $4
         LIMIT 1`,
        [
          participacao.usuario_id,
          participacao.subsessao_id,
          subsessao.rows[0].data_hora_fim,
          subsessao.rows[0].data_hora_inicio,
        ],
      );
      if (conflito.rows[0]) {
        await client.query("COMMIT");
        return "CONFLITO_HORARIO";
      }

      await client.query(
        `INSERT INTO participacoes_subsessoes (
          id, usuario_id, evento_id, subsessao_id, inscrito_em
        ) VALUES ($1, $2, $3, $4, $5)`,
        [
          participacao.id,
          participacao.usuario_id,
          participacao.evento_id,
          participacao.subsessao_id,
          participacao.inscrito_em,
        ],
      );
      await client.query("COMMIT");
      return "REGISTRADA";
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async listarPorUsuario(usuario_id: string): Promise<ParticipacaoSubsessao[]> {
    const resultado = await conexaoPostgres.query<ParticipacaoSubsessaoRow>(
      `SELECT id, usuario_id, evento_id, subsessao_id, inscrito_em
       FROM participacoes_subsessoes
       WHERE usuario_id = $1
       ORDER BY inscrito_em ASC, id ASC`,
      [usuario_id],
    );
    return resultado.rows.map((row) => ParticipacaoSubsessao.fromPersistence({
      id: row.id,
      usuario_id: row.usuario_id,
      evento_id: row.evento_id,
      subsessao_id: row.subsessao_id,
      inscrito_em: new Date(row.inscrito_em).toISOString(),
    }));
  }
}
