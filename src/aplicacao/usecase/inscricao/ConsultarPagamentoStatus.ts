import {
  ConsultarPagamentoStatusInputDTO,
  ConsultarPagamentoStatusOutputDTO,
} from "../../dto/inscricao/ConsultarPagamentoStatusDTO";
import { PagamentoNaoEncontradoError } from "../../erros/PagamentoNaoEncontradoError";
import { EstadoPagamento } from "../../../dominio/entidades/Pagamento";
import { PagamentoRepositorio } from "../../../dominio/repositorios/PagamentoRepositorio";
import { UseCase } from "../UseCase";

export class ConsultarPagamentoStatus implements UseCase<
  ConsultarPagamentoStatusInputDTO,
  ConsultarPagamentoStatusOutputDTO
> {
  constructor(private readonly pagamentoRepositorio: PagamentoRepositorio) {}

  public async execute(
    input: ConsultarPagamentoStatusInputDTO,
  ): Promise<ConsultarPagamentoStatusOutputDTO> {
    if (typeof input.pagamento_id !== "string" || !input.pagamento_id.trim()) {
      throw new Error("ID do pagamento é obrigatório");
    }

    const pagamento = await this.pagamentoRepositorio.buscarPorId(input.pagamento_id.trim());
    if (!pagamento) {
      throw new PagamentoNaoEncontradoError(input.pagamento_id);
    }

    return {
      pagamento_id: pagamento.id,
      inscricao_id: pagamento.inscricao_id,
      estado: pagamento.estado,
      valor_centavos: pagamento.valor_centavos,
      moeda: pagamento.moeda,
      referencia_provedor: pagamento.provedor_pagamento_id,
      processado_em: pagamento.estado === EstadoPagamento.PENDENTE
        ? null
        : pagamento.atualizado_em,
    };
  }
}
