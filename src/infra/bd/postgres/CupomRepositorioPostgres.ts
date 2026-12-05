import { Cupom, CupomProps } from "../../../dominio/entidades/Cupom";
import {
  CupomRepositorio,
  TipoReferenciaCupom,
} from "../../../dominio/repositorios/CupomRepositorio";
import { CupomDuplicadoError } from "../../../dominio/erros/CupomDuplicadoError";
import { conexaoPostgres } from "./PostgresConexao";

type CupomRow = Omit<CupomProps, "criado_em" | "expira_em"> & { criado_em: Date | string; expira_em: Date | string | null };

export class CupomRepositorioPostgres implements CupomRepositorio {
  public async buscarPorEventoECodigo(evento_id: string, codigo: string): Promise<Cupom | null> {
    const resultado = await conexaoPostgres.query<CupomRow>(
      `SELECT id, evento_id, codigo, percentual_desconto, limite_usos, criado_em, expira_em, ativo
       FROM cupons
       WHERE evento_id = $1 AND codigo = $2
       LIMIT 1`,
      [evento_id, codigo.trim().toUpperCase()],
    );
    return resultado.rows[0] ? this.toEntity(resultado.rows[0]) : null;
  }

  public async salvar(cupom: Cupom): Promise<void> {
    const props = cupom.toPersistence();
    try {
      await conexaoPostgres.query(
        `INSERT INTO cupons (
          id, evento_id, codigo, percentual_desconto, limite_usos, criado_em, expira_em, ativo
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          props.id,
          props.evento_id,
          props.codigo,
          props.percentual_desconto,
          props.limite_usos,
          props.criado_em,
          props.expira_em,
          props.ativo,
        ],
      );
    } catch (error) {
      if (
        typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "23505"
      ) {
        throw new CupomDuplicadoError(props.codigo);
      }
      throw error;
    }
  }

  public async reservarUso(
    cupom_id: string,
    tipo: TipoReferenciaCupom,
    referencia_id: string,
  ): Promise<boolean> {
    const client = await conexaoPostgres.connect();
    try {
      await client.query("BEGIN");
      const cupom = await client.query<{ limite_usos: number }>(
        "SELECT limite_usos FROM cupons WHERE id = $1 FOR UPDATE",
        [cupom_id],
      );
      if (!cupom.rows[0]) {
        await client.query("ROLLBACK");
        return false;
      }
      const usos = await client.query<{ quantidade: string }>(
        `SELECT COUNT(*)::text AS quantidade FROM cupom_usos
         WHERE cupom_id = $1 AND estado IN ('RESERVADO', 'CONFIRMADO')`,
        [cupom_id],
      );
      if (Number(usos.rows[0]?.quantidade ?? 0) >= cupom.rows[0].limite_usos) {
        await client.query("ROLLBACK");
        return false;
      }
      await client.query(
        `INSERT INTO cupom_usos (
          id, cupom_id, referencia_tipo, referencia_id, estado, criado_em
        ) VALUES ($1, $2, $3, $4, 'RESERVADO', clock_timestamp())`,
        [crypto.randomUUID(), cupom_id, tipo, referencia_id],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  public async liberarUso(tipo: TipoReferenciaCupom, referencia_id: string): Promise<void> {
    await conexaoPostgres.query(
      `UPDATE cupom_usos SET estado = 'LIBERADO'
       WHERE referencia_tipo = $1 AND referencia_id = $2 AND estado = 'RESERVADO'`,
      [tipo, referencia_id],
    );
  }

  public async transferirUsoParaInscricao(
    fila_espera_id: string,
    inscricao_id: string,
  ): Promise<boolean> {
    const resultado = await conexaoPostgres.query(
      `UPDATE cupom_usos
       SET referencia_tipo = 'INSCRICAO', referencia_id = $1
       WHERE referencia_tipo = 'FILA_ESPERA' AND referencia_id = $2 AND estado = 'RESERVADO'`,
      [inscricao_id, fila_espera_id],
    );
    return (resultado.rowCount ?? 0) === 1;
  }

  public async confirmarUso(inscricao_id: string): Promise<void> {
    const resultado = await conexaoPostgres.query(
      `UPDATE cupom_usos SET estado = 'CONFIRMADO'
       WHERE referencia_tipo = 'INSCRICAO' AND referencia_id = $1 AND estado = 'RESERVADO'`,
      [inscricao_id],
    );
    if ((resultado.rowCount ?? 0) !== 1) {
      throw new Error(`Uso do cupom da inscrição ${inscricao_id} não foi encontrado`);
    }
  }

  private toEntity(row: CupomRow): Cupom {
    return Cupom.fromPersistence({
      id: row.id,
      evento_id: row.evento_id,
      codigo: row.codigo,
      percentual_desconto: row.percentual_desconto,
      limite_usos: row.limite_usos,
      expira_em: row.expira_em === null ? null : new Date(row.expira_em).toISOString(),
      ativo: row.ativo,
      criado_em: new Date(row.criado_em).toISOString(),
    });
  }
}
