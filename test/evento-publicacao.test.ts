import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { CreateEvento } from "../src/aplicacao/usecase/evento/CreateEvento";
import { DeleteEvento } from "../src/aplicacao/usecase/evento/DeleteEvento";
import { GetEvento } from "../src/aplicacao/usecase/evento/GetEvento";
import { ListEvento } from "../src/aplicacao/usecase/evento/ListEvento";
import { PublicarEvento } from "../src/aplicacao/usecase/evento/PublicarEvento";
import { UpdateEvento } from "../src/aplicacao/usecase/evento/UpdateEvento";
import { Evento } from "../src/dominio/entidades/Evento";
import { EventoRepositorio } from "../src/dominio/repositorios/EventoRepositorio";
import { EventoRepositorioMemoria } from "../src/infra/bd/memoria/EventoRepositorioMemoria";
import { EventoControle } from "../src/infra/web/express/controle/EventoControle";
import { createEventoRoutes } from "../src/infra/web/express/routes/EventoRoutes";

function criarApp(repositorio: EventoRepositorio) {

  const controle = new EventoControle(
    new CreateEvento(repositorio),
    new ListEvento(repositorio),
    new DeleteEvento(repositorio),
    new GetEvento(repositorio),
    new UpdateEvento(repositorio),
    new PublicarEvento(repositorio),
  );
  const app = express();
  app.use(express.json());
  app.use(createEventoRoutes(controle));
  return app;
}

async function criarAppComEvento(evento: Evento | null) {
  const repositorio = new EventoRepositorioMemoria();
  if (evento) {
    await repositorio.salvar(evento);
  }
  return criarApp(repositorio);
}

async function comServidor<T>(
  app: ReturnType<typeof express>,
  executar: (url: string) => Promise<T>,
): Promise<T> {
  const server = app.listen(0);

  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Servidor de teste não abriu uma porta TCP");
    }

    return await executar(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function criarEvento(): Evento {
  return Evento.create(
    "Evento de teste",
    "Descrição",
    "2030-01-01T00:00:00.000Z",
    "2030-12-31T23:59:59.000Z",
    4,
  );
}

test("publica evento em rascunho pela API", async () => {
  const evento = criarEvento();
  const app = await criarAppComEvento(evento);

  await comServidor(app, async (url) => {
    const response = await fetch(`${url}/eventos/${evento.id}/publicar`, {
      method: "POST",
    });

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.id, evento.id);
    assert.equal(body.data.estado, "PUBLICADO");
  });
});

test("retorna 404 quando o evento não existe", async () => {
  const app = await criarAppComEvento(null);

  await comServidor(app, async (url) => {
    const response = await fetch(`${url}/eventos/inexistente/publicar`, {
      method: "POST",
    });

    assert.equal(response.status, 404);
  });
});

test("retorna 409 ao tentar publicar evento que já foi publicado", async () => {
  const evento = criarEvento();
  evento.publicar();
  const app = await criarAppComEvento(evento);

  await comServidor(app, async (url) => {
    const response = await fetch(`${url}/eventos/${evento.id}/publicar`, {
      method: "POST",
    });

    assert.equal(response.status, 409);
  });
});

test("valida campos e datas antes de cadastrar evento pela API", async () => {
  const repositorio = new EventoRepositorioMemoria();
  await comServidor(criarApp(repositorio), async (url) => {
    const evento = {
      titulo: "Evento",
      descricao: "Descrição",
      data_hora_inicio: "2030-01-01T08:00:00-03:00",
      data_hora_fim: "2030-01-01T12:00:00-03:00",
      limite_ingressos_cpf: 2,
    };
    for (const alteracao of [
      { descricao: undefined },
      { titulo: " " },
      { data_hora_inicio: "2030-02-30" },
      { data_hora_fim: evento.data_hora_inicio },
      { limite_ingressos_cpf: 1.5 },
      { limite_ingressos_cpf: -1 },
    ]) {
      const resposta = await fetch(`${url}/eventos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...evento, ...alteracao }),
      });
      assert.equal(resposta.status, 400, JSON.stringify(alteracao));
    }
    assert.equal((await repositorio.listar()).length, 0);

    const resposta = await fetch(`${url}/eventos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(evento),
    });
    assert.equal(resposta.status, 201);
    const [salvo] = await repositorio.listar();
    assert.equal(salvo.estado, "RASCUNHO");
  });
});

test("valida atualização de uma única data usando a outra data do evento", async () => {
  const repositorio = new EventoRepositorioMemoria();
  const evento = criarEvento();
  await repositorio.salvar(evento);
  await comServidor(criarApp(repositorio), async (url) => {
    const atualizar = (id: string, dados: object) => fetch(`${url}/eventos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dados),
    });
    assert.equal((await atualizar(evento.id, { titulo: "Novo título", data_hora_fim: "2029-12-31" })).status, 400);
    assert.equal((await repositorio.buscarPorId(evento.id))?.titulo, evento.titulo);
    assert.equal((await atualizar("ausente", { titulo: "Novo título" })).status, 404);

    const fim = "2030-02-01T00:00:00.000Z";
    assert.equal((await atualizar(evento.id, { data_hora_fim: fim })).status, 200);
    assert.equal((await repositorio.buscarPorId(evento.id))?.data_hora_fim, fim);
  });
});
