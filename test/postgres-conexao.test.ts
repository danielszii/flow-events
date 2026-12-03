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
import { InscricaoRepositorioPostgres } from "../src/infra/bd/postgres/InscricaoRepositorioPostgres";
import { PagamentoRepositorioPostgres } from "../src/infra/bd/postgres/PagamentoRepositorioPostgres";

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
});
