import {
  IniciarPagamentoReservaInputDTO,
  IniciarPagamentoReservaOutputDTO,
} from "../dto/inscricao/IniciarPagamentoReservaDTO";

export interface PagamentoReserva {
  execute(input: IniciarPagamentoReservaInputDTO): Promise<IniciarPagamentoReservaOutputDTO>;
}
