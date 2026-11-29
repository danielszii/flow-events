import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import express from "express";
import { test } from "node:test";
import { once } from "node:events";
import { Inscricao } from "../src/dominio/entidades/Inscricao";
import { Pagamento } from "../src/dominio/entidades/Pagamento";
import { InscricaoRepositorio } from "../src/dominio/repositorios/InscricaoRepositorio";
import { PagamentoRepositorioMemoria } from "../src/infra/bd/memoria/PagamentoRepositorioMemoria";
import { GatewayPagamentoSimulado } from "../src/infra/pagamento/GatewayPagamentoSimulado";
import { PagamentoWebhookControle } from "../src/infra/web/express/controle/PagamentoWebhookControle";
import { createPagamentoWebhookRoutes } from "../src/infra/web/express/routes/PagamentoWebhookRoutes";
import { ProcessarNotificacaoPagamento } from "../src/aplicacao/usecase/inscricao/ProcessarNotificacaoPagamento";

const segredo = "segredo-de-teste";
const ocorreuEm = "2030-01-15T12:00:00.000Z";

function criarContexto() {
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
  pagamento.associarCobranca("simulado", "sim-referencia-1", null);

  const app = express();
  app.use(express.json());
  app.use(createPagamentoWebhookRoutes(new PagamentoWebhookControle(
    new ProcessarNotificacaoPagamento(pagamentos, inscricaoRepositorio),
    new GatewayPagamentoSimulado(segredo),
  )));

  return { app, inscricao, inscricoes, pagamento, pagamentos };
}

async function enviarNotificacao(
  app: express.Express,
  status: "APROVADO" | "RECUSADO",
  data = ocorreuEm,
  assinaturaValida = true,
): Promise<Response> {
  const notificacao = {
    referencia_provedor: "sim-referencia-1",
    status,
    ocorrido_em: data,
  };
  const conteudo = JSON.stringify(notificacao);
  const assinatura = assinaturaValida
    ? createHmac("sha256", segredo).update(conteudo).digest("hex")
    : "0".repeat(64);
  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Não foi possível iniciar servidor de teste");
  }

  try {
    return await fetch(`http://127.0.0.1:${address.port}/webhooks/pagamentos/simulado`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-payment-signature": assinatura,
      },
      body: conteudo,
    });
  } finally {
    server.close();
  }
}

test("webhook assinado confirma pagamento e inscrição de forma idempotente", async () => {
  const contexto = criarContexto();
  await contexto.pagamentos.salvar(contexto.pagamento);

  const primeiraResposta = await enviarNotificacao(contexto.app, "APROVADO");
  const segundaResposta = await enviarNotificacao(contexto.app, "APROVADO");

  assert.equal(primeiraResposta.status, 200);
  assert.equal(segundaResposta.status, 200);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "APROVADO",
  );
  assert.equal(contexto.inscricoes.get(contexto.inscricao.id)?.estado, "CONFIRMADA");
});

test("webhook sem assinatura válida não altera o pagamento", async () => {
  const contexto = criarContexto();
  await contexto.pagamentos.salvar(contexto.pagamento);

  const resposta = await enviarNotificacao(contexto.app, "APROVADO", ocorreuEm, false);

  assert.equal(resposta.status, 401);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "PENDENTE",
  );
});

test("notificação de aprovação após expiração não confirma a reserva", async () => {
  const contexto = criarContexto();
  await contexto.pagamentos.salvar(contexto.pagamento);

  const resposta = await enviarNotificacao(
    contexto.app,
    "APROVADO",
    "2030-01-15T12:05:00.000Z",
  );

  assert.equal(resposta.status, 409);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "PENDENTE",
  );
  assert.equal(contexto.inscricoes.get(contexto.inscricao.id)?.estado, "PENDENTE");
});

test("notificação de recusa atrasada não reverte pagamento aprovado", async () => {
  const contexto = criarContexto();
  await contexto.pagamentos.salvar(contexto.pagamento);

  assert.equal((await enviarNotificacao(contexto.app, "APROVADO")).status, 200);
  assert.equal((await enviarNotificacao(contexto.app, "RECUSADO")).status, 409);
  assert.equal(
    (await contexto.pagamentos.buscarPorId(contexto.pagamento.id))?.estado,
    "APROVADO",
  );
});
