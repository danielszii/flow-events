import { SubsessaoInvalidaError } from "../erros/SubsessaoInvalidaError";
import { lerDataHoraISO } from "../validacoes/DataHoraISO";

export enum TipoSubsessao {
  PALESTRA = "PALESTRA",
  WORKSHOP = "WORKSHOP",
}

export type SubsessaoProps = {
  id: string;
  evento_id: string;
  titulo: string;
  descricao: string;
  tipo: TipoSubsessao;
  data_hora_inicio: string;
  data_hora_fim: string;
  criado_em: string;
}

export class Subsessao {
  private constructor(private props: SubsessaoProps) { }

  public static create(
    evento_id: string,
    titulo: string,
    descricao: string,
    tipo: TipoSubsessao,
    data_hora_inicio: string,
    data_hora_fim: string,
    inicioEvento: string,
    fimEvento: string,
    criadoEm: Date = new Date(),
  ): Subsessao {
    const eventoId = typeof evento_id === "string" ? evento_id.trim() : "";
    if (!eventoId) {
      throw new SubsessaoInvalidaError("ID do evento é obrigatório");
    }
    if (typeof titulo !== "string" || !titulo.trim() || [...titulo].length > 255) {
      throw new SubsessaoInvalidaError("Título é obrigatório e deve ter até 255 caracteres");
    }
    if (typeof descricao !== "string" || !descricao.trim()) {
      throw new SubsessaoInvalidaError("Descrição é obrigatória");
    }
    if (!Object.values(TipoSubsessao).includes(tipo)) {
      throw new SubsessaoInvalidaError("Tipo deve ser PALESTRA ou WORKSHOP");
    }

    const inicio = lerDataHoraISO(data_hora_inicio);
    const fim = lerDataHoraISO(data_hora_fim);
    const inicioEventoMs = lerDataHoraISO(inicioEvento);
    const fimEventoMs = lerDataHoraISO(fimEvento);
    if (inicio === null || fim === null) {
      throw new SubsessaoInvalidaError("Informe início e fim válidos no formato ISO");
    }
    if (fim <= inicio) {
      throw new SubsessaoInvalidaError("O fim da subsessão deve ser posterior ao início");
    }
    if (inicioEventoMs === null || fimEventoMs === null) {
      throw new SubsessaoInvalidaError("O período do evento é inválido");
    }
    if (inicio < inicioEventoMs || fim > fimEventoMs) {
      throw new SubsessaoInvalidaError(
        "A subsessão deve ocorrer dentro do período do evento",
      );
    }
    if (Number.isNaN(criadoEm.getTime())) {
      throw new SubsessaoInvalidaError("Data de criação inválida");
    }

    return new Subsessao({
      id: crypto.randomUUID(),
      evento_id: eventoId,
      titulo: titulo.trim(),
      descricao: descricao.trim(),
      tipo,
      data_hora_inicio: new Date(inicio).toISOString(),
      data_hora_fim: new Date(fim).toISOString(),
      criado_em: criadoEm.toISOString(),
    });
  }

  public static fromPersistence(props: SubsessaoProps): Subsessao {
    return new Subsessao({ ...props });
  }

  public toPersistence(): SubsessaoProps {
    return { ...this.props };
  }

  public get id() {
    return this.props.id;
  }

  public get evento_id() {
    return this.props.evento_id;
  }

  public get titulo() {
    return this.props.titulo;
  }

  public get descricao() {
    return this.props.descricao;
  }

  public get tipo() {
    return this.props.tipo;
  }

  public get data_hora_inicio() {
    return this.props.data_hora_inicio;
  }

  public get data_hora_fim() {
    return this.props.data_hora_fim;
  }

  public get criado_em() {
    return this.props.criado_em;
  }
}
