import { Cupom, CupomProps } from "../../../dominio/entidades/Cupom";
import {
  CupomRepositorio,
  TipoReferenciaCupom,
} from "../../../dominio/repositorios/CupomRepositorio";
import { CupomDuplicadoError } from "../../../dominio/erros/CupomDuplicadoError";

type CupomUso = {
  cupom_id: string;
  tipo: TipoReferenciaCupom;
  referencia_id: string;
  estado: "RESERVADO" | "CONFIRMADO" | "LIBERADO";
}

export class CupomRepositorioMemoria implements CupomRepositorio {
  private readonly cupons = new Map<string, CupomProps>();
  private readonly usos = new Map<string, CupomUso>();

  public async buscarPorEventoECodigo(evento_id: string, codigo: string): Promise<Cupom | null> {
    const normalizado = codigo.trim().toUpperCase();
    const cupom = [...this.cupons.values()].find((item) => (
      item.evento_id === evento_id && item.codigo === normalizado
    ));
    return cupom ? Cupom.fromPersistence({ ...cupom }) : null;
  }

  public async salvar(cupom: Cupom): Promise<void> {
    const props = cupom.toPersistence();
    if ([...this.cupons.values()].some((item) => (
      item.evento_id === props.evento_id && item.codigo === props.codigo
    ))) {
      throw new CupomDuplicadoError(props.codigo);
    }
    this.cupons.set(props.id, props);
  }

  public async reservarUso(
    cupom_id: string,
    tipo: TipoReferenciaCupom,
    referencia_id: string,
  ): Promise<boolean> {
    const cupom = this.cupons.get(cupom_id);
    if (!cupom) return false;

    const ativos = [...this.usos.values()].filter((uso) => (
      uso.cupom_id === cupom_id
      && (uso.estado === "RESERVADO" || uso.estado === "CONFIRMADO")
    )).length;
    if (ativos >= cupom.limite_usos) return false;
    if ([...this.usos.values()].some((uso) => uso.referencia_id === referencia_id)) {
      return false;
    }

    this.usos.set(crypto.randomUUID(), {
      cupom_id,
      tipo,
      referencia_id,
      estado: "RESERVADO",
    });
    return true;
  }

  public async liberarUso(tipo: TipoReferenciaCupom, referencia_id: string): Promise<void> {
    const uso = [...this.usos.values()].find((item) => (
      item.tipo === tipo && item.referencia_id === referencia_id && item.estado === "RESERVADO"
    ));
    if (uso) uso.estado = "LIBERADO";
  }

  public async transferirUsoParaInscricao(
    fila_espera_id: string,
    inscricao_id: string,
  ): Promise<boolean> {
    const uso = [...this.usos.values()].find((item) => (
      item.tipo === "FILA_ESPERA"
      && item.referencia_id === fila_espera_id
      && item.estado === "RESERVADO"
    ));
    if (!uso) return false;
    uso.tipo = "INSCRICAO";
    uso.referencia_id = inscricao_id;
    return true;
  }

  public async confirmarUso(inscricao_id: string): Promise<void> {
    const uso = [...this.usos.values()].find((item) => (
      item.tipo === "INSCRICAO"
      && item.referencia_id === inscricao_id
      && item.estado === "RESERVADO"
    ));
    if (!uso) {
      throw new Error(`Uso do cupom da inscrição ${inscricao_id} não foi encontrado`);
    }
    uso.estado = "CONFIRMADO";
  }
}
