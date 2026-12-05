import { describe, it, after } from "node:test";
import assert from "node:assert";
import { randomInt } from "node:crypto";
import { conexaoPostgres } from "../src/infra/bd/postgres/PostgresConexao";
import { UsuarioRepositorioPostgres } from "../src/infra/bd/postgres/UsuarioRepositorioPostgres";
import { Usuario } from "../src/dominio/entidades/Usuario";
import { EstadoInscricao, Inscricao } from "../src/dominio/entidades/Inscricao";
import { EstadoPagamento, Pagamento } from "../src/dominio/entidades/Pagamento";
import { InscricaoEstadoAlteradoError } from "../src/dominio/erros/InscricaoEstadoAlteradoError";
import { FilaEsperaRepositorioPostgres } from "../src/infra/bd/postgres/FilaEsperaRepositorioPostgres";
import { FilaEspera } from "../src/dominio/entidades/FilaEspera";
import { InscricaoRepositorioPostgres } from "../src/infra/bd/postgres/InscricaoRepositorioPostgres";
import { PagamentoRepositorioPostgres } from "../src/infra/bd/postgres/PagamentoRepositorioPostgres";
import { Cupom } from "../src/dominio/entidades/Cupom";
import { CupomRepositorioPostgres } from "../src/infra/bd/postgres/CupomRepositorioPostgres";
import { Evento } from "../src/dominio/entidades/Evento";
import { Subsessao, TipoSubsessao } from "../src/dominio/entidades/Subsessao";
import { EventoRepositorioPostgres } from "../src/infra/bd/postgres/EventoRepositorioPostgres";
import { SubsessaoRepositorioPostgres } from "../src/infra/bd/postgres/SubsessaoRepositorioPostgres";
import { ParticipacaoSubsessao } from "../src/dominio/entidades/ParticipacaoSubsessao";
import { ParticipacaoSubsessaoRepositorioPostgres } from "../src/infra/bd/postgres/ParticipacaoSubsessaoRepositorioPostgres";

describe("Integração PostgreSQL", () => {
  after(async () => {
    await conexaoPostgres.end();
  });

  it("conecta no PostgreSQL e executa query simples", async () => {
    const res = await conexaoPostgres.query("SELECT current_database() as db");
    assert.strictEqual(res.rows[0].db, "flow_events");
  });

  it("persiste e busca um usuário no PostgreSQL", async () => {
    const repo = new UsuarioRepositorioPostgres();
    const usuario = Usuario.create("99988877766", "Teste Postgres", "teste@postgres.com");

    await repo.salvar(usuario);
    const encontrado = await repo.buscarPorId(usuario.id);

    assert.ok(encontrado);
    assert.strictEqual(encontrado?.nome, "Teste Postgres");
    assert.strictEqual(encontrado?.cpf, "99988877766");

    await repo.deletar(usuario.id);
  });

  it("persiste subsessões vinculadas ao evento e lista por horário", async () => {
    const eventos = new EventoRepositorioPostgres();
    const subsessoes = new SubsessaoRepositorioPostgres();
    const evento = Evento.create(
      "Evento com subsessões",
      "Teste de persistência",
      "2030-01-01T00:00:00.000Z",
      "2030-12-31T23:59:59.000Z",
      4,
    );

    try {
      await eventos.salvar(evento);
      await subsessoes.salvar(Subsessao.create(
        evento.id,
        "Segunda sessão",
        "Sessão posterior",
        TipoSubsessao.WORKSHOP,
        "2030-05-10T12:00:00.000Z",
        "2030-05-10T13:00:00.000Z",
        evento.data_hora_inicio,
        evento.data_hora_fim,
      ));
      await subsessoes.salvar(Subsessao.create(
        evento.id,
        "Primeira sessão",
        "Sessão anterior",
        TipoSubsessao.PALESTRA,
        "2030-05-10T10:00:00.000Z",
        "2030-05-10T11:00:00.000Z",
        evento.data_hora_inicio,
        evento.data_hora_fim,
      ));

      const resultado = await subsessoes.listarPorEvento(evento.id);
      assert.deepEqual(resultado.map(({ titulo }) => titulo), [
        "Primeira sessão",
        "Segunda sessão",
      ]);
      assert.ok(resultado.every(({ evento_id }) => evento_id === evento.id));
    } finally {
      await conexaoPostgres.query("DELETE FROM eventos WHERE id = $1", [evento.id]);
    }
  });

  it("impede inscrições simultâneas em subsessões sobrepostas no PostgreSQL", async () => {
    const usuarios = new UsuarioRepositorioPostgres();
    const inscricoes = new InscricaoRepositorioPostgres();
    const eventos = new EventoRepositorioPostgres();
    const subsessoes = new SubsessaoRepositorioPostgres();
    const participacoes = new ParticipacaoSubsessaoRepositorioPostgres();
    const evento = Evento.create(
      "Conflito de subsessões",
      "Teste de conflito de horários",
      "2030-01-01T00:00:00.000Z",
      "2030-12-31T23:59:59.000Z",
      2,
    );
    const usuario = Usuario.create(
      "12345678909",
      "Teste conflito",
      `${evento.id}@example.test`,
    );
    const loteId = crypto.randomUUID();
    const reservadoEm = new Date(Date.now() - 30_000);
    const inscricao = Inscricao.create(
      usuario.id,
      evento.id,
      loteId,
      reservadoEm,
    );
    inscricao.confirmarPagamento(new Date(reservadoEm.getTime() + 1_000));
    const sessaoA = Subsessao.create(
      evento.id,
      "Sessão A",
      "Primeira sessão",
      TipoSubsessao.PALESTRA,
      "2030-05-10T10:00:00.000Z",
      "2030-05-10T11:00:00.000Z",
      evento.data_hora_inicio,
      evento.data_hora_fim,
    );
    const sessaoB = Subsessao.create(
      evento.id,
      "Sessão B",
      "Sessão sobreposta",
      TipoSubsessao.WORKSHOP,
      "2030-05-10T10:30:00.000Z",
      "2030-05-10T11:30:00.000Z",
      evento.data_hora_inicio,
      evento.data_hora_fim,
    );
    const sessaoAdjacente = Subsessao.create(
      evento.id,
      "Sessão C",
      "Sessão consecutiva",
      TipoSubsessao.WORKSHOP,
      "2030-05-10T11:30:00.000Z",
      "2030-05-10T12:30:00.000Z",
      evento.data_hora_inicio,
      evento.data_hora_fim,
    );

    try {
      await usuarios.salvar(usuario);
      await eventos.salvar(evento);
      await conexaoPostgres.query(
        `INSERT INTO lotes (
          id, evento_id, nome, preco, quantidade_total,
          data_hora_inicio_venda, data_hora_fim_venda, criado_em
        ) VALUES ($1, $2, 'Lote de teste', 10, 1, $3, $3::timestamptz + interval '1 day', $3)`,
        [loteId, evento.id, reservadoEm],
      );
      await inscricoes.salvar(inscricao);
      await subsessoes.salvar(sessaoA);
      await subsessoes.salvar(sessaoB);
      await subsessoes.salvar(sessaoAdjacente);

      const criarParticipacao = (sessao: Subsessao) => ParticipacaoSubsessao.create(
        usuario.id,
        evento.id,
        sessao.id,
      );
      const tentativasConcorrentes = await Promise.all([
        participacoes.inscreverAtomica(criarParticipacao(sessaoA)),
        participacoes.inscreverAtomica(criarParticipacao(sessaoB)),
      ]);
      assert.deepEqual(tentativasConcorrentes.sort(), [
        "CONFLITO_HORARIO",
        "REGISTRADA",
      ]);
      assert.equal(
        await participacoes.inscreverAtomica(criarParticipacao(sessaoAdjacente)),
        "REGISTRADA",
      );
      assert.equal(
        (await inscricoes.buscarPorId(inscricao.id))?.estado,
        EstadoInscricao.CONFIRMADA,
      );
    } finally {
      await conexaoPostgres.query("DELETE FROM eventos WHERE id = $1", [evento.id]);
      await conexaoPostgres.query("DELETE FROM usuarios WHERE id = $1", [usuario.id]);
    }
  });

  it("serializa reservas pelo CPF normalizado e rejeita transições fora do prazo", async () => {
    const usuarios = new UsuarioRepositorioPostgres();
    const fila = new FilaEsperaRepositorioPostgres();
    const inscricoes = new InscricaoRepositorioPostgres();
    const eventoId = crypto.randomUUID();
    const lotes = [crypto.randomUUID(), crypto.randomUUID()];
    const cpf = String(randomInt(10_000_000_000, 100_000_000_000));
    const cpfFormatado = cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
    const usuario = Usuario.create(cpfFormatado, "Teste concorrência", `${eventoId}@example.test`);
    const usuarioLegado = Usuario.fromPersistence({
      ...usuario.toPersistence(),
      id: crypto.randomUUID(),
      cpf: cpfFormatado,
      email: `legado-${eventoId}@example.test`,
    });
    const agora = new Date();

    try {
      await usuarios.salvar(usuario);
      await usuarios.salvar(usuarioLegado);
      assert.equal(usuario.cpf, cpf);
      await conexaoPostgres.query(
        `INSERT INTO eventos (id, titulo, data_hora_inicio, data_hora_fim, limite_ingressos_cpf, estado, criado_em)
         VALUES ($1, 'Teste concorrência', $2::timestamptz, $2::timestamptz + interval '1 day', 1, 'PUBLICADO', $2)`,
        [eventoId, agora],
      );
      await conexaoPostgres.query(
        `INSERT INTO lotes (id, evento_id, nome, preco, quantidade_total, data_hora_inicio_venda, data_hora_fim_venda, criado_em)
         SELECT id, $1, 'Lote de teste', 10, 1, $2::timestamptz, $2::timestamptz + interval '1 hour', $2
         FROM unnest($3::varchar[]) AS ids(id)`,
        [eventoId, agora, lotes],
      );
      const resultados = await Promise.all(lotes.map((lote_id, index) => fila.reservarAtomica({
        lote_id,
        evento_id: eventoId,
        usuario_id: index === 0 ? usuario.id : usuarioLegado.id,
        cpf: index === 0 ? usuario.cpf : usuarioLegado.cpf,
        quantidade_total: 1,
        limite_ingressos_cpf: 1,
        reservado_em: agora,
      })));
      assert.deepEqual(resultados.map(({ tipo }) => tipo).sort(), ["LIMITE_CPF_EXCEDIDO", "RESERVA"]);

      const reserva = resultados.find((resultado) => resultado.tipo === "RESERVA");
      assert.ok(reserva?.tipo === "RESERVA");
      assert.equal((await inscricoes.listarPorCpfEEvento(cpfFormatado, eventoId)).length, 1);
      const anterior = await inscricoes.buscarPorId(reserva.inscricao.id);
      assert.ok(anterior);
      reserva.inscricao.confirmarPagamento(agora);
      await inscricoes.atualizar(reserva.inscricao, EstadoInscricao.PENDENTE);
      anterior.expirar(new Date(anterior.expira_em));
      await assert.rejects(inscricoes.atualizar(anterior, EstadoInscricao.PENDENTE), InscricaoEstadoAlteradoError);
      assert.equal((await inscricoes.buscarPorId(anterior.id))?.estado, EstadoInscricao.CONFIRMADA);

      const inicioReserva = new Date(agora.getTime() - 11 * 60_000);
      const expirou = Inscricao.create(usuarioLegado.id, eventoId, reserva.inscricao.lote_id, inicioReserva);
      const pagamentos = new PagamentoRepositorioPostgres();
      const pagamento = Pagamento.create(expirou.id, 1000, crypto.randomUUID(), "BRL", inicioReserva);
      await inscricoes.salvar(expirou);
      await pagamentos.salvar(pagamento);

      const pagoEm = new Date(inicioReserva.getTime() + 60_000);
      expirou.confirmarPagamento(pagoEm);
      pagamento.aprovar(pagoEm);
      await assert.rejects(
        pagamentos.confirmarPagamentoAtomico(pagamento, expirou),
        /reserva expirou antes do processamento/,
      );
      assert.equal((await inscricoes.buscarPorId(expirou.id))?.estado, EstadoInscricao.PENDENTE);
      assert.equal((await pagamentos.buscarPorId(pagamento.id))?.estado, EstadoPagamento.PENDENTE);
      await assert.rejects(
        inscricoes.atualizar(expirou, EstadoInscricao.PENDENTE),
        /expirou antes da confirmação/,
      );
    } finally {
      await conexaoPostgres.query("DELETE FROM eventos WHERE id = $1", [eventoId]);
      await conexaoPostgres.query("DELETE FROM usuarios WHERE id = ANY($1::varchar[])", [[usuario.id, usuarioLegado.id]]);
    }
  });

  it("valida e libera usos de cupom e protege a última vaga em reservas simultâneas", async () => {
    const usuarios = new UsuarioRepositorioPostgres();
    const fila = new FilaEsperaRepositorioPostgres();
    const inscricoes = new InscricaoRepositorioPostgres();
    const cupons = new CupomRepositorioPostgres();
    const eventoId = crypto.randomUUID();
    const loteId = crypto.randomUUID();
    const cpf1 = String(randomInt(10_000_000_000, 100_000_000_000));
    const cpf2 = String(randomInt(10_000_000_000, 100_000_000_000));
    const usuario1 = Usuario.create(cpf1, "Cupom Postgres 1", `${eventoId}-1@example.test`);
    const usuario2 = Usuario.create(cpf2, "Cupom Postgres 2", `${eventoId}-2@example.test`);
    const agora = new Date();
    const preco = {
      cupom_id: "",
      valor_original_centavos: 5000,
      valor_desconto_centavos: 1000,
      valor_final_centavos: 4000,
    };

    try {
      await usuarios.salvar(usuario1);
      await usuarios.salvar(usuario2);
      await conexaoPostgres.query(
        `INSERT INTO eventos (
          id, titulo, data_hora_inicio, data_hora_fim, limite_ingressos_cpf, estado, criado_em
        ) VALUES ($1, 'Cupom Postgres', $2, $2::timestamptz + interval '1 day', 2, 'PUBLICADO', $2)`,
        [eventoId, agora],
      );
      await conexaoPostgres.query(
        `INSERT INTO lotes (
          id, evento_id, nome, preco, quantidade_total,
          data_hora_inicio_venda, data_hora_fim_venda, criado_em
        ) VALUES ($1, $2, 'Lote Cupom', 50, 2, $3, $3::timestamptz + interval '1 hour', $3)`,
        [loteId, eventoId, agora],
      );
      const cupom = Cupom.create(eventoId, `PG${eventoId.replace(/-/g, "").slice(0, 8)}`, 20, 1, agora);
      await cupons.salvar(cupom);
      preco.cupom_id = cupom.id;

      const primeiroResultado = await fila.reservarAtomica({
        usuario_id: usuario1.id,
        evento_id: eventoId,
        lote_id: loteId,
        cpf: usuario1.cpf,
        quantidade_total: 2,
        limite_ingressos_cpf: 2,
        reservado_em: agora,
        preco,
      });
      if (primeiroResultado.tipo !== "RESERVA") {
        assert.fail(`Esperava RESERVA, recebeu ${primeiroResultado.tipo}`);
      }
      assert.equal(primeiroResultado.inscricao.valor_final_centavos, 4000);

      const segundoResultado = await fila.reservarAtomica({
        usuario_id: usuario2.id,
        evento_id: eventoId,
        lote_id: loteId,
        cpf: usuario2.cpf,
        quantidade_total: 2,
        limite_ingressos_cpf: 2,
        reservado_em: agora,
        preco,
      });
      assert.equal(segundoResultado.tipo, "CUPOM_SEM_USOS");

      primeiroResultado.inscricao.cancelar();
      await inscricoes.atualizar(primeiroResultado.inscricao, EstadoInscricao.PENDENTE);
      const depoisDeLiberar = await fila.reservarAtomica({
        usuario_id: usuario2.id,
        evento_id: eventoId,
        lote_id: loteId,
        cpf: usuario2.cpf,
        quantidade_total: 2,
        limite_ingressos_cpf: 2,
        reservado_em: agora,
        preco,
      });
      assert.equal(depoisDeLiberar.tipo, "RESERVA");
      assert.ok(depoisDeLiberar.tipo === "RESERVA");
      depoisDeLiberar.inscricao.cancelar();
      await inscricoes.atualizar(depoisDeLiberar.inscricao, EstadoInscricao.PENDENTE);

      await conexaoPostgres.query("UPDATE cupons SET expira_em = $2 WHERE id = $1", [cupom.id, agora]);
      const tentarReserva = (usuario: Usuario, usarCupom = false, quantidade = 1) => fila.reservarAtomica({
        usuario_id: usuario.id,
        evento_id: eventoId,
        lote_id: loteId,
        cpf: usuario.cpf,
        quantidade_total: quantidade,
        limite_ingressos_cpf: 2,
        reservado_em: agora,
        preco: usarCupom ? preco : undefined,
      });
      assert.equal((await tentarReserva(usuario1, true, 2)).tipo, "CUPOM_INVALIDO");
      await conexaoPostgres.query("UPDATE lotes SET quantidade_total = 1 WHERE id = $1", [loteId]);
      const resultados = await Promise.all([tentarReserva(usuario1), tentarReserva(usuario2)]);
      assert.deepEqual(resultados.map((reserva) => reserva.tipo).sort(), ["FILA_ESPERA", "RESERVA"]);
      assert.equal((await inscricoes.listarPorLote(loteId)).filter((reserva) => reserva.ocupaVagaEm(agora)).length, 1);

      const reserva = resultados.find((resultado) => resultado.tipo === "RESERVA");
      const espera = resultados.find((resultado) => resultado.tipo === "FILA_ESPERA");
      assert.ok(reserva && espera);
      await fila.remover(espera.entrada.id);
      reserva.inscricao.cancelar();
      await inscricoes.atualizar(reserva.inscricao, EstadoInscricao.PENDENTE);

      const primeira = FilaEspera.fromPersistence({
        id: `z-${eventoId.slice(0, 34)}`, usuario_id: usuario1.id,
        evento_id: eventoId, lote_id: loteId, criado_em: agora.toISOString(),
      });
      const segunda = FilaEspera.fromPersistence({
        id: `a-${eventoId.slice(0, 34)}`, usuario_id: usuario2.id,
        evento_id: eventoId, lote_id: loteId, criado_em: agora.toISOString(),
      });
      await fila.salvar(primeira);
      await fila.salvar(segunda);
      assert.deepEqual((await fila.listarPorLoteEmOrdemDeEntrada(loteId)).map((entrada) => entrada.id), [
        primeira.id, segunda.id,
      ]);

      const promover = (entrada: FilaEspera, usuario: Usuario) => fila.promoverAtomica({
        entrada_id: entrada.id,
        usuario_id: usuario.id,
        evento_id: eventoId,
        lote_id: loteId,
        cpf: usuario.cpf,
        quantidade_total: 1,
        limite_ingressos_cpf: 2,
        reservado_em: agora,
      });
      assert.equal(await promover(segunda, usuario2), null);
      assert.equal((await promover(primeira, usuario1))?.usuario_id, usuario1.id);
    } finally {
      await conexaoPostgres.query("DELETE FROM eventos WHERE id = $1", [eventoId]);
      await conexaoPostgres.query(
        "DELETE FROM usuarios WHERE id = ANY($1::varchar[])",
        [[usuario1.id, usuario2.id]],
      );
    }
  });
});
