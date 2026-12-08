import { PagamentoInvalidoError } from "../erros/PagamentoInvalidoError";

export enum EstadoPagamento {
  PENDENTE = "PENDENTE",
  APROVADO = "APROVADO",
  // Estados mantidos para consultar registros de versões anteriores.
  RECUSADO = "RECUSADO",
  CANCELADO = "CANCELADO",
  ESTORNADO = "ESTORNADO",
}

export type PagamentoProps = {
  id: string;
  inscricao_id: string;
  valor_centavos: number;
  moeda: string;
  estado: EstadoPagamento;
  chave_idempotencia: string;
  criado_em: string;
  atualizado_em: string;
  pago_em: string | null;
}

export class Pagamento {
  private constructor(private props: PagamentoProps) { }

  public static create(
    inscricao_id: string,
    valor_centavos: number,
    chave_idempotencia: string,
    moeda: string = "BRL",
    criadoEm: Date = new Date(),
  ): Pagamento {
    if (!inscricao_id || !inscricao_id.trim()) {
      throw new PagamentoInvalidoError("ID da inscrição é obrigatório");
    }
    if (!Number.isSafeInteger(valor_centavos) || valor_centavos <= 0) {
      throw new PagamentoInvalidoError("Valor do pagamento deve ser positivo em centavos");
    }
    if (!chave_idempotencia || !chave_idempotencia.trim()) {
      throw new PagamentoInvalidoError("Chave de idempotência é obrigatória");
    }
    if (!/^[A-Z]{3}$/.test(moeda)) {
      throw new PagamentoInvalidoError("Moeda deve ser um código ISO 4217 de três letras");
    }
    if (Number.isNaN(criadoEm.getTime())) {
      throw new PagamentoInvalidoError("Data de criação do pagamento inválida");
    }

    const criadoEmIso = criadoEm.toISOString();
    return new Pagamento({
      id: crypto.randomUUID(),
      inscricao_id: inscricao_id.trim(),
      valor_centavos,
      moeda,
      estado: EstadoPagamento.PENDENTE,
      chave_idempotencia: chave_idempotencia.trim(),
      criado_em: criadoEmIso,
      atualizado_em: criadoEmIso,
      pago_em: null,
    });
  }

  public static fromPersistence(props: PagamentoProps): Pagamento {
    return new Pagamento({ ...props });
  }

  public toPersistence(): PagamentoProps {
    return { ...this.props };
  }

  public get id() { return this.props.id; }
  public get inscricao_id() { return this.props.inscricao_id; }
  public get valor_centavos() { return this.props.valor_centavos; }
  public get moeda() { return this.props.moeda; }
  public get estado() { return this.props.estado; }
  public get chave_idempotencia() { return this.props.chave_idempotencia; }
  public get criado_em() { return this.props.criado_em; }
  public get atualizado_em() { return this.props.atualizado_em; }
  public get pago_em() { return this.props.pago_em; }

  public aprovar(pagoEm: Date = new Date()): void {
    this.exigirEstado(EstadoPagamento.PENDENTE);
    this.validarData(pagoEm);
    if (pagoEm.getTime() < new Date(this.props.criado_em).getTime()) {
      throw new PagamentoInvalidoError("Data de aprovação não pode anteceder a criação");
    }

    this.props.estado = EstadoPagamento.APROVADO;
    this.props.pago_em = pagoEm.toISOString();
    this.props.atualizado_em = pagoEm.toISOString();
  }

  private exigirEstado(estadoEsperado: EstadoPagamento): void {
    if (this.props.estado !== estadoEsperado) {
      throw new PagamentoInvalidoError(
        `A operação exige pagamento no estado ${estadoEsperado}`,
      );
    }
  }

  private validarData(data: Date): void {
    if (Number.isNaN(data.getTime())) {
      throw new PagamentoInvalidoError("Data do pagamento inválida");
    }
  }
}
