import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { test } from "node:test";
import { GatewayPagamento } from "../src/aplicacao/portas/GatewayPagamento";
import { CriarPagamento } from "../src/aplicacao/usecase/inscricao/CriarPagamento";
import { ConsultarPagamentoStatus } from "../src/aplicacao/usecase/inscricao/ConsultarPagamentoStatus";
import { Inscricao } from "../src/dominio/entidades/Inscricao";
import { Lote } from "../src/dominio/entidades/Lote";
import { InscricaoRepositorio } from "../src/dominio/repositorios/InscricaoRepositorio";
import { LoteRepositorio } from "../src/dominio/repositorios/LoteRepositorio";
import { PagamentoRepositorioMemoria } from "../src/infra/bd/memoria/PagamentoRepositorioMemoria";
import { EstadoPagamento } from "../src/dominio/entidades/Pagamento";
import { PagamentoControle } from "../src/infra/web/express/controle/PagamentoControle";
import { createPagamentoRoutes } from "../src/infra/web/express/routes/PagamentoRoutes";

const agora = new Date("2030-01-15T12:00:00.000Z");

function criarContexto() {
  const lote = Lote.create(
    "evento-1",
    "Lote teste",
    25.5,
    3,
    "2030-01-01T00:00:00.000Z",
    "2030-02-01T00:00:00.000Z",
  );
  const inscricao = Inscricao.create(
    "usuario-1",
    "evento-1",
    lote.id,
    new Date("2030-01-15T11:55:00.000Z"),
  );
  const outraInscricao = Inscricao.create(
    "usuario-2",
    "evento-1",
    lote.id,
    new Date("2030-01-15T11:55:00.000Z"),
  );
  const inscricoes = new Map([
    [inscricao.id, inscricao],
    [outraInscricao.id, outraInscricao],
  ]);
  const lotes = new Map([[lote.id, lote]]);
  const inscricaoRepositorio: InscricaoRepositorio = {
    buscarPorId: async (id) => inscricoes.get(id) ?? null,
    listarPorUsuario: async (id) => [...inscricoes.values()]
      .filter((item) => item.usuario_id === id),
    listarPorCpfEEvento: async () => [...inscricoes.values()],
    listarPorLote: async (id) => [...inscricoes.values()]
      .filter((item) => item.lote_id === id),
    listarPendentesExpiradas: async () => [],
    salvar: async (item) => { inscricoes.set(item.id, item); },
    atualizar: async (item) => { inscricoes.set(item.id, item); },
  };
  const loteRepositorio: LoteRepositorio = {
    buscarPorId: async (id) => lotes.get(id) ?? null,
    listarPorEvento: async (id) => [...lotes.values()]
      .filter((item) => item.evento_id === id),
    salvar: async (item) => { lotes.set(item.id, item); },
  };
  const pagamentos = new PagamentoRepositorioMemoria();
  let cobrancasCriadas = 0;
  const gateway: GatewayPagamento = {
    criarCobranca: async () => {
      cobrancasCriadas += 1;
      return {
        provedor: "simulado",
        referencia_provedor: `sim-${cobrancasCriadas}`,
        url_pagamento: null,
      };
    },
  };
  const criarPagamento = new CriarPagamento(
    inscricaoRepositorio,
    loteRepositorio,
    pagamentos,
    gateway,
    () => agora,
  );
  const app = express();
  app.use(createPagamentoRoutes(new PagamentoControle(
    criarPagamento,
    new ConsultarPagamentoStatus(pagamentos),
  )));

  return { app, inscricao, outraInscricao, pagamentos, getCobrancasCriadas: () => cobrancasCriadas };
}

async function postPagamento(
  app: express.Express,
  inscricaoId: string,
  idempotencyKey?: string,
): Promise<Response> {
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Não foi possível iniciar servidor de teste");
  }

  const headers: Record<string, string> = {};
  if (idempotencyKey !== undefined) {
    headers["Idempotency-Key"] = idempotencyKey;
  }

  try {
    return await fetch(
      `http://127.0.0.1:${address.port}/inscricoes/${inscricaoId}/pagamentos`,
      { method: "POST", headers },
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function getPagamentoStatus(
  app: express.Express,
  pagamentoId: string,
): Promise<Response> {
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Não foi possível iniciar servidor de teste");
  }

  try {
    return await fetch(`http://127.0.0.1:${address.port}/pagamentos/${pagamentoId}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("HTTP cria pagamento e reutiliza a cobrança ao repetir a chave idempotente", async () => {
  const contexto = criarContexto();

  const primeira = await postPagamento(contexto.app, contexto.inscricao.id, "pagamento-1");
  const primeiraResposta = await primeira.json() as { data: { id: string; estado: string } };
  const repetida = await postPagamento(contexto.app, contexto.inscricao.id, "pagamento-1");
  const repetidaResposta = await repetida.json() as { data: { id: string; estado: string } };

  assert.equal(primeira.status, 201);
  assert.equal(primeiraResposta.data.estado, "PENDENTE");
  assert.equal(repetida.status, 201);
  assert.equal(repetidaResposta.data.id, primeiraResposta.data.id);
  assert.equal(contexto.getCobrancasCriadas(), 1);

  const consultaPendente = await getPagamentoStatus(contexto.app, primeiraResposta.data.id);
  const statusPendente = await consultaPendente.json() as {
    data: { estado: EstadoPagamento; processado_em: string | null };
  };
  assert.equal(consultaPendente.status, 200);
  assert.equal(statusPendente.data.estado, EstadoPagamento.PENDENTE);
  assert.equal(statusPendente.data.processado_em, null);

  const pagamento = await contexto.pagamentos.buscarPorId(primeiraResposta.data.id);
  assert.ok(pagamento);
  pagamento.aprovar(new Date("2030-01-15T12:01:00.000Z"));
  await contexto.pagamentos.atualizar(pagamento);

  const consultaAprovada = await getPagamentoStatus(contexto.app, primeiraResposta.data.id);
  const statusAprovado = await consultaAprovada.json() as {
    data: { estado: EstadoPagamento; processado_em: string | null };
  };
  assert.equal(statusAprovado.data.estado, EstadoPagamento.APROVADO);
  assert.equal(statusAprovado.data.processado_em, "2030-01-15T12:01:00.000Z");
});

test("HTTP exige chave idempotente e rejeita seu uso em outra inscrição", async () => {
  const contexto = criarContexto();

  const semChave = await postPagamento(contexto.app, contexto.inscricao.id);
  assert.equal(semChave.status, 400);

  const primeira = await postPagamento(contexto.app, contexto.inscricao.id, "pagamento-1");
  assert.equal(primeira.status, 201);
  const conflito = await postPagamento(
    contexto.app,
    contexto.outraInscricao.id,
    "pagamento-1",
  );
  assert.equal(conflito.status, 409);
  assert.equal(contexto.getCobrancasCriadas(), 1);
});

test("HTTP retorna 404 para inscrição inexistente", async () => {
  const contexto = criarContexto();

  const resposta = await postPagamento(contexto.app, "inexistente", "pagamento-1");

  assert.equal(resposta.status, 404);
  assert.equal(contexto.getCobrancasCriadas(), 0);
});

test("HTTP retorna 404 para pagamento inexistente", async () => {
  const contexto = criarContexto();

  const resposta = await getPagamentoStatus(contexto.app, "inexistente");

  assert.equal(resposta.status, 404);
});
