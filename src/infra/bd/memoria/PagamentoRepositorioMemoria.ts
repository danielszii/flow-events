import { Pagamento, PagamentoProps } from "../../../dominio/entidades/Pagamento";
import { EstadoPagamento } from "../../../dominio/entidades/Pagamento";
import { EstadoInscricao, Inscricao } from "../../../dominio/entidades/Inscricao";
import { PagamentoInvalidoError } from "../../../dominio/erros/PagamentoInvalidoError";
import { PagamentoRepositorio } from "../../../dominio/repositorios/PagamentoRepositorio";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";

export class PagamentoRepositorioMemoria implements PagamentoRepositorio {
  private readonly pagamentos = new Map<string, PagamentoProps>();

  constructor(private readonly inscricaoRepositorio?: InscricaoRepositorio) {}

  public async buscarPorId(id: string): Promise<Pagamento | null> {
    const pagamento = this.pagamentos.get(id);
    return pagamento ? Pagamento.fromPersistence({ ...pagamento }) : null;
  }

  public async buscarPorChaveIdempotencia(chave: string): Promise<Pagamento | null> {
    const pagamento = [...this.pagamentos.values()]
      .find((item) => item.chave_idempotencia === chave);
    return pagamento ? Pagamento.fromPersistence({ ...pagamento }) : null;
  }

  public async buscarPendentePorInscricao(inscricao_id: string): Promise<Pagamento | null> {
    const pagamento = [...this.pagamentos.values()].find((item) => (
      item.inscricao_id === inscricao_id && item.estado === EstadoPagamento.PENDENTE
    ));
    return pagamento ? Pagamento.fromPersistence({ ...pagamento }) : null;
  }

  public async buscarPorReferenciaDoProvedor(
    provedor: string,
    referencia: string,
  ): Promise<Pagamento | null> {
    const pagamento = [...this.pagamentos.values()].find((item) => (
      item.provedor === provedor && item.provedor_pagamento_id === referencia
    ));
    return pagamento ? Pagamento.fromPersistence({ ...pagamento }) : null;
  }

  public async salvar(pagamento: Pagamento): Promise<void> {
    if (this.pagamentos.has(pagamento.id)) {
      throw new Error(`Pagamento com ID ${pagamento.id} já existe`);
    }
    if (await this.buscarPorChaveIdempotencia(pagamento.chave_idempotencia)) {
      throw new Error(`Chave de idempotência ${pagamento.chave_idempotencia} já existe`);
    }
    if (
      pagamento.estado === EstadoPagamento.PENDENTE
      && await this.buscarPendentePorInscricao(pagamento.inscricao_id)
    ) {
      throw new PagamentoInvalidoError(
        `A inscrição ${pagamento.inscricao_id} já possui pagamento pendente`,
      );
    }

    this.pagamentos.set(pagamento.id, pagamento.toPersistence());
  }

  public async atualizar(pagamento: Pagamento): Promise<void> {
    if (!this.pagamentos.has(pagamento.id)) {
      throw new Error(`Pagamento com ID ${pagamento.id} não encontrado`);
    }

    this.pagamentos.set(pagamento.id, pagamento.toPersistence());
  }

  public async recusarPagamentoPendente(pagamento: Pagamento): Promise<void> {
    const pagamentoSalvo = this.pagamentos.get(pagamento.id);
    if (
      !pagamentoSalvo
      || pagamentoSalvo.estado !== EstadoPagamento.PENDENTE
      || pagamento.estado !== EstadoPagamento.RECUSADO
    ) {
      throw new PagamentoInvalidoError(`Pagamento ${pagamento.id} não está pendente`);
    }

    this.pagamentos.set(pagamento.id, pagamento.toPersistence());
  }

  public async confirmarPagamentoAtomico(
    pagamento: Pagamento,
    inscricao: Inscricao,
  ): Promise<void> {
    const pagamentoSalvo = this.pagamentos.get(pagamento.id);
    if (!pagamentoSalvo || pagamentoSalvo.estado !== EstadoPagamento.PENDENTE) {
      throw new Error(`Pagamento ${pagamento.id} não está pendente`);
    }
    if (
      pagamento.estado !== EstadoPagamento.APROVADO
      || inscricao.estado !== EstadoInscricao.CONFIRMADA
      || pagamento.inscricao_id !== inscricao.id
      || !this.inscricaoRepositorio
    ) {
      throw new PagamentoInvalidoError(
        "Não foi possível confirmar pagamento e inscrição atomicamente",
      );
    }

    await this.inscricaoRepositorio.atualizar(inscricao);
    this.pagamentos.set(pagamento.id, pagamento.toPersistence());
  }
}
