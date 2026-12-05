import { EstadoEvento } from "../../../dominio/entidades/Evento";
import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { FilaEsperaRepositorio } from "../../../dominio/repositorios/FilaEsperaRepositorio";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { LoteRepositorio } from "../../../dominio/repositorios/LoteRepositorio";
import { UsuarioRepositorio } from "../../../dominio/repositorios/UsuarioRepositorio";
import {
  IniciarPagamentoReservaInputDTO,
  IniciarPagamentoReservaOutputDTO,
} from "../../dto/inscricao/IniciarPagamentoReservaDTO";
import {
  PromoverFilaEsperaInputDTO,
  PromoverFilaEsperaOutputDTO,
} from "../../dto/inscricao/PromoverFilaEsperaDTO";
import { UseCase } from "../UseCase";

export type PromotorFilaEspera = UseCase<PromoverFilaEsperaInputDTO, PromoverFilaEsperaOutputDTO>;

export class PromoverFilaEspera implements UseCase<PromoverFilaEsperaInputDTO, PromoverFilaEsperaOutputDTO> {
  constructor(
    private readonly inscricaoRepositorio: InscricaoRepositorio,
    private readonly filaEsperaRepositorio: FilaEsperaRepositorio,
    private readonly loteRepositorio: LoteRepositorio,
    private readonly usuarioRepositorio: UsuarioRepositorio,
    private readonly eventoRepositorio: EventoRepositorio,
    private readonly pagamentoReserva: UseCase<IniciarPagamentoReservaInputDTO, IniciarPagamentoReservaOutputDTO>,
    private readonly obterAgora: () => Date = () => new Date(),
    private readonly aoFalharPagamento: (id: string, erro: unknown) => void = () => {},
  ) {}

  public async execute(input: PromoverFilaEsperaInputDTO): Promise<PromoverFilaEsperaOutputDTO> {
    if (typeof input.lote_id !== "string" || !input.lote_id.trim()) {
      throw new Error("ID do lote é obrigatório");
    }

    const agora = this.obterAgora();
    if (Number.isNaN(agora.getTime())) {
      throw new Error("Relógio retornou uma data inválida");
    }

    const loteId = input.lote_id.trim();
    const entradas = await this.filaEsperaRepositorio.listarPorLoteEmOrdemDeEntrada(loteId);
    if (entradas.length === 0) {
      return null;
    }

    const lote = await this.loteRepositorio.buscarPorId(loteId);
    if (!lote) {
      throw new Error(`Lote com ID ${loteId} não encontrado ao promover fila`);
    }
    if (!lote.vendasAbertasEm(agora)) {
      return null;
    }

    const inscricoesDoLote = await this.inscricaoRepositorio.listarPorLote(lote.id);
    const vagasOcupadas = inscricoesDoLote.filter((inscricao) => inscricao.ocupaVagaEm(agora)).length;
    if (vagasOcupadas >= lote.quantidade_total) {
      return null;
    }

    const evento = await this.eventoRepositorio.buscarPorId(lote.evento_id);
    if (!evento) {
      throw new Error(`Evento com ID ${lote.evento_id} não encontrado ao promover fila`);
    }
    if (evento.estado !== EstadoEvento.PUBLICADO) {
      return null;
    }

    const entrada = entradas[0];
    if (entrada.evento_id !== evento.id) {
      throw new Error(`Entrada ${entrada.id} da fila não corresponde ao evento do lote`);
    }

    const usuario = await this.usuarioRepositorio.buscarPorId(entrada.usuario_id);
    if (!usuario) {
      throw new Error(`Usuário com ID ${entrada.usuario_id} não encontrado ao promover fila`);
    }

    const inscricoesDoCpf = await this.inscricaoRepositorio.listarPorCpfEEvento(
      usuario.cpf,
      evento.id,
    );
    const ingressosAtivosDoCpf = inscricoesDoCpf
      .filter((inscricao) => inscricao.ocupaVagaEm(agora)).length;
    if (ingressosAtivosDoCpf >= evento.limite_ingressos_cpf) {
      return null;
    }

    const inscricaoPromovida = await this.filaEsperaRepositorio.promoverAtomica({
      entrada_id: entrada.id,
      usuario_id: usuario.id,
      evento_id: evento.id,
      lote_id: lote.id,
      cpf: usuario.cpf,
      quantidade_total: lote.quantidade_total,
      limite_ingressos_cpf: evento.limite_ingressos_cpf,
      reservado_em: agora,
    });
    if (!inscricaoPromovida) {
      return null;
    }

    try {
      await this.pagamentoReserva.execute({ inscricao_id: inscricaoPromovida.id });
      return await this.inscricaoRepositorio.buscarPorId(inscricaoPromovida.id)
        ?? inscricaoPromovida;
    } catch (erro) {
      this.aoFalharPagamento(inscricaoPromovida.id, erro);
      return inscricaoPromovida;
    }
  }
}
