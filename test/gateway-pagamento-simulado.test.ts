import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { GatewayPagamentoSimulado } from "../src/infra/pagamento/GatewayPagamentoSimulado";

const cobranca = {
  referencia: "pagamento-interno-1",
  valor_centavos: 2500,
  moeda: "BRL",
  descricao: "Ingresso - Lote 1",
  expira_em: "2030-01-15T12:10:00.000Z",
  chave_idempotencia: "chave-pagamento-1",
};

test("gateway simulado cria uma referência sem iniciar cobrança real", async () => {
  const gateway = new GatewayPagamentoSimulado();

  const resultado = await gateway.criarCobranca(cobranca);

  assert.equal(resultado.provedor, "simulado");
  assert.match(resultado.referencia_provedor, /^sim-/);
  assert.equal(resultado.url_pagamento, null);
});

test("gateway simulado devolve a mesma cobrança para retries idempotentes", async () => {
  const gateway = new GatewayPagamentoSimulado();

  const primeira = await gateway.criarCobranca(cobranca);
  const repetida = await gateway.criarCobranca({ ...cobranca });

  assert.deepEqual(repetida, primeira);
});

test("gateway simulado rejeita a mesma chave com dados diferentes", async () => {
  const gateway = new GatewayPagamentoSimulado();
  await gateway.criarCobranca(cobranca);

  await assert.rejects(
    () => gateway.criarCobranca({ ...cobranca, valor_centavos: 3000 }),
    /Chave de idempotência reutilizada com dados diferentes/,
  );
});

test("gateway simulado valida valor, moeda e expiração", async () => {
  const gateway = new GatewayPagamentoSimulado();

  await assert.rejects(
    () => gateway.criarCobranca({ ...cobranca, valor_centavos: 0 }),
    /Valor da cobrança deve ser positivo/,
  );
  await assert.rejects(
    () => gateway.criarCobranca({ ...cobranca, moeda: "real" }),
    /Moeda deve ser um código ISO/,
  );
  await assert.rejects(
    () => gateway.criarCobranca({ ...cobranca, expira_em: "inválida" }),
    /Data de expiração da cobrança inválida/,
  );
});

test("gateway simulado valida HMAC e rejeita assinatura inválida", () => {
  const segredo = "segredo-de-teste";
  const gateway = new GatewayPagamentoSimulado(segredo);
  const conteudo = '{"status":"APROVADO"}';
  const assinatura = createHmac("sha256", segredo).update(conteudo).digest("hex");

  assert.equal(gateway.verificarAssinatura(conteudo, assinatura), true);
  assert.equal(gateway.verificarAssinatura(conteudo, "0".repeat(64)), false);
  assert.equal(new GatewayPagamentoSimulado().verificarAssinatura(conteudo, assinatura), false);
});
