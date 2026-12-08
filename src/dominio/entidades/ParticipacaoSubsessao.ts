import { SubsessaoInvalidaError } from "../erros/SubsessaoInvalidaError";

export type ParticipacaoSubsessaoProps = {
  id: string;
  usuario_id: string;
  evento_id: string;
  subsessao_id: string;
  inscrito_em: string;
}

export class ParticipacaoSubsessao {
  private constructor(private readonly props: ParticipacaoSubsessaoProps) { }

  public static create(
    usuario_id: string,
    evento_id: string,
    subsessao_id: string,
    inscritoEm: Date = new Date(),
  ): ParticipacaoSubsessao {
    if (typeof usuario_id !== "string" || !usuario_id.trim()) {
      throw new SubsessaoInvalidaError("ID do participante é obrigatório");
    }
    if (typeof evento_id !== "string" || !evento_id.trim()) {
      throw new SubsessaoInvalidaError("ID do evento é obrigatório");
    }
    if (typeof subsessao_id !== "string" || !subsessao_id.trim()) {
      throw new SubsessaoInvalidaError("ID da subsessão é obrigatório");
    }
    if (Number.isNaN(inscritoEm.getTime())) {
      throw new SubsessaoInvalidaError("Data de inscrição na subsessão inválida");
    }

    return new ParticipacaoSubsessao({
      id: crypto.randomUUID(),
      usuario_id: usuario_id.trim(),
      evento_id: evento_id.trim(),
      subsessao_id: subsessao_id.trim(),
      inscrito_em: inscritoEm.toISOString(),
    });
  }

  public static fromPersistence(props: ParticipacaoSubsessaoProps): ParticipacaoSubsessao {
    return new ParticipacaoSubsessao({ ...props });
  }

  public toPersistence(): ParticipacaoSubsessaoProps {
    return { ...this.props };
  }

  public get id() {
    return this.props.id;
  }

  public get usuario_id() {
    return this.props.usuario_id;
  }

  public get evento_id() {
    return this.props.evento_id;
  }

  public get subsessao_id() {
    return this.props.subsessao_id;
  }

  public get inscrito_em() {
    return this.props.inscrito_em;
  }
}
