import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { once } from "node:events";
import { Inscricao } from "../src/dominio/entidades/Inscricao";
import { Pagamento } from "../src/dominio/entidades/Pagamento";
import { InscricaoRepositorio } from "../src/dominio/repositorios/InscricaoRepositorio";
import { PagamentoRepositorioMemoria } from "../src/infra/bd/memoria/PagamentoRepositorioMemoria";
import { ConfirmarPagamentoManual } from "../src/aplicacao/usecase/inscricao/ConfirmarPagamentoManual";

import { PagamentoControle } from "../src/infra/web/express/controle/PagamentoControle";
import { createPagamentoRoutes } from "../src/infra/web/express/routes/PagamentoRoutes";
import { CriarPagamento } from "../src/aplicacao/usecase/inscricao/CriarPagamento";
import { ConsultarPagamentoStatus } from "../src/aplicacao/usecase/inscricao/ConsultarPagamentoStatus";
import { LoteRepositorioMemoria } from "../src/infra/bd/memoria/LoteRepositorioMemoria";

const ocorreuEm = "2030-01-15T12:00:00.000Z";

function criarContexto(data = ocorreuEm, habilitado = true) {
  const inscricao = Inscricao.create(
    "usuario-1",
    "evento-1",
    "lote-1",
    new Date("2030-01-15T11:55:00.000Z"),
  );
  const inscricoes = new Map([[inscricao.id, inscricao]]);
  const inscricaoRepositorio: InscricaoRepositorio = {
    buscarPorId: async (id) => inscricoes.get(id) ?? null,
    listarPorUsuario: async () => [...inscricoes.values()],
    listarPorCpfEEvento: async () => [...inscricoes.values()],
    listarPorLote: async () => [...inscricoes.values()],
    listarPendentesExpiradas: async () => [],
    salvar: async (item) => { inscricoes.set(item.id, item); },
    atualizar: async (item) => { inscricoes.set(item.id, item); },
  };
  const pagamentos = new PagamentoRepositorioMemoria(inscricaoRepositorio);
  const pagamento = Pagamento.create(
    inscricao.id,
    2500,
    "chave-pagamento",
    "BRL",
    new Date("2030-01-15T11:56:00.000Z"),
  );

  const app = express();
  app.use(express.json());
  app.use(createPagamentoRoutes(new PagamentoControle(
    new CriarPagamento(inscricaoRepositorio, new LoteRepositorioMemoria(), pagamentos),
    new ConsultarPagamentoStatus(pagamentos),
    habilitado ? new ConfirmarPagamentoManual(pagamentos, inscricaoRepositorio, () => new Date(data)) : undefined,
  )));

  return { app, inscricao, inscricoes, pagamento, pagamentos };
}

async function confirmarManual(app: express.Express, pagamentoId: string): Promise<Response> {
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Não foi possível iniciar servidor de teste");
  }

  try {
    return await fetch(`http://127.0.0.1:${address.port}/pagamentos/${pagamentoId}/simular-confirmacao`, {
      method: "POST",
    });
  } finally {
    server.close();
  }
}

test("confirmação manual confirma pagamento e inscrição de forma idempotente", async () => {
  const contexto = criarContexto();
  await contexto.pagamentos.salvar(contexto.pagamento);

  const primeiraResposta = await confirmarManual(contexto.app, contexto.pagamento.id);
  const segundaResposta = await confirmarManual(contexto.app, contexto.pagamento.id);

  assert.equal(primeiraResposta.status, 200);
  assert.equal(segundaResposta.status, 200);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "APROVADO",
  );
  assert.equal(contexto.inscricoes.get(contexto.inscricao.id)?.estado, "CONFIRMADA");
});

test("confirmação manual desabilitada retorna 404 e mantém pagamento pendente", async () => {
  const contexto = criarContexto(ocorreuEm, false);
  await contexto.pagamentos.salvar(contexto.pagamento);

  const resposta = await confirmarManual(contexto.app, contexto.pagamento.id);

  assert.equal(resposta.status, 404);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "PENDENTE",
  );
});

test("confirmação manual após expiração não confirma a reserva", async () => {
  const contexto = criarContexto("2030-01-15T12:05:00.000Z");
  await contexto.pagamentos.salvar(contexto.pagamento);

  const resposta = await confirmarManual(contexto.app, contexto.pagamento.id);

  assert.equal(resposta.status, 409);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "PENDENTE",
  );
  assert.equal(contexto.inscricoes.get(contexto.inscricao.id)?.estado, "PENDENTE");
});

test("confirmação manual de id desconhecido retorna 404", async () => {
  const contexto = criarContexto();
  assert.equal((await confirmarManual(contexto.app, crypto.randomUUID())).status, 404);
});
