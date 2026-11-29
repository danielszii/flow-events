import { createHmac, timingSafeEqual } from "node:crypto";
import {
  CriarCobrancaInput,
  CriarCobrancaOutput,
  GatewayPagamento,
} from "../../aplicacao/portas/GatewayPagamento";
import { VerificadorWebhookPagamento } from "../../aplicacao/portas/VerificadorWebhookPagamento";

type CobrancaSimulada = {
  assinatura: string;
  resposta: CriarCobrancaOutput;
};

export class GatewayPagamentoSimulado implements GatewayPagamento, VerificadorWebhookPagamento {
  private readonly cobrancasPorIdempotencia = new Map<string, CobrancaSimulada>();

  constructor(private readonly segredoWebhook: string | undefined = undefined) {}

  public verificarAssinatura(conteudo: string, assinatura: string | undefined): boolean {
    if (!this.segredoWebhook || !assinatura || !/^[a-f0-9]{64}$/i.test(assinatura)) {
      return false;
    }

    const assinaturaEsperada = createHmac("sha256", this.segredoWebhook)
      .update(conteudo)
      .digest();
    const assinaturaRecebida = Buffer.from(assinatura, "hex");
    return assinaturaRecebida.length === assinaturaEsperada.length
      && timingSafeEqual(assinaturaRecebida, assinaturaEsperada);
  }

  public async criarCobranca(input: CriarCobrancaInput): Promise<CriarCobrancaOutput> {
    this.validar(input);
    const assinatura = JSON.stringify({
      referencia: input.referencia,
      valor_centavos: input.valor_centavos,
      moeda: input.moeda,
      descricao: input.descricao,
      expira_em: new Date(input.expira_em).toISOString(),
    });

    const cobrancaExistente = this.cobrancasPorIdempotencia.get(input.chave_idempotencia);
    if (cobrancaExistente) {
      if (cobrancaExistente.assinatura !== assinatura) {
        throw new Error("Chave de idempotência reutilizada com dados diferentes");
      }
      return { ...cobrancaExistente.resposta };
    }

    const resposta: CriarCobrancaOutput = {
      provedor: "simulado",
      referencia_provedor: `sim-${crypto.randomUUID()}`,
      url_pagamento: null,
    };
    this.cobrancasPorIdempotencia.set(input.chave_idempotencia, {
      assinatura,
      resposta,
    });

    return { ...resposta };
  }

  private validar(input: CriarCobrancaInput): void {
    if (!input.referencia.trim()) {
      throw new Error("Referência da cobrança é obrigatória");
    }
    if (!Number.isSafeInteger(input.valor_centavos) || input.valor_centavos <= 0) {
      throw new Error("Valor da cobrança deve ser positivo em centavos");
    }
    if (!/^[A-Z]{3}$/.test(input.moeda)) {
      throw new Error("Moeda deve ser um código ISO 4217 de três letras");
    }
    if (!input.descricao.trim()) {
      throw new Error("Descrição da cobrança é obrigatória");
    }
    if (!input.chave_idempotencia.trim()) {
      throw new Error("Chave de idempotência é obrigatória");
    }

    const expiracao = new Date(input.expira_em);
    if (Number.isNaN(expiracao.getTime())) {
      throw new Error("Data de expiração da cobrança inválida");
    }
  }
}
