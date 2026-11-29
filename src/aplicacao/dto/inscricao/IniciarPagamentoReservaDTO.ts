import { EstadoInscricao } from "../../../dominio/entidades/Inscricao";
import { CriarPagamentoOutputDTO } from "./CriarPagamentoDTO";

export type IniciarPagamentoReservaInputDTO = {
  inscricao_id: string;
};

export type IniciarPagamentoReservaOutputDTO = {
  inscricao_estado: EstadoInscricao;
  pagamento: CriarPagamentoOutputDTO | null;
};
