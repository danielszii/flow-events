import assert from "node:assert/strict";
import { test } from "node:test";
import { CriarPagamentoError } from "../src/aplicacao/erros/CriarPagamentoError";
import { CriarPagamento } from "../src/aplicacao/usecase/inscricao/CriarPagamento";
import { EstadoInscricao, Inscricao } from "../src/dominio/entidades/Inscricao";
import { Lote } from "../src/dominio/entidades/Lote";
import { Usuario } from "../src/dominio/entidades/Usuario";
import { GatewayPagamento } from "../src/aplicacao/portas/GatewayPagamento";
import { InscricaoRepositorio } from "../src/dominio/repositorios/InscricaoRepositorio";
import { LoteRepositorio } from "../src/dominio/repositorios/LoteRepositorio";
import { PagamentoRepositorioMemoria } from "../src/infra/bd/memoria/PagamentoRepositorioMemoria";

const agora = new Date("2030-01-15T12:00:00.000Z");

function criarContexto(reservadoEm = new Date("2030-01-15T11:55:00.000Z")) {
  const usuario = Usuario.create("12345678901", "Ana", "ana@example.com");
  const lote = Lote.create(
    "evento-1",
    "Lote teste",
    25.5,
    3,
    "2030-01-01T00:00:00.000Z",
    "2030-02-01T00:00:00.000Z",
  );
  const inscricao = Inscricao.create(
    usuario.id,
    "evento-1",
    lote.id,
    reservadoEm,
  );
  const inscricoes = new Map([[inscricao.id, inscricao]]);
  const lotes = new Map([[lote.id, lote]]);

  const inscricaoRepositorio: InscricaoRepositorio = {
    buscarPorId: async (id) => inscricoes.get(id) ?? null,
    listarPorUsuario: async (id) => [...inscricoes.values()].filter((item) => item.usuario_id === id),
    listarPorCpfEEvento: async () => [...inscricoes.values()],
    listarPorLote: async (id) => [...inscricoes.values()].filter((item) => item.lote_id === id),
    listarPendentesExpiradas: async () => [],
    salvar: async (item) => { inscricoes.set(item.id, item); },
    atualizar: async (item) => { inscricoes.set(item.id, item); },
  };
  const loteRepositorio: LoteRepositorio = {
    buscarPorId: async (id) => lotes.get(id) ?? null,
    listarPorEvento: async (id) => [...lotes.values()].filter((item) => item.evento_id === id),
    salvar: async (item) => { lotes.set(item.id, item); },
  };
  const pagamentoRepositorioMemoria = new PagamentoRepositorioMemoria();
  const chamadasGateway: string[] = [];
  const gateway: GatewayPagamento = {
    criarCobranca: async (input) => {
      chamadasGateway.push(input.chave_idempotencia);
      return {
        provedor: "provedor-teste",
        referencia_provedor: `external-${chamadasGateway.length}`,
        url_pagamento: "https://pagamento.example/checkout",
      };
    },
  };

  return {
    inscricao,
    lote,
    inscricoes,
    pagamentos: pagamentoRepositorioMemoria,
    chamadasGateway,
    useCase: new CriarPagamento(
      inscricaoRepositorio,
      loteRepositorio,
      pagamentoRepositorioMemoria,
      gateway,
      () => agora,
    ),
  };
}

test("cria cobrança pelo gateway e salva pagamento ligado à inscrição", async () => {
  const contexto = criarContexto();

  const resultado = await contexto.useCase.execute({
    inscricao_id: contexto.inscricao.id,
    chave_idempotencia: "payment-request-1",
  });
  const pagamento = await contexto.pagamentos.buscarPorId(resultado.id);

  assert.equal(resultado.estado, "PENDENTE");
  assert.equal(resultado.valor_centavos, 2550);
  assert.equal(resultado.moeda, "BRL");
  assert.equal(resultado.expira_em, contexto.inscricao.expira_em);
  assert.equal(resultado.referencia_provedor, "external-1");
  assert.equal(pagamento?.inscricao_id, contexto.inscricao.id);
  assert.equal(contexto.chamadasGateway.length, 1);
});

test("repetir a chave de idempotência reutiliza a cobrança existente", async () => {
  const contexto = criarContexto();
  const input = {
    inscricao_id: contexto.inscricao.id,
    chave_idempotencia: "payment-request-1",
  };

  const primeiro = await contexto.useCase.execute(input);
  const repetido = await contexto.useCase.execute(input);

  assert.equal(repetido.id, primeiro.id);
  assert.equal(repetido.referencia_provedor, primeiro.referencia_provedor);
  assert.equal(contexto.chamadasGateway.length, 1);
});

test("nova chave não cria uma segunda cobrança pendente para a mesma inscrição", async () => {
  const contexto = criarContexto();

  const primeira = await contexto.useCase.execute({
    inscricao_id: contexto.inscricao.id,
    chave_idempotencia: "payment-request-1",
  });
  const segunda = await contexto.useCase.execute({
    inscricao_id: contexto.inscricao.id,
    chave_idempotencia: "payment-request-2",
  });

  assert.equal(segunda.id, primeira.id);
  assert.equal(segunda.referencia_provedor, primeira.referencia_provedor);
  assert.equal(contexto.chamadasGateway.length, 1);
});

test("não permite usar a mesma chave idempotente em outra inscrição", async () => {
  const contexto = criarContexto();
  await contexto.useCase.execute({
    inscricao_id: contexto.inscricao.id,
    chave_idempotencia: "payment-request-1",
  });

  const outraInscricao = Inscricao.create(
    "outro-usuario",
    "evento-1",
    contexto.lote.id,
    new Date("2030-01-15T11:56:00.000Z"),
  );
  contexto.inscricoes.set(outraInscricao.id, outraInscricao);

  await assert.rejects(
    () => contexto.useCase.execute({
      inscricao_id: outraInscricao.id,
      chave_idempotencia: "payment-request-1",
    }),
    (error: unknown) => (
      error instanceof CriarPagamentoError
      && error.codigo === "CHAVE_IDEMPOTENCIA_EM_USO"
    ),
  );
  assert.equal(contexto.chamadasGateway.length, 1);
});

test("não cria cobrança para reserva expirada", async () => {
  const contexto = criarContexto(new Date("2030-01-15T11:40:00.000Z"));

  await assert.rejects(
    () => contexto.useCase.execute({
      inscricao_id: contexto.inscricao.id,
      chave_idempotencia: "payment-request-expired",
    }),
    (error: unknown) => (
      error instanceof CriarPagamentoError && error.codigo === "RESERVA_EXPIRADA"
    ),
  );
  assert.equal(contexto.chamadasGateway.length, 0);
});

test("não cria cobrança para inscrição já confirmada", async () => {
  const contexto = criarContexto();
  contexto.inscricao.confirmarPagamento(new Date("2030-01-15T11:56:00.000Z"));
  assert.equal(contexto.inscricao.estado, EstadoInscricao.CONFIRMADA);

  await assert.rejects(
    () => contexto.useCase.execute({
      inscricao_id: contexto.inscricao.id,
      chave_idempotencia: "payment-request-confirmed",
    }),
    (error: unknown) => (
      error instanceof CriarPagamentoError && error.codigo === "INSCRICAO_NAO_PENDENTE"
    ),
  );
  assert.equal(contexto.chamadasGateway.length, 0);
});
