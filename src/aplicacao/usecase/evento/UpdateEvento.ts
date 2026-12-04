import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { UpdateEventoInputDTO, UpdateEventoOutputDTO } from "../../dto/evento/UpdateEventoDTO";
import { UseCase } from "../UseCase";
import { EventoNaoEncontradoError } from "../../erros/EventoNaoEncontradoError";
import { SubsessaoRepositorio } from "../../../dominio/repositorios/SubsessaoRepositorio";
import { EventoInvalidoError } from "../../../dominio/erros/EventoInvalidoError";

export class UpdateEvento implements UseCase<UpdateEventoInputDTO, UpdateEventoOutputDTO> {
  constructor(
    private readonly eventoRepositorio: EventoRepositorio,
    private readonly subsessaoRepositorio: SubsessaoRepositorio,
  ) { }

  public async execute(inputDto: UpdateEventoInputDTO): Promise<UpdateEventoOutputDTO> {
    const evento = await this.eventoRepositorio.buscarPorId(inputDto.id);
    if (!evento) {
      throw new EventoNaoEncontradoError(inputDto.id);
    }

    if (inputDto.titulo !== undefined) {
      evento.alterarTitulo(inputDto.titulo);
    }
    if (inputDto.descricao !== undefined) {
      evento.alterarDescricao(inputDto.descricao);
    }
    if (inputDto.data_hora_inicio !== undefined || inputDto.data_hora_fim !== undefined) {
      evento.alterarDatas(
        inputDto.data_hora_inicio === undefined ? evento.data_hora_inicio : inputDto.data_hora_inicio,
        inputDto.data_hora_fim === undefined ? evento.data_hora_fim : inputDto.data_hora_fim,
      );
    }
    if (inputDto.limite_ingressos_cpf !== undefined) {
      evento.alterarLimiteIngressos(inputDto.limite_ingressos_cpf);
    }

    const subsessoes = await this.subsessaoRepositorio.listarPorEvento(evento.id);
    const inicioEvento = Date.parse(evento.data_hora_inicio);
    const fimEvento = Date.parse(evento.data_hora_fim);
    if (subsessoes.some((subsessao) => (
      Date.parse(subsessao.data_hora_inicio) < inicioEvento
      || Date.parse(subsessao.data_hora_fim) > fimEvento
    ))) {
      throw new EventoInvalidoError(
        "O novo período do evento não pode excluir subsessões cadastradas",
      );
    }

    await this.eventoRepositorio.atualizar(evento);

    return {
      success: true,
      message: `Evento com ID ${inputDto.id} atualizado com sucesso`,
    };
  }
}
