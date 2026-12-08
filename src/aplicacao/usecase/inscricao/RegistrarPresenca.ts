import { EstadoInscricao, Inscricao } from "../../../dominio/entidades/Inscricao";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { PresencaDTO, QrCodeDTO } from "../../dto/inscricao/CredenciamentoDTO";
import { InscricaoNaoEncontradaError } from "../../erros/InscricaoNaoEncontradaError";
import { UseCase } from "../UseCase";

export class RegistrarPresenca implements UseCase<QrCodeDTO, PresencaDTO> {
  constructor(private readonly inscricoes: InscricaoRepositorio) { }

  public async execute(input: QrCodeDTO): Promise<PresencaDTO> {
    const salva = await this.inscricoes.buscarPorId(input.codigo);
    if (!salva) throw new InscricaoNaoEncontradaError(input.codigo);
    const inscricao = Inscricao.fromPersistence(salva.toPersistence());
    inscricao.registrarPresenca();
    await this.inscricoes.atualizar(inscricao, EstadoInscricao.CONFIRMADA);
    return { inscricao_id: inscricao.id, estado: inscricao.estado };
  }
}
