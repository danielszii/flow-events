import {
  ProcessarNotificacaoPagamentoInputDTO,
  ProcessarNotificacaoPagamentoOutputDTO,
} from "../../dto/inscricao/ProcessarNotificacaoPagamentoDTO";
import { ProcessarNotificacaoPagamentoError } from "../../erros/ProcessarNotificacaoPagamentoError";
import { EstadoInscricao, Inscricao } from "../../../dominio/entidades/Inscricao";
import { EstadoPagamento, Pagamento } from "../../../dominio/entidades/Pagamento";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { PagamentoRepositorio } from "../../../dominio/repositorios/PagamentoRepositorio";
import { UseCase } from "../UseCase";

export class ProcessarNotificacaoPagamento implements UseCase<
  ProcessarNotificacaoPagamentoInputDTO,
  ProcessarNotificacaoPagamentoOutputDTO
> {
  constructor(
    private readonly pagamentoRepositorio: PagamentoRepositorio,
    private readonly inscricaoRepositorio: InscricaoRepositorio,
  ) {}

  public async execute(
    input: ProcessarNotificacaoPagamentoInputDTO,
  ): Promise<ProcessarNotificacaoPagamentoOutputDTO> {
    if (!input.referencia_provedor.trim()) {
      throw new Error("Referência do pagamento no provedor é obrigatória");
    }

    const ocorridoEm = new Date(input.ocorrido_em);
    if (Number.isNaN(ocorridoEm.getTime())) {
      throw new Error("Data da notificação de pagamento inválida");
    }

    const pagamento = await this.pagamentoRepositorio.buscarPorReferenciaDoProvedor(
      "simulado",
      input.referencia_provedor,
    );
    if (!pagamento) {
      throw new ProcessarNotificacaoPagamentoError(
        "PAGAMENTO_NAO_ENCONTRADO",
        "Pagamento não encontrado para a referência recebida",
      );
    }

    const inscricaoCarregada = await this.inscricaoRepositorio.buscarPorId(pagamento.inscricao_id);
    if (!inscricaoCarregada) {
      throw new ProcessarNotificacaoPagamentoError(
        "INSCRICAO_NAO_ENCONTRADA",
        "A inscrição vinculada ao pagamento não foi encontrada",
      );
    }
    const inscricao = Inscricao.fromPersistence(inscricaoCarregada.toPersistence());

    if (
      input.status === "APROVADO"
      && pagamento.estado === EstadoPagamento.APROVADO
      && inscricao.estado === EstadoInscricao.CONFIRMADA
    ) {
      return this.apresentar(pagamento, inscricao);
    }
    if (
      input.status === "RECUSADO"
      && pagamento.estado === EstadoPagamento.RECUSADO
    ) {
      return this.apresentar(pagamento, inscricao);
    }
    if (pagamento.estado !== EstadoPagamento.PENDENTE) {
      throw new ProcessarNotificacaoPagamentoError(
        "NOTIFICACAO_CONFLITANTE",
        "A notificação não corresponde ao estado atual do pagamento",
      );
    }

    if (input.status === "APROVADO") {
      inscricao.confirmarPagamento(ocorridoEm);
      pagamento.aprovar(ocorridoEm);
      await this.pagamentoRepositorio.confirmarPagamentoAtomico(pagamento, inscricao);
    } else {
      pagamento.recusar(ocorridoEm);
      await this.pagamentoRepositorio.recusarPagamentoPendente(pagamento);
    }

    return this.apresentar(pagamento, inscricao);
  }

  private apresentar(
    pagamento: Pagamento,
    inscricao: Inscricao,
  ): ProcessarNotificacaoPagamentoOutputDTO {
    return {
      pagamento_id: pagamento.id,
      pagamento_estado: pagamento.estado,
      inscricao_id: inscricao.id,
      inscricao_estado: inscricao.estado,
    };
  }
}
