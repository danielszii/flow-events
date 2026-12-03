import { EventoEstadoInvalidoError } from "../erros/EventoEstadoInvalidoError";
import { EventoInvalidoError } from "../erros/EventoInvalidoError";

export enum EstadoEvento {
  RASCUNHO = 'RASCUNHO',
  PUBLICADO = 'PUBLICADO',
  CANCELADO = 'CANCELADO',
}

export type EventoProps = {
  id: string;
  titulo: string;
  descricao: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  limite_ingressos_cpf: number;
  estado: EstadoEvento;
  criado_em: string;
}

export class Evento {

  private constructor(
    private props: EventoProps
  ) {
  }

  public static create(
    titulo: string,
    descricao: string,
    data_hora_inicio: string,
    data_hora_fim: string,
    limite_ingressos_cpf: number,
  ): Evento {

    Evento.validarTitulo(titulo);
    Evento.validarDescricao(descricao);
    const [inicio, fim] = Evento.normalizarDatas(data_hora_inicio, data_hora_fim);
    Evento.validarLimite(limite_ingressos_cpf);

    return new Evento({
      id: crypto.randomUUID().toString(),
      titulo,
      descricao,
      data_hora_inicio: inicio,
      data_hora_fim: fim,
      limite_ingressos_cpf,
      estado: EstadoEvento.RASCUNHO,
      criado_em: new Date().toISOString(),
    });
  }

  public publicar(): void {
    if (this.props.estado !== EstadoEvento.RASCUNHO) {
      throw new EventoEstadoInvalidoError('Apenas eventos em rascunho podem ser publicados');
    }
    this.props.estado = EstadoEvento.PUBLICADO;
  }

  public cancelar(): void {
    if (this.props.estado === EstadoEvento.CANCELADO) {
      throw new Error('Evento já está cancelado');
    }
    this.props.estado = EstadoEvento.CANCELADO;
  }

  public static fromPersistence(props: EventoProps): Evento {
    return new Evento(props);
  }

  public toPersistence(): EventoProps {
    return { ...this.props };
  }

  public get id() {
    return this.props.id;
  }

  public get titulo() {
    return this.props.titulo;
  }

  public get descricao() {
    return this.props.descricao;
  }

  public get data_hora_inicio() {
    return this.props.data_hora_inicio;
  }

  public get data_hora_fim() {
    return this.props.data_hora_fim;
  }

  public get limite_ingressos_cpf() {
    return this.props.limite_ingressos_cpf;
  }

  public get estado() {
    return this.props.estado;
  }

  public get criado_em() {
    return this.props.criado_em;
  }

  public alterarTitulo(novoTitulo: string): void {
    Evento.validarTitulo(novoTitulo);
    this.props.titulo = novoTitulo;
  }

  public alterarDescricao(novaDescricao: string): void {
    Evento.validarDescricao(novaDescricao);
    this.props.descricao = novaDescricao;
  }

  public alterarDatas(dataInicio: string, dataFim: string): void {
    const [inicio, fim] = Evento.normalizarDatas(dataInicio, dataFim);
    this.props.data_hora_inicio = inicio;
    this.props.data_hora_fim = fim;
  }

  public alterarLimiteIngressos(limite: number): void {
    Evento.validarLimite(limite);
    this.props.limite_ingressos_cpf = limite;
  }

  private static validarTitulo(titulo: string): void {
    if (typeof titulo !== "string" || !titulo.trim() || [...titulo].length > 255) {
      throw new EventoInvalidoError("Título é obrigatório e deve ter até 255 caracteres");
    }
  }

  private static validarDescricao(descricao: string): void {
    if (typeof descricao !== "string" || !descricao.trim()) {
      throw new EventoInvalidoError("Descrição é obrigatória");
    }
  }

  private static normalizarDatas(inicio: string, fim: string): [string, string] {
    const inicioMs = Evento.lerData(inicio);
    const fimMs = Evento.lerData(fim);
    if (fimMs <= inicioMs) {
      throw new EventoInvalidoError("A data de término deve ser posterior ao início");
    }
    return [new Date(inicioMs).toISOString(), new Date(fimMs).toISOString()];
  }

  private static lerData(valor: string): number {
    const formato = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
    const timestamp = typeof valor === "string" && formato.test(valor) ? Date.parse(valor) : NaN;
    if (!Number.isFinite(timestamp)) {
      throw new EventoInvalidoError("Informe datas de início e término válidas no formato ISO");
    }
    const dia = valor.slice(0, 10);
    if (dia.startsWith("0000") || new Date(dia).toISOString().slice(0, 10) !== dia) {
      throw new EventoInvalidoError("Informe datas de início e término válidas no calendário");
    }
    return timestamp;
  }

  private static validarLimite(limite: number): void {
    if (!Number.isInteger(limite) || limite < 0 || limite > 2_147_483_647) {
      throw new EventoInvalidoError("O limite de ingressos por CPF deve ser um inteiro entre 0 e 2147483647");
    }
  }
}
