import { EstadoInscricao } from "../../../dominio/entidades/Inscricao";
import { InscricaoInvalidaError } from "../../../dominio/erros/InscricaoInvalidaError";
import { InscricaoNaoEncontradaError } from "../../erros/InscricaoNaoEncontradaError";
import { CriarPagamentoInputDTO, CriarPagamentoOutputDTO } from "../../dto/inscricao/CriarPagamentoDTO";
import { ConfirmarInscricaoInputDTO, ConfirmarInscricaoOutputDTO } from "../../dto/inscricao/ConfirmarInscricaoDTO";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { LoteRepositorio } from "../../../dominio/repositorios/LoteRepositorio";
import {
  IniciarPagamentoReservaInputDTO,
  IniciarPagamentoReservaOutputDTO,
} from "../../dto/inscricao/IniciarPagamentoReservaDTO";
import { UseCase } from "../UseCase";

export class IniciarPagamentoReserva implements UseCase<IniciarPagamentoReservaInputDTO, IniciarPagamentoReservaOutputDTO> {
  constructor(
    private readonly inscricaoRepositorio: InscricaoRepositorio,
    private readonly loteRepositorio: LoteRepositorio,
    private readonly criarPagamento: UseCase<CriarPagamentoInputDTO, CriarPagamentoOutputDTO>,
    private readonly confirmarInscricao: UseCase<ConfirmarInscricaoInputDTO, ConfirmarInscricaoOutputDTO>,
  ) {}

  public async execute(
    input: IniciarPagamentoReservaInputDTO,
  ): Promise<IniciarPagamentoReservaOutputDTO> {
    if (typeof input.inscricao_id !== "string" || !input.inscricao_id.trim()) {
      throw new Error("ID da inscrição é obrigatório");
    }

    const inscricaoId = input.inscricao_id.trim();
    const inscricao = await this.inscricaoRepositorio.buscarPorId(inscricaoId);
    if (!inscricao) {
      throw new InscricaoNaoEncontradaError(inscricaoId);
    }
    if (inscricao.estado === EstadoInscricao.CANCELADA || inscricao.estado === EstadoInscricao.EXPIRADA) {
      throw new InscricaoInvalidaError("A inscrição cancelada ou expirada não pode iniciar pagamento");
    }

    const lote = await this.loteRepositorio.buscarPorId(inscricao.lote_id);
    if (!lote) {
      throw new Error(`Lote com ID ${inscricao.lote_id} não encontrado`);
    }

    const valorFinalCentavos = inscricao.valor_final_centavos ?? Math.round(lote.preco * 100);
    if (valorFinalCentavos === 0) {
      if (inscricao.estado === EstadoInscricao.PENDENTE) {
        await this.confirmarInscricao.execute({ id: inscricaoId });
        return { inscricao_estado: EstadoInscricao.CONFIRMADA, pagamento: null };
      }
      if (inscricao.estado === EstadoInscricao.CONFIRMADA) {
        return { inscricao_estado: inscricao.estado, pagamento: null };
      }

      throw new InscricaoInvalidaError(
        "Inscrição gratuita não pode ser confirmada no estado atual",
      );
    }

    const pagamento = await this.criarPagamento.execute({
      inscricao_id: inscricaoId,
      chave_idempotencia: `reserva-${inscricaoId}`,
    });
    return { inscricao_estado: inscricao.estado, pagamento };
  }
}
