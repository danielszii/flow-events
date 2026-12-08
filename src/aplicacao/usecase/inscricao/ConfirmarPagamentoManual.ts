import { EstadoInscricao, Inscricao } from "../../../dominio/entidades/Inscricao";
import { EstadoPagamento, Pagamento } from "../../../dominio/entidades/Pagamento";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { PagamentoRepositorio } from "../../../dominio/repositorios/PagamentoRepositorio";
import { ConfirmarPagamentoManualInputDTO, ConfirmarPagamentoManualOutputDTO } from "../../dto/inscricao/ConfirmarPagamentoManualDTO";
import { InscricaoNaoEncontradaError } from "../../erros/InscricaoNaoEncontradaError";
import { PagamentoNaoEncontradoError } from "../../erros/PagamentoNaoEncontradoError";
import { UseCase } from "../UseCase";

export class ConfirmarPagamentoManual implements UseCase<ConfirmarPagamentoManualInputDTO, ConfirmarPagamentoManualOutputDTO> {
  constructor(
    private readonly pagamentoRepositorio: PagamentoRepositorio,
    private readonly inscricaoRepositorio: InscricaoRepositorio,
    private readonly obterAgora: () => Date = () => new Date(),
  ) { }

  public async execute(input: ConfirmarPagamentoManualInputDTO): Promise<ConfirmarPagamentoManualOutputDTO> {
    const pagamento = await this.pagamentoRepositorio.buscarPorId(input.pagamento_id);
    if (!pagamento) {
      throw new PagamentoNaoEncontradoError(input.pagamento_id);
    }
    const inscricaoSalva = await this.inscricaoRepositorio.buscarPorId(pagamento.inscricao_id);
    if (!inscricaoSalva) {
      throw new InscricaoNaoEncontradaError(pagamento.inscricao_id);
    }
    const inscricao = Inscricao.fromPersistence(inscricaoSalva.toPersistence());
    if (pagamento.estado === EstadoPagamento.APROVADO && inscricao.estado === EstadoInscricao.CONFIRMADA) {
      return this.apresentar(pagamento, inscricao);
    }

    const agora = this.obterAgora();
    inscricao.confirmarPagamento(agora);
    pagamento.aprovar(agora);
    await this.pagamentoRepositorio.confirmarPagamentoAtomico(pagamento, inscricao);
    return this.apresentar(pagamento, inscricao);
  }

  private apresentar(pagamento: Pagamento, inscricao: Inscricao): ConfirmarPagamentoManualOutputDTO {
    return {
      pagamento_id: pagamento.id,
      pagamento_estado: pagamento.estado,
      inscricao_id: inscricao.id,
      inscricao_estado: inscricao.estado,
    };
  }
}
