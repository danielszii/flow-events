import { PagamentoInvalidoError } from "../erros/PagamentoInvalidoError";

export enum EstadoPagamento {
  PENDENTE = "PENDENTE",
  APROVADO = "APROVADO",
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
  provedor: string | null;
  provedor_pagamento_id: string | null;
  chave_idempotencia: string;
  url_pagamento: string | null;
  criado_em: string;
  atualizado_em: string;
  pago_em: string | null;
}

export class Pagamento {
  private constructor(private props: PagamentoProps) {}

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
      provedor: null,
      provedor_pagamento_id: null,
      chave_idempotencia: chave_idempotencia.trim(),
      url_pagamento: null,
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
  public get provedor() { return this.props.provedor; }
  public get provedor_pagamento_id() { return this.props.provedor_pagamento_id; }
  public get chave_idempotencia() { return this.props.chave_idempotencia; }
  public get url_pagamento() { return this.props.url_pagamento; }
  public get criado_em() { return this.props.criado_em; }
  public get atualizado_em() { return this.props.atualizado_em; }
  public get pago_em() { return this.props.pago_em; }

  public associarCobranca(
    provedor: string,
    provedor_pagamento_id: string,
    url_pagamento: string | null,
    atualizadoEm: Date = new Date(),
  ): void {
    this.exigirEstado(EstadoPagamento.PENDENTE);
    if (!provedor || !provedor.trim()) {
      throw new PagamentoInvalidoError("Provedor de pagamento é obrigatório");
    }
    if (!provedor_pagamento_id || !provedor_pagamento_id.trim()) {
      throw new PagamentoInvalidoError("ID do pagamento no provedor é obrigatório");
    }
    this.validarData(atualizadoEm);

    this.props.provedor = provedor.trim();
    this.props.provedor_pagamento_id = provedor_pagamento_id.trim();
    this.props.url_pagamento = url_pagamento?.trim() || null;
    this.props.atualizado_em = atualizadoEm.toISOString();
  }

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

  public recusar(atualizadoEm: Date = new Date()): void {
    this.exigirEstado(EstadoPagamento.PENDENTE);
    this.validarData(atualizadoEm);
    this.props.estado = EstadoPagamento.RECUSADO;
    this.props.atualizado_em = atualizadoEm.toISOString();
  }

  public cancelar(atualizadoEm: Date = new Date()): void {
    this.exigirEstado(EstadoPagamento.PENDENTE);
    this.validarData(atualizadoEm);
    this.props.estado = EstadoPagamento.CANCELADO;
    this.props.atualizado_em = atualizadoEm.toISOString();
  }

  public estornar(atualizadoEm: Date = new Date()): void {
    this.exigirEstado(EstadoPagamento.APROVADO);
    this.validarData(atualizadoEm);
    this.props.estado = EstadoPagamento.ESTORNADO;
    this.props.atualizado_em = atualizadoEm.toISOString();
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
