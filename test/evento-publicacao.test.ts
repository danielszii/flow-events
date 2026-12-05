import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { CreateEvento } from "../src/aplicacao/usecase/evento/CreateEvento";
import { DeleteEvento } from "../src/aplicacao/usecase/evento/DeleteEvento";
import { GetEvento } from "../src/aplicacao/usecase/evento/GetEvento";
import { ListEvento } from "../src/aplicacao/usecase/evento/ListEvento";
import { PublicarEvento } from "../src/aplicacao/usecase/evento/PublicarEvento";
import { CriarCupom } from "../src/aplicacao/usecase/evento/CriarCupom";
import { UpdateEvento } from "../src/aplicacao/usecase/evento/UpdateEvento";
import { Evento } from "../src/dominio/entidades/Evento";
import { EventoRepositorio } from "../src/dominio/repositorios/EventoRepositorio";
import { EventoRepositorioMemoria } from "../src/infra/bd/memoria/EventoRepositorioMemoria";
import { EventoControle } from "../src/infra/web/express/controle/EventoControle";
import { CupomControle } from "../src/infra/web/express/controle/CupomControle";
import { createEventoRoutes } from "../src/infra/web/express/routes/EventoRoutes";
import { createCupomRoutes } from "../src/infra/web/express/routes/CupomRoutes";
import { CupomRepositorioMemoria } from "../src/infra/bd/memoria/CupomRepositorioMemoria";
import { SubsessaoRepositorioMemoria } from "../src/infra/bd/memoria/SubsessaoRepositorioMemoria";
import { CriarSubsessao } from "../src/aplicacao/usecase/evento/CriarSubsessao";
import { SubsessaoControle } from "../src/infra/web/express/controle/SubsessaoControle";
import { createSubsessaoRoutes } from "../src/infra/web/express/routes/SubsessaoRoutes";
import { Subsessao, TipoSubsessao } from "../src/dominio/entidades/Subsessao";
import { Usuario } from "../src/dominio/entidades/Usuario";
import { Inscricao } from "../src/dominio/entidades/Inscricao";
import { UsuarioRepositorioMemoria } from "../src/infra/bd/memoria/UsuarioRepositorioMemoria";
import { InscricaoRepositorioMemoria } from "../src/infra/bd/memoria/InscricaoRepositorioMemoria";
import { ParticipacaoSubsessaoRepositorioMemoria } from "../src/infra/bd/memoria/ParticipacaoSubsessaoRepositorioMemoria";
import { InscreverParticipanteSubsessao } from "../src/aplicacao/usecase/evento/InscreverParticipanteSubsessao";
import { ParticipacaoSubsessaoControle } from "../src/infra/web/express/controle/ParticipacaoSubsessaoControle";
import { createParticipacaoSubsessaoRoutes } from "../src/infra/web/express/routes/ParticipacaoSubsessaoRoutes";

function criarApp(
  repositorio: EventoRepositorio,
  subsessaoRepositorio = new SubsessaoRepositorioMemoria(),
) {

  const controle = new EventoControle(
    new CreateEvento(repositorio),
    new ListEvento(repositorio),
    new DeleteEvento(repositorio),
    new GetEvento(repositorio, subsessaoRepositorio),
    new UpdateEvento(repositorio, subsessaoRepositorio),
    new PublicarEvento(repositorio),
  );
  const app = express();
  app.use(express.json());
  app.use(createEventoRoutes(controle));
  app.use(createSubsessaoRoutes(
    new SubsessaoControle(new CriarSubsessao(repositorio, subsessaoRepositorio)),
  ));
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

test("cria cupom percentual vinculado ao evento pela API", async () => {
  const evento = criarEvento();
  const eventos = new EventoRepositorioMemoria();
  await eventos.salvar(evento);
  const cupomRepositorio = new CupomRepositorioMemoria();
  const app = express();
  app.use(express.json());
  app.use(createCupomRoutes(new CupomControle(new CriarCupom(eventos, cupomRepositorio))));

  await comServidor(app, async (url) => {
    const response = await fetch(`${url}/eventos/${evento.id}/cupons`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        codigo: "verao20",
        percentual_desconto: 20,
        limite_usos: 3,
      }),
    });

    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.codigo, "VERAO20");
    assert.equal(body.data.percentual_desconto, 20);
    assert.equal(body.data.limite_usos, 3);
    assert.equal(body.data.ativo, true);
    assert.equal(body.data.expira_em, evento.data_hora_fim);
  });
});

test("cria subsessão no período do evento e inclui na busca do evento", async () => {
  const evento = criarEvento();
  const eventos = new EventoRepositorioMemoria();
  await eventos.salvar(evento);
  const app = criarApp(eventos);

  await comServidor(app, async (url) => {
    const response = await fetch(`${url}/eventos/${evento.id}/subsessoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        titulo: "Abertura",
        descricao: "Palestra de abertura",
        tipo: "PALESTRA",
        data_hora_inicio: "2030-03-10T10:00:00.000Z",
        data_hora_fim: "2030-03-10T11:00:00.000Z",
      }),
    });

    assert.equal(response.status, 201);
    const created = await response.json();
    assert.equal(created.data.evento_id, evento.id);
    assert.equal(created.data.tipo, "PALESTRA");

    const getResponse = await fetch(`${url}/eventos/${evento.id}`);
    assert.equal(getResponse.status, 200);
    const body = await getResponse.json();
    assert.equal(body.sub_sessoes.length, 1);
    assert.equal(body.sub_sessoes[0].id, created.data.id);
  });
});

test("rejeita subsessão fora do período do evento e evento inexistente", async () => {
  const evento = criarEvento();
  const eventos = new EventoRepositorioMemoria();
  await eventos.salvar(evento);
  const app = criarApp(eventos);

  await comServidor(app, async (url) => {
    const dados = {
      titulo: "Workshop",
      descricao: "Workshop de teste",
      tipo: "WORKSHOP",
      data_hora_inicio: "2031-01-01T10:00:00.000Z",
      data_hora_fim: "2031-01-01T11:00:00.000Z",
    };
    const foraDoPeriodo = await fetch(`${url}/eventos/${evento.id}/subsessoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    });
    assert.equal(foraDoPeriodo.status, 400);

    const semEvento = await fetch(`${url}/eventos/ausente/subsessoes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(dados),
    });
    assert.equal(semEvento.status, 404);
  });
});

test("rejeita cupom inválido e código duplicado no mesmo evento", async () => {
  const evento = criarEvento();
  const eventos = new EventoRepositorioMemoria();
  await eventos.salvar(evento);
  const cupomRepositorio = new CupomRepositorioMemoria();
  const app = express();
  app.use(express.json());
  app.use(createCupomRoutes(new CupomControle(new CriarCupom(eventos, cupomRepositorio))));

  await comServidor(app, async (url) => {
    const endpoint = `${url}/eventos/${evento.id}/cupons`;
    const criar = (codigo: string, percentual_desconto: number) => fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ codigo, percentual_desconto, limite_usos: 1 }),
    });

    assert.equal((await criar("A", 20)).status, 400);
    assert.equal((await criar("OUTONO", 101)).status, 400);
    assert.equal((await criar("OUTONO", 20)).status, 201);
    assert.equal((await criar("outono", 10)).status, 409);
  });
});

test("impede reduzir período do evento para fora de uma subsessão existente", async () => {
  const eventos = new EventoRepositorioMemoria();
  const subsessoes = new SubsessaoRepositorioMemoria();
  const evento = criarEvento();
  await eventos.salvar(evento);
  await subsessoes.salvar(Subsessao.create(
    evento.id,
    "Encerramento",
    "Palestra de encerramento",
    TipoSubsessao.PALESTRA,
    "2030-10-10T10:00:00.000Z",
    "2030-10-10T11:00:00.000Z",
    evento.data_hora_inicio,
    evento.data_hora_fim,
  ));
  const app = criarApp(eventos, subsessoes);

  await comServidor(app, async (url) => {
    const response = await fetch(`${url}/eventos/${evento.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data_hora_fim: "2030-02-01T00:00:00.000Z" }),
    });

    assert.equal(response.status, 400);
    assert.equal((await eventos.buscarPorId(evento.id))?.data_hora_fim, evento.data_hora_fim);
  });
});

test("rejeita conflitos do mesmo participante, mas permite horários adjacentes", async () => {
  const usuarios = new UsuarioRepositorioMemoria();
  const inscricoes = new InscricaoRepositorioMemoria(usuarios);
  const subsessoes = new SubsessaoRepositorioMemoria();
  const participacoes = new ParticipacaoSubsessaoRepositorioMemoria(
    usuarios,
    inscricoes,
    subsessoes,
  );
  const evento = criarEvento();
  const usuario = Usuario.create("12345678909", "Participante", "participante@example.test");
  const outroUsuario = Usuario.create("52998224725", "Outro participante", "outro@example.test");
  await usuarios.salvar(usuario);
  await usuarios.salvar(outroUsuario);

  for (const participante of [usuario, outroUsuario]) {
    const reservadoEm = new Date(Date.now() - 30_000);
    const inscricao = Inscricao.create(
      participante.id,
      evento.id,
      crypto.randomUUID(),
      reservadoEm,
    );
    inscricao.confirmarPagamento(new Date(reservadoEm.getTime() + 1_000));
    await inscricoes.salvar(inscricao);
  }

  const sessoes = [
    Subsessao.create(
      evento.id, "A", "Sessão A", TipoSubsessao.PALESTRA,
      "2030-05-10T10:00:00.000Z", "2030-05-10T11:00:00.000Z",
      evento.data_hora_inicio, evento.data_hora_fim,
    ),
    Subsessao.create(
      evento.id, "B", "Sessão B", TipoSubsessao.WORKSHOP,
      "2030-05-10T10:30:00.000Z", "2030-05-10T11:30:00.000Z",
      evento.data_hora_inicio, evento.data_hora_fim,
    ),
    Subsessao.create(
      evento.id, "C", "Sessão C", TipoSubsessao.WORKSHOP,
      "2030-05-10T11:30:00.000Z", "2030-05-10T12:30:00.000Z",
      evento.data_hora_inicio, evento.data_hora_fim,
    ),
  ];
  for (const sessao of sessoes) {
    await subsessoes.salvar(sessao);
  }

  const app = express();
  app.use(express.json());
  app.use(createParticipacaoSubsessaoRoutes(
    new ParticipacaoSubsessaoControle(new InscreverParticipanteSubsessao(participacoes)),
  ));

  await comServidor(app, async (url) => {
    const inscrever = (sessao: Subsessao, participante: Usuario) => fetch(
      `${url}/eventos/${evento.id}/subsessoes/${sessao.id}/inscricoes`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ usuario_id: participante.id }),
      },
    );

    const concorrentes = await Promise.all([
      inscrever(sessoes[0], usuario),
      inscrever(sessoes[1], usuario),
    ]);
    assert.deepEqual(concorrentes.map(({ status }) => status).sort(), [201, 409]);
    const sucesso = concorrentes.find(({ status }) => status === 201);
    assert.ok(sucesso);
    const body = await sucesso.json();
    assert.equal(body.data.usuario_id, usuario.id);
    assert.equal(body.data.evento_id, evento.id);
    assert.ok([sessoes[0].id, sessoes[1].id].includes(body.data.subsessao_id));
    assert.equal((await inscrever(sessoes[2], usuario)).status, 201);
    assert.equal((await inscrever(sessoes[1], outroUsuario)).status, 201);
    assert.equal((await inscrever(sessoes[2], usuario)).status, 409);
  });
});

test("exige inscrição confirmada no evento para entrar em uma subsessão", async () => {
  const usuarios = new UsuarioRepositorioMemoria();
  const inscricoes = new InscricaoRepositorioMemoria(usuarios);
  const subsessoes = new SubsessaoRepositorioMemoria();
  const participacoes = new ParticipacaoSubsessaoRepositorioMemoria(
    usuarios,
    inscricoes,
    subsessoes,
  );
  const evento = criarEvento();
  const usuario = Usuario.create("12345678909", "Participante", "participante@example.test");
  await usuarios.salvar(usuario);
  const sessao = Subsessao.create(
    evento.id,
    "Abertura",
    "Palestra de abertura",
    TipoSubsessao.PALESTRA,
    "2030-05-10T10:00:00.000Z",
    "2030-05-10T11:00:00.000Z",
    evento.data_hora_inicio,
    evento.data_hora_fim,
  );
  await subsessoes.salvar(sessao);

  const app = express();
  app.use(express.json());
  app.use(createParticipacaoSubsessaoRoutes(
    new ParticipacaoSubsessaoControle(new InscreverParticipanteSubsessao(participacoes)),
  ));

  await comServidor(app, async (url) => {
    const response = await fetch(
      `${url}/eventos/${evento.id}/subsessoes/${sessao.id}/inscricoes`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ usuario_id: usuario.id }),
      },
    );

    assert.equal(response.status, 403);
    assert.equal((await participacoes.listarPorUsuario(usuario.id)).length, 0);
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
