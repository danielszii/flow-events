import { Cupom } from "../../../dominio/entidades/Cupom";
import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { CupomRepositorio } from "../../../dominio/repositorios/CupomRepositorio";
import { EventoNaoEncontradoError } from "../../erros/EventoNaoEncontradoError";
import {
  CriarCupomInputDTO,
  CriarCupomOutputDTO,
} from "../../dto/evento/CriarCupomDTO";
import { UseCase } from "../UseCase";

export class CriarCupom implements UseCase<CriarCupomInputDTO, CriarCupomOutputDTO> {
  constructor(
    private readonly eventoRepositorio: EventoRepositorio,
    private readonly cupomRepositorio: CupomRepositorio,
  ) {}

  public async execute(input: CriarCupomInputDTO): Promise<CriarCupomOutputDTO> {
    if (typeof input.evento_id !== "string" || !input.evento_id.trim()) {
      throw new Error("ID do evento é obrigatório");
    }

    const eventoId = input.evento_id.trim();
    const evento = await this.eventoRepositorio.buscarPorId(eventoId);
    if (!evento) {
      throw new EventoNaoEncontradoError(eventoId);
    }

    const cupom = Cupom.create(
      eventoId,
      input.codigo,
      input.percentual_desconto,
      input.limite_usos,
      undefined,
      { expira_em: input.expira_em ?? evento.data_hora_fim, ativo: input.ativo },
    );
    await this.cupomRepositorio.salvar(cupom);
    const { expira_em, ativo } = cupom.toPersistence();

    return {
      id: cupom.id,
      evento_id: cupom.evento_id,
      codigo: cupom.codigo,
      percentual_desconto: cupom.percentual_desconto,
      limite_usos: cupom.limite_usos,
      expira_em,
      ativo,
    };
  }
}
