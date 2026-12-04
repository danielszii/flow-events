import { Cupom } from "../entidades/Cupom";

export type TipoReferenciaCupom = "INSCRICAO" | "FILA_ESPERA";

export interface CupomRepositorio {
  buscarPorEventoECodigo(evento_id: string, codigo: string): Promise<Cupom | null>;
  salvar(cupom: Cupom): Promise<void>;
  reservarUso(
    cupom_id: string,
    tipo: TipoReferenciaCupom,
    referencia_id: string,
  ): Promise<boolean>;
  transferirUsoParaInscricao(fila_espera_id: string, inscricao_id: string): Promise<boolean>;
  liberarUso(tipo: TipoReferenciaCupom, referencia_id: string): Promise<void>;
  confirmarUso(inscricao_id: string): Promise<void>;
}
