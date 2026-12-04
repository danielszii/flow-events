import { InscricaoEstadoAlteradoError } from "../../../dominio/erros/InscricaoEstadoAlteradoError";
import { InscricaoInvalidaError } from "../../../dominio/erros/InscricaoInvalidaError";
import { EstadoInscricao, Inscricao, InscricaoProps } from "../../../dominio/entidades/Inscricao";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { Usuario } from "../../../dominio/entidades/Usuario";
import { conexaoPostgres } from "./PostgresConexao";

type InscricaoRow = {
  id: string;
  usuario_id: string;
  evento_id: string;
  lote_id: string;
  estado: string;
  reservado_em: Date | string;
  expira_em: Date | string;
  confirmado_em: Date | string | null;
  criado_em: Date | string;
  cupom_id: string | null;
  valor_original_centavos: string | number | null;
  valor_desconto_centavos: string | number | null;
  valor_final_centavos: string | number | null;
};

export class InscricaoRepositorioPostgres implements InscricaoRepositorio {
  public async buscarPorId(id: string): Promise<Inscricao | null> {
    const result = await conexaoPostgres.query<InscricaoRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado,
              reservado_em, expira_em, confirmado_em, criado_em,
              cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
       FROM inscricoes
       WHERE id = $1
       LIMIT 1`,
      [id]
    );

    const row = result.rows[0];
    return row ? this.toEntity(row) : null;
  }

  public async listarPorUsuario(usuario_id: string): Promise<Inscricao[]> {
    const result = await conexaoPostgres.query<InscricaoRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado,
              reservado_em, expira_em, confirmado_em, criado_em,
              cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
       FROM inscricoes
       WHERE usuario_id = $1
       ORDER BY criado_em DESC`,
      [usuario_id]
    );

    return result.rows.map((row) => this.toEntity(row));
  }

  public async listarPorCpfEEvento(cpf: string, evento_id: string): Promise<Inscricao[]> {
    const result = await conexaoPostgres.query<InscricaoRow>(
      `SELECT i.id, i.usuario_id, i.evento_id, i.lote_id, i.estado,
              i.reservado_em, i.expira_em, i.confirmado_em, i.criado_em,
              i.cupom_id, i.valor_original_centavos, i.valor_desconto_centavos,
              i.valor_final_centavos
       FROM inscricoes i
       INNER JOIN usuarios u ON u.id = i.usuario_id
       WHERE translate(u.cpf, '.- ', '') = $1 AND i.evento_id = $2`,
      [Usuario.normalizarCpf(cpf), evento_id]
    );

    return result.rows.map((row) => this.toEntity(row));
  }

  public async listarPorLote(lote_id: string): Promise<Inscricao[]> {
    const result = await conexaoPostgres.query<InscricaoRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado,
              reservado_em, expira_em, confirmado_em, criado_em,
              cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
       FROM inscricoes
       WHERE lote_id = $1`,
      [lote_id]
    );

    return result.rows.map((row) => this.toEntity(row));
  }

  public async listarPendentesExpiradas(ate: Date): Promise<Inscricao[]> {
    const result = await conexaoPostgres.query<InscricaoRow>(
      `SELECT id, usuario_id, evento_id, lote_id, estado,
              reservado_em, expira_em, confirmado_em, criado_em,
              cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
       FROM inscricoes
       WHERE estado = $1 AND expira_em <= $2`,
      [EstadoInscricao.PENDENTE, ate.toISOString()]
    );

    return result.rows.map((row) => this.toEntity(row));
  }

  public async salvar(inscricao: Inscricao): Promise<void> {
    const props = inscricao.toPersistence();

    await conexaoPostgres.query(
      `INSERT INTO inscricoes (
        id, usuario_id, evento_id, lote_id, estado,
        reservado_em, expira_em, confirmado_em, criado_em,
        cupom_id, valor_original_centavos, valor_desconto_centavos, valor_final_centavos
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        props.id,
        props.usuario_id,
        props.evento_id,
        props.lote_id,
        props.estado,
        props.reservado_em,
        props.expira_em,
        props.confirmado_em,
        props.criado_em,
        props.cupom_id ?? null,
        props.valor_original_centavos ?? null,
        props.valor_desconto_centavos ?? null,
        props.valor_final_centavos ?? null,
      ]
    );
  }

  public async atualizar(inscricao: Inscricao, estadoAnterior?: EstadoInscricao): Promise<void> {
    const props = inscricao.toPersistence();
    const transicaoPendente = estadoAnterior === EstadoInscricao.PENDENTE
      && (
        props.estado === EstadoInscricao.CONFIRMADA
        || props.estado === EstadoInscricao.CANCELADA
        || props.estado === EstadoInscricao.EXPIRADA
      );
    if (transicaoPendente) {
      const client = await conexaoPostgres.connect();
      try {
        await client.query("BEGIN");
        if (props.estado === EstadoInscricao.CONFIRMADA) {
          await client.query("SELECT id FROM lotes WHERE id = $1 FOR UPDATE", [props.lote_id]);
        }
        const resultado = await client.query(
          `UPDATE inscricoes SET estado = $1, confirmado_em = $2
           WHERE id = $3 AND estado = $4
             AND ($5::boolean = FALSE OR expira_em > clock_timestamp())`,
          [
            props.estado,
            props.confirmado_em,
            props.id,
            estadoAnterior,
            props.estado === EstadoInscricao.CONFIRMADA,
          ],
        );
        if (resultado.rowCount === 0) {
          if (props.estado === EstadoInscricao.CONFIRMADA) {
            throw new InscricaoInvalidaError(
              "A reserva mudou de estado ou expirou antes da confirmação",
            );
          }
          throw new InscricaoEstadoAlteradoError();
        }
        if (props.cupom_id) {
          const estadoUso = props.estado === EstadoInscricao.CONFIRMADA
            ? "CONFIRMADO"
            : "LIBERADO";
          const uso = await client.query(
            `UPDATE cupom_usos SET estado = $1
             WHERE referencia_tipo = 'INSCRICAO' AND referencia_id = $2
               AND cupom_id = $3 AND estado = 'RESERVADO'`,
            [estadoUso, props.id, props.cupom_id],
          );
          if (uso.rowCount !== 1) {
            throw new Error(`Uso do cupom da inscrição ${props.id} não foi encontrado`);
          }
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      return;
    }

    const resultado = await conexaoPostgres.query(
      `UPDATE inscricoes SET
        estado = $1, confirmado_em = $2
       WHERE id = $3 AND ($4::varchar IS NULL OR estado = $4)`,
      [props.estado, props.confirmado_em, props.id, estadoAnterior ?? null],
    );
    if (estadoAnterior !== undefined && resultado.rowCount === 0) {
      throw new InscricaoEstadoAlteradoError();
    }
  }

  private toEntity(row: InscricaoRow): Inscricao {
    return Inscricao.fromPersistence({
      id: row.id,
      usuario_id: row.usuario_id,
      evento_id: row.evento_id,
      lote_id: row.lote_id,
      estado: row.estado as EstadoInscricao,
      reservado_em: new Date(row.reservado_em).toISOString(),
      expira_em: new Date(row.expira_em).toISOString(),
      confirmado_em: row.confirmado_em ? new Date(row.confirmado_em).toISOString() : null,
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
}
