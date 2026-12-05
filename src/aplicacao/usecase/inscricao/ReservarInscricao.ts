import { EstadoEvento } from "../../../dominio/entidades/Evento";
import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { PromotorFilaEspera } from "./PromoverFilaEspera";
import { FilaEsperaRepositorio } from "../../../dominio/repositorios/FilaEsperaRepositorio";
import { LoteRepositorio } from "../../../dominio/repositorios/LoteRepositorio";
import { UsuarioRepositorio } from "../../../dominio/repositorios/UsuarioRepositorio";
import { ReservaInscricaoError } from "../../erros/ReservaInscricaoError";
import {
  ReservarInscricaoInputDTO,
  ReservarInscricaoOutputDTO,
} from "../../dto/inscricao/ReservarInscricaoDTO";
import { UseCase } from "../UseCase";
import { CupomRepositorio } from "../../../dominio/repositorios/CupomRepositorio";
import { PrecoInscricao } from "../../../dominio/entidades/Inscricao";

export class ReservarInscricao implements UseCase<ReservarInscricaoInputDTO, ReservarInscricaoOutputDTO> {
  constructor(
    private readonly usuarioRepositorio: UsuarioRepositorio,
    private readonly eventoRepositorio: EventoRepositorio,
    private readonly loteRepositorio: LoteRepositorio,
    private readonly inscricaoRepositorio: InscricaoRepositorio,
    private readonly filaEsperaRepositorio: FilaEsperaRepositorio,
    private readonly promotorFilaEspera: PromotorFilaEspera,
    private readonly obterAgora: () => Date = () => new Date(),
    private readonly cupomRepositorio?: CupomRepositorio,
  ) { }

  public async execute(input: ReservarInscricaoInputDTO): Promise<ReservarInscricaoOutputDTO> {
    this.validarId(input.usuario_id, "ID do usuário");
    this.validarId(input.evento_id, "ID do evento");
    this.validarId(input.lote_id, "ID do lote");

    const usuarioId = input.usuario_id.trim();
    const eventoId = input.evento_id.trim();
    const loteId = input.lote_id.trim();

    const usuario = await this.usuarioRepositorio.buscarPorId(usuarioId);
    if (!usuario) {
      throw new ReservaInscricaoError(
        "USUARIO_NAO_ENCONTRADO",
        `Usuário com ID ${usuarioId} não encontrado`,
      );
    }

    const evento = await this.eventoRepositorio.buscarPorId(eventoId);
    if (!evento) {
      throw new ReservaInscricaoError(
        "EVENTO_NAO_ENCONTRADO",
        `Evento com ID ${eventoId} não encontrado`,
      );
    }
    if (evento.estado !== EstadoEvento.PUBLICADO) {
      throw new ReservaInscricaoError(
        "EVENTO_NAO_PUBLICADO",
        "O evento precisa estar publicado para receber inscrições",
      );
    }

    const lote = await this.loteRepositorio.buscarPorId(loteId);
    if (!lote) {
      throw new ReservaInscricaoError(
        "LOTE_NAO_ENCONTRADO",
        `Lote com ID ${loteId} não encontrado`,
      );
    }
    if (lote.evento_id !== evento.id) {
      throw new ReservaInscricaoError(
        "LOTE_NAO_PERTENCE_AO_EVENTO",
        "O lote não pertence ao evento informado",
      );
    }

    const agora = this.obterAgora();
    if (Number.isNaN(agora.getTime())) {
      throw new Error("Relógio retornou uma data inválida");
    }
    if (!lote.vendasAbertasEm(agora)) {
      throw new ReservaInscricaoError(
        "VENDAS_FECHADAS",
        "O lote não está em período de vendas",
      );
    }

    const precoOriginalCentavos = Math.round(lote.preco * 100);
    if (!Number.isSafeInteger(precoOriginalCentavos) || precoOriginalCentavos < 0) {
      throw new Error(`Preço inválido para criar inscrição do lote ${lote.id}`);
    }

    let cupomId: string | null = null;
    let percentualDesconto = 0;
    if (input.cupom_codigo !== undefined) {
      if (typeof input.cupom_codigo !== "string" || !input.cupom_codigo.trim()) {
        throw new ReservaInscricaoError("CUPOM_INVALIDO", "Código de cupom inválido");
      }
      if (!this.cupomRepositorio) {
        throw new Error("Repositório de cupons não foi configurado");
      }
      const cupom = await this.cupomRepositorio.buscarPorEventoECodigo(
        evento.id,
        input.cupom_codigo,
      );
      if (!cupom) {
        throw new ReservaInscricaoError(
          "CUPOM_INVALIDO",
          "Cupom inválido para este evento",
        );
      }
      if (!cupom.podeAplicarEm(agora)) {
        throw new ReservaInscricaoError("CUPOM_INVALIDO", "Cupom inativo ou vencido");
      }
      cupomId = cupom.id;
      percentualDesconto = cupom.percentual_desconto;
    }

    const valorDescontoCentavos = Math.round(
      precoOriginalCentavos * percentualDesconto / 100,
    );
    const preco: PrecoInscricao = {
      cupom_id: cupomId,
      valor_original_centavos: precoOriginalCentavos,
      valor_desconto_centavos: valorDescontoCentavos,
      valor_final_centavos: precoOriginalCentavos - valorDescontoCentavos,
    };

    const [inscricoesDoLote, inscricoesDoCpf] = await Promise.all([
      this.inscricaoRepositorio.listarPorLote(lote.id),
      this.inscricaoRepositorio.listarPorCpfEEvento(usuario.cpf, evento.id),
    ]);

    let vagasOcupadas = inscricoesDoLote.filter((inscricao) => inscricao.ocupaVagaEm(agora)).length;
    const inscricoesAtivasDoCpf = inscricoesDoCpf.filter((inscricao) => inscricao.ocupaVagaEm(agora)).length;
    if (inscricoesAtivasDoCpf >= evento.limite_ingressos_cpf) {
      throw new ReservaInscricaoError(
        "LIMITE_CPF_EXCEDIDO",
        "O limite de ingressos por CPF para este evento foi atingido",
      );
    }

    while (vagasOcupadas < lote.quantidade_total) {
      const entradasNaFila = await this.filaEsperaRepositorio.listarPorLoteEmOrdemDeEntrada(lote.id);
      if (entradasNaFila.length === 0) {
        break;
      }

      const promovida = await this.promotorFilaEspera.execute({ lote_id: lote.id });
      if (!promovida) {
        break;
      }

      vagasOcupadas += 1;
      if (promovida.usuario_id === usuario.id) {
        return {
          tipo: "RESERVA",
          id: promovida.id,
          estado: promovida.estado,
          expira_em: promovida.expira_em,
          valor_original_centavos: promovida.valor_original_centavos
            ?? precoOriginalCentavos,
          valor_desconto_centavos: promovida.valor_desconto_centavos ?? 0,
          valor_final_centavos: promovida.valor_final_centavos ?? precoOriginalCentavos,
        };
      }
    }

    const resultado = await this.filaEsperaRepositorio.reservarAtomica({
      usuario_id: usuario.id,
      evento_id: evento.id,
      lote_id: lote.id,
      cpf: usuario.cpf,
      quantidade_total: lote.quantidade_total,
      limite_ingressos_cpf: evento.limite_ingressos_cpf,
      reservado_em: agora,
      preco,
    });

    if (resultado.tipo === "JA_NA_FILA") {
      throw new ReservaInscricaoError(
        "JA_NA_FILA",
        "Usuário já está na fila de espera deste lote",
      );
    }
    if (resultado.tipo === "LIMITE_CPF_EXCEDIDO") {
      throw new ReservaInscricaoError(
        "LIMITE_CPF_EXCEDIDO",
        "O limite de ingressos por CPF para este evento foi atingido",
      );
    }
    if (resultado.tipo === "CUPOM_INVALIDO") {
      throw new ReservaInscricaoError("CUPOM_INVALIDO", "Cupom inativo ou vencido");
    }
    if (resultado.tipo === "CUPOM_SEM_USOS") {
      throw new ReservaInscricaoError(
        "CUPOM_SEM_USOS",
        "O limite de usos deste cupom foi atingido",
      );
    }
    if (resultado.tipo === "FILA_ESPERA") {
      return {
        tipo: "FILA_ESPERA",
        id: resultado.entrada.id,
        estado: "AGUARDANDO",
        criado_em: resultado.entrada.criado_em,
        valor_original_centavos: resultado.entrada.valor_original_centavos
          ?? precoOriginalCentavos,
        valor_desconto_centavos: resultado.entrada.valor_desconto_centavos ?? 0,
        valor_final_centavos: resultado.entrada.valor_final_centavos
          ?? preco.valor_final_centavos,
      };
    }

    return {
      tipo: "RESERVA",
      id: resultado.inscricao.id,
      estado: resultado.inscricao.estado,
      expira_em: resultado.inscricao.expira_em,
      valor_original_centavos: resultado.inscricao.valor_original_centavos
        ?? precoOriginalCentavos,
      valor_desconto_centavos: resultado.inscricao.valor_desconto_centavos ?? 0,
      valor_final_centavos: resultado.inscricao.valor_final_centavos
        ?? preco.valor_final_centavos,
    };
  }

  private validarId(id: string, campo: string): void {
    if (typeof id !== "string" || !id.trim()) {
      throw new Error(`${campo} é obrigatório`);
    }
  }
}
