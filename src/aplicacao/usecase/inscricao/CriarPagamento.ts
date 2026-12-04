import { CriarPagamentoError } from "../../erros/CriarPagamentoError";
import {
  CriarPagamentoInputDTO,
  CriarPagamentoOutputDTO,
} from "../../dto/inscricao/CriarPagamentoDTO";
import { GatewayPagamento } from "../../portas/GatewayPagamento";
import { EstadoInscricao } from "../../../dominio/entidades/Inscricao";
import { Pagamento } from "../../../dominio/entidades/Pagamento";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { LoteRepositorio } from "../../../dominio/repositorios/LoteRepositorio";
import { PagamentoRepositorio } from "../../../dominio/repositorios/PagamentoRepositorio";
import { InscricaoNaoEncontradaError } from "../../erros/InscricaoNaoEncontradaError";
import { UseCase } from "../UseCase";

export class CriarPagamento implements UseCase<CriarPagamentoInputDTO, CriarPagamentoOutputDTO> {
  constructor(
    private readonly inscricaoRepositorio: InscricaoRepositorio,
    private readonly loteRepositorio: LoteRepositorio,
    private readonly pagamentoRepositorio: PagamentoRepositorio,
    private readonly gatewayPagamento: GatewayPagamento,
    private readonly obterAgora: () => Date = () => new Date(),
  ) {}

  public async execute(input: CriarPagamentoInputDTO): Promise<CriarPagamentoOutputDTO> {
    if (typeof input.inscricao_id !== "string" || !input.inscricao_id.trim()) {
      throw new Error("ID da inscrição é obrigatório");
    }
    if (typeof input.chave_idempotencia !== "string" || !input.chave_idempotencia.trim()) {
      throw new Error("Chave de idempotência é obrigatória");
    }

    const chaveIdempotencia = input.chave_idempotencia.trim();
    const pagamentoExistente = await this.pagamentoRepositorio
      .buscarPorChaveIdempotencia(chaveIdempotencia);
    if (pagamentoExistente) {
      if (pagamentoExistente.inscricao_id !== input.inscricao_id.trim()) {
        throw new CriarPagamentoError(
          "CHAVE_IDEMPOTENCIA_EM_USO",
          "A chave de idempotência já foi usada em outra inscrição",
        );
      }
      const inscricaoExistente = await this.inscricaoRepositorio
        .buscarPorId(pagamentoExistente.inscricao_id);
      if (!inscricaoExistente) {
        throw new InscricaoNaoEncontradaError(pagamentoExistente.inscricao_id);
      }
      return this.apresentar(pagamentoExistente, inscricaoExistente.expira_em);
    }

    const inscricaoId = input.inscricao_id.trim();
    const pagamentoPendente = await this.pagamentoRepositorio
      .buscarPendentePorInscricao(inscricaoId);
    if (pagamentoPendente) {
      const inscricaoPendente = await this.inscricaoRepositorio.buscarPorId(inscricaoId);
      if (!inscricaoPendente) {
        throw new InscricaoNaoEncontradaError(inscricaoId);
      }
      const agora = this.obterAgora();
      if (Number.isNaN(agora.getTime())) {
        throw new Error("Relógio retornou uma data inválida");
      }
      if (agora.getTime() >= new Date(inscricaoPendente.expira_em).getTime()) {
        throw new CriarPagamentoError(
          "RESERVA_EXPIRADA",
          "Não é possível iniciar pagamento para uma reserva expirada",
        );
      }
      return this.apresentar(pagamentoPendente, inscricaoPendente.expira_em);
    }

    const inscricao = await this.inscricaoRepositorio.buscarPorId(inscricaoId);
    if (!inscricao) {
      throw new InscricaoNaoEncontradaError(inscricaoId);
    }
    if (inscricao.estado !== EstadoInscricao.PENDENTE) {
      throw new CriarPagamentoError(
        "INSCRICAO_NAO_PENDENTE",
        "Só é possível criar pagamento para uma inscrição pendente",
      );
    }

    const agora = this.obterAgora();
    if (Number.isNaN(agora.getTime())) {
      throw new Error("Relógio retornou uma data inválida");
    }
    if (agora.getTime() >= new Date(inscricao.expira_em).getTime()) {
      throw new CriarPagamentoError(
        "RESERVA_EXPIRADA",
        "Não é possível iniciar pagamento para uma reserva expirada",
      );
    }

    const lote = await this.loteRepositorio.buscarPorId(inscricao.lote_id);
    if (!lote) {
      throw new CriarPagamentoError(
        "LOTE_NAO_ENCONTRADO",
        `Lote com ID ${inscricao.lote_id} não encontrado`,
      );
    }

    const valorCentavos = inscricao.valor_final_centavos ?? Math.round(lote.preco * 100);
    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0) {
      throw new Error(`Preço inválido para criar pagamento do lote ${lote.id}`);
    }

    const pagamento = Pagamento.create(
      inscricao.id,
      valorCentavos,
      chaveIdempotencia,
      "BRL",
      agora,
    );
    const cobranca = await this.gatewayPagamento.criarCobranca({
      referencia: pagamento.id,
      valor_centavos: pagamento.valor_centavos,
      moeda: pagamento.moeda,
      descricao: `Ingresso - ${lote.nome}`,
      expira_em: inscricao.expira_em,
      chave_idempotencia: pagamento.chave_idempotencia,
    });

    pagamento.associarCobranca(
      cobranca.provedor,
      cobranca.referencia_provedor,
      cobranca.url_pagamento,
      agora,
    );
    await this.pagamentoRepositorio.salvar(pagamento);

    return this.apresentar(pagamento, inscricao.expira_em);
  }

  private apresentar(pagamento: Pagamento, expiraEm: string): CriarPagamentoOutputDTO {
    return {
      id: pagamento.id,
      estado: pagamento.estado,
      valor_centavos: pagamento.valor_centavos,
      moeda: pagamento.moeda,
      referencia_provedor: pagamento.provedor_pagamento_id,
      url_pagamento: pagamento.url_pagamento,
      expira_em: expiraEm,
    };
  }
}
