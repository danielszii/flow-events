import { Subsessao, SubsessaoProps, TipoSubsessao } from "../../../dominio/entidades/Subsessao";
import { SubsessaoInvalidaError } from "../../../dominio/erros/SubsessaoInvalidaError";
import { lerDataHoraISO } from "../../../dominio/validacoes/DataHoraISO";
import { SubsessaoRepositorio } from "../../../dominio/repositorios/SubsessaoRepositorio";
import { conexaoPostgres } from "./PostgresConexao";

type SubsessaoRow = Omit<
  SubsessaoProps,
  "tipo" | "data_hora_inicio" | "data_hora_fim" | "criado_em"
> & {
  tipo: string;
  data_hora_inicio: Date | string;
  data_hora_fim: Date | string;
  criado_em: Date | string;
};

export class SubsessaoRepositorioPostgres implements SubsessaoRepositorio {
  public async buscarPorId(id: string): Promise<Subsessao | null> {
    const resultado = await conexaoPostgres.query<SubsessaoRow>(
      `SELECT id, evento_id, titulo, descricao, tipo,
              data_hora_inicio, data_hora_fim, criado_em
       FROM sub_sessoes
       WHERE id = $1
       LIMIT 1`,
      [id],
    );
    return resultado.rows[0] ? this.toEntity(resultado.rows[0]) : null;
  }

  public async listarPorEvento(evento_id: string): Promise<Subsessao[]> {
    const resultado = await conexaoPostgres.query<SubsessaoRow>(
      `SELECT id, evento_id, titulo, descricao, tipo,
              data_hora_inicio, data_hora_fim, criado_em
       FROM sub_sessoes
       WHERE evento_id = $1
       ORDER BY data_hora_inicio ASC, id ASC`,
      [evento_id],
    );
    return resultado.rows.map((row) => this.toEntity(row));
  }

  public async salvar(subsessao: Subsessao): Promise<void> {
    const props = subsessao.toPersistence();
    const client = await conexaoPostgres.connect();
    try {
      await client.query("BEGIN");
      const evento = await client.query<{
        data_hora_inicio: Date | string;
        data_hora_fim: Date | string;
      }>(
        `SELECT data_hora_inicio, data_hora_fim
         FROM eventos WHERE id = $1 FOR UPDATE`,
        [props.evento_id],
      );
      if (!evento.rows[0]) {
        throw new Error(`Evento com ID ${props.evento_id} não encontrado ao salvar subsessão`);
      }

      const inicio = lerDataHoraISO(props.data_hora_inicio);
      const fim = lerDataHoraISO(props.data_hora_fim);
      const inicioEvento = new Date(evento.rows[0].data_hora_inicio).getTime();
      const fimEvento = new Date(evento.rows[0].data_hora_fim).getTime();
      if (
        inicio === null
        || fim === null
        || inicio < inicioEvento
        || fim > fimEvento
      ) {
        throw new SubsessaoInvalidaError(
          "A subsessão deve ocorrer dentro do período atual do evento",
        );
      }

      await client.query(
        `INSERT INTO sub_sessoes (
          id, evento_id, titulo, descricao, tipo,
          data_hora_inicio, data_hora_fim, criado_em
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          props.id,
          props.evento_id,
          props.titulo,
          props.descricao,
          props.tipo,
          props.data_hora_inicio,
          props.data_hora_fim,
          props.criado_em,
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

  private toEntity(row: SubsessaoRow): Subsessao {
    if (row.tipo !== TipoSubsessao.PALESTRA && row.tipo !== TipoSubsessao.WORKSHOP) {
      throw new Error(`Tipo de subsessão inválido no banco: ${row.tipo}`);
    }

    return Subsessao.fromPersistence({
      id: row.id,
      evento_id: row.evento_id,
      titulo: row.titulo,
      descricao: row.descricao,
      tipo: row.tipo,
      data_hora_inicio: new Date(row.data_hora_inicio).toISOString(),
      data_hora_fim: new Date(row.data_hora_fim).toISOString(),
      criado_em: new Date(row.criado_em).toISOString(),
    });
  }
}
