import { EventoRepositorio } from "../../../dominio/repositorios/EventoRepositorio";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { UsuarioRepositorio } from "../../../dominio/repositorios/UsuarioRepositorio";
import { CertificadoDTO, InscricaoIdDTO } from "../../dto/inscricao/CredenciamentoDTO";
import { InscricaoNaoEncontradaError } from "../../erros/InscricaoNaoEncontradaError";
import { UseCase } from "../UseCase";

export class ObterDadosCertificado implements UseCase<InscricaoIdDTO, CertificadoDTO> {
  constructor(
    private readonly inscricoes: InscricaoRepositorio,
    private readonly usuarios: UsuarioRepositorio,
    private readonly eventos: EventoRepositorio,
  ) { }

  public async execute(input: InscricaoIdDTO): Promise<CertificadoDTO> {
    const inscricao = await this.inscricoes.buscarPorId(input.inscricao_id);
    if (!inscricao) throw new InscricaoNaoEncontradaError(input.inscricao_id);
    inscricao.validarEmissaoCertificado();

    const [usuario, evento] = await Promise.all([
      this.usuarios.buscarPorId(inscricao.usuario_id),
      this.eventos.buscarPorId(inscricao.evento_id),
    ]);
    if (!usuario || !evento) throw new InscricaoNaoEncontradaError(inscricao.id);
    return { participante: usuario.nome, evento: evento.titulo };
  }
}
