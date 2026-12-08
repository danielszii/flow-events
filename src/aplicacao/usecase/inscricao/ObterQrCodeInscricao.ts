import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { InscricaoIdDTO, QrCodeDTO } from "../../dto/inscricao/CredenciamentoDTO";
import { InscricaoNaoEncontradaError } from "../../erros/InscricaoNaoEncontradaError";
import { UseCase } from "../UseCase";

export class ObterQrCodeInscricao implements UseCase<InscricaoIdDTO, QrCodeDTO> {
  constructor(private readonly inscricoes: InscricaoRepositorio) { }

  public async execute(input: InscricaoIdDTO): Promise<QrCodeDTO> {
    const inscricao = await this.inscricoes.buscarPorId(input.inscricao_id);
    if (!inscricao) throw new InscricaoNaoEncontradaError(input.inscricao_id);
    return { codigo: inscricao.codigoCredenciamento() };
  }
}
