import assert from "node:assert/strict";
import { test } from "node:test";
import { EstadoPagamento, Pagamento } from "../src/dominio/entidades/Pagamento";
import { PagamentoInvalidoError } from "../src/dominio/erros/PagamentoInvalidoError";

const criadoEm = new Date("2030-01-01T10:00:00.000Z");

function criarPagamento(): Pagamento {
  return Pagamento.create("inscricao-1", 1250, "reserva-inscricao-1", "BRL", criadoEm);
}

test("cria pagamento pendente usando valor inteiro em centavos", () => {
  const pagamento = criarPagamento();

  assert.equal(pagamento.estado, EstadoPagamento.PENDENTE);
  assert.equal(pagamento.valor_centavos, 1250);
  assert.equal(pagamento.moeda, "BRL");
  assert.equal(pagamento.pago_em, null);
});

test("rejeita valor inválido, moeda inválida e chave de idempotência vazia", () => {
  assert.throws(
    () => Pagamento.create("inscricao-1", 0, "chave"),
    PagamentoInvalidoError,
  );
  assert.throws(
    () => Pagamento.create("inscricao-1", 1250.5, "chave"),
    PagamentoInvalidoError,
  );
  assert.throws(
    () => Pagamento.create("inscricao-1", 1250, "chave", "real"),
    PagamentoInvalidoError,
  );
  assert.throws(
    () => Pagamento.create("inscricao-1", 1250, " "),
    PagamentoInvalidoError,
  );
});

test("associa cobrança e aprova pagamento pendente", () => {
  const pagamento = criarPagamento();
  pagamento.associarCobranca(
    "provedor-exemplo",
    "pagamento-ext-123",
    "https://pagamento.example/checkout",
    new Date("2030-01-01T10:01:00.000Z"),
  );
  pagamento.aprovar(new Date("2030-01-01T10:02:00.000Z"));

  assert.equal(pagamento.estado, EstadoPagamento.APROVADO);
  assert.equal(pagamento.provedor, "provedor-exemplo");
  assert.equal(pagamento.provedor_pagamento_id, "pagamento-ext-123");
  assert.equal(pagamento.pago_em, "2030-01-01T10:02:00.000Z");
});

test("permite estorno apenas após aprovação", () => {
  const pagamento = criarPagamento();

  assert.throws(
    () => pagamento.estornar(criadoEm),
    PagamentoInvalidoError,
  );

  pagamento.aprovar(new Date("2030-01-01T10:02:00.000Z"));
  pagamento.estornar(new Date("2030-01-01T10:03:00.000Z"));
  assert.equal(pagamento.estado, EstadoPagamento.ESTORNADO);
});

test("não permite aprovar pagamento recusado", () => {
  const pagamento = criarPagamento();
  pagamento.recusar(new Date("2030-01-01T10:01:00.000Z"));

  assert.throws(
    () => pagamento.aprovar(new Date("2030-01-01T10:02:00.000Z")),
    PagamentoInvalidoError,
  );
});
