import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { ReservarInscricao } from "../src/aplicacao/usecase/inscricao/ReservarInscricao";
import { CancelarInscricao } from "../src/aplicacao/usecase/inscricao/CancelarInscricao";
import { ExpirarInscricoesPendentes } from "../src/aplicacao/usecase/inscricao/ExpirarInscricoesPendentes";
import { PromoverFilaEspera } from "../src/aplicacao/usecase/inscricao/PromoverFilaEspera";
import { ConfirmarInscricao } from "../src/aplicacao/usecase/inscricao/ConfirmarInscricao";
import { CriarPagamento } from "../src/aplicacao/usecase/inscricao/CriarPagamento";
import { IniciarPagamentoReserva } from "../src/aplicacao/usecase/inscricao/IniciarPagamentoReserva";
import { ConfirmarPagamentoManual } from "../src/aplicacao/usecase/inscricao/ConfirmarPagamentoManual";
import { ReservaInscricaoError } from "../src/aplicacao/erros/ReservaInscricaoError";
import { EstadoEvento, Evento } from "../src/dominio/entidades/Evento";
import { Inscricao } from "../src/dominio/entidades/Inscricao";
import { FilaEspera } from "../src/dominio/entidades/FilaEspera";
import { Cupom } from "../src/dominio/entidades/Cupom";
import { Lote } from "../src/dominio/entidades/Lote";
import { Usuario } from "../src/dominio/entidades/Usuario";
import { EventoRepositorio } from "../src/dominio/repositorios/EventoRepositorio";
import { InscricaoRepositorio } from "../src/dominio/repositorios/InscricaoRepositorio";
import { FilaEsperaRepositorio } from "../src/dominio/repositorios/FilaEsperaRepositorio";
import { FilaEsperaRepositorioMemoria } from "../src/infra/bd/memoria/FilaEsperaRepositorioMemoria";
import { LoteRepositorio } from "../src/dominio/repositorios/LoteRepositorio";
import { UsuarioRepositorio } from "../src/dominio/repositorios/UsuarioRepositorio";
import { PagamentoRepositorioMemoria } from "../src/infra/bd/memoria/PagamentoRepositorioMemoria";
import { CupomRepositorioMemoria } from "../src/infra/bd/memoria/CupomRepositorioMemoria";
import { InscricaoControle } from "../src/infra/web/express/controle/InscricaoControle";
import { createInscricaoRoutes } from "../src/infra/web/express/routes/InscricaoRoutes";

const agora = new Date("2030-01-15T12:00:00.000Z");

function criarContexto(precoLote = 50, falharPersistenciaPagamento = false) {
  const usuario = Usuario.create("12345678901", "Ana", "ana@example.com");
  const evento = Evento.create(
    "Evento",
    "Descrição",
    "2030-01-01T00:00:00.000Z",
    "2030-12-31T23:59:59.000Z",
    2,
  );
  evento.publicar();
  const lote = Lote.create(
    evento.id,
    "Lote 1",
    precoLote,
    2,
    "2030-01-01T00:00:00.000Z",
    "2030-02-01T00:00:00.000Z",
  );

  const usuarios = new Map([[usuario.id, usuario]]);
  const eventos = new Map([[evento.id, evento]]);
  const lotes = new Map([[lote.id, lote]]);
  const inscricoes: Inscricao[] = [];
  const entradasFila: FilaEspera[] = [];
  const cupomRepositorio = new CupomRepositorioMemoria();

  const usuarioRepositorio: UsuarioRepositorio = {
    buscarPorId: async (id) => usuarios.get(id) ?? null,
    listar: async () => [...usuarios.values()],
    salvar: async (value) => { usuarios.set(value.id, value); },
    deletar: async (id) => { usuarios.delete(id); },
    atualizar: async (value) => { usuarios.set(value.id, value); },
  };
  const eventoRepositorio: EventoRepositorio = {
    buscarPorId: async (id) => eventos.get(id) ?? null,
    listar: async () => [...eventos.values()],
    salvar: async (value) => { eventos.set(value.id, value); },
    remover: async (id) => eventos.delete(id),
    atualizar: async (value) => { eventos.set(value.id, value); },
  };
  const loteRepositorio: LoteRepositorio = {
    buscarPorId: async (id) => lotes.get(id) ?? null,
    listarPorEvento: async (eventoId) => [...lotes.values()].filter((value) => value.evento_id === eventoId),
    salvar: async (value) => { lotes.set(value.id, value); },
  };
  const inscricaoRepositorio: InscricaoRepositorio = {
    buscarPorId: async (id) => {
      const inscricao = inscricoes.find((value) => value.id === id);
      return inscricao ? Inscricao.fromPersistence(inscricao.toPersistence()) : null;
    },
    listarPorUsuario: async (usuarioId) => inscricoes.filter((value) => value.usuario_id === usuarioId),
    listarPorCpfEEvento: async (cpf, eventoId) => {
      const usuarioIds = [...usuarios.values()]
        .filter((value) => value.cpf === cpf)
        .map((value) => value.id);
      return inscricoes.filter((value) => (
        value.evento_id === eventoId && usuarioIds.includes(value.usuario_id)
      ));
    },
    listarPorLote: async (loteId) => inscricoes.filter((value) => value.lote_id === loteId),
    listarPendentesExpiradas: async (ate) => inscricoes.filter((value) => (
      value.estado === "PENDENTE" && new Date(value.expira_em).getTime() <= ate.getTime()
    )).map((value) => Inscricao.fromPersistence(value.toPersistence())),
    salvar: async (value) => { inscricoes.push(value); },
    atualizar: async (value) => {
      const index = inscricoes.findIndex((item) => item.id === value.id);
      if (index >= 0) {
        const anterior = inscricoes[index];
        if (anterior.cupom_id && anterior.estado === "PENDENTE") {
          if (value.estado === "CONFIRMADA") {
            await cupomRepositorio.confirmarUso(value.id);
          } else if (value.estado === "CANCELADA" || value.estado === "EXPIRADA") {
            await cupomRepositorio.liberarUso("INSCRICAO", value.id);
          }
        }
        inscricoes[index] = value;
      }
    },
  };
  const filaEsperaRepositorio: FilaEsperaRepositorio = {
    buscarPorUsuarioELote: async (usuarioId, loteId) => (
      entradasFila.find((entrada) => (
        entrada.usuario_id === usuarioId && entrada.lote_id === loteId
      )) ?? null
    ),
    listarPorLoteEmOrdemDeEntrada: async (loteId) => entradasFila
      .filter((entrada) => entrada.lote_id === loteId),
    salvar: async (entrada) => { entradasFila.push(entrada); },
    remover: async (id) => {
      const index = entradasFila.findIndex((entrada) => entrada.id === id);
      if (index < 0) throw new Error(`Entrada de fila ${id} não encontrada`);
      entradasFila.splice(index, 1);
    },
    reservarAtomica: async (input) => {
      const existente = entradasFila.find((entrada) => (
        entrada.usuario_id === input.usuario_id && entrada.lote_id === input.lote_id
      ));
      if (existente) {
        return { tipo: "JA_NA_FILA" };
      }

      const ocupadas = inscricoes.filter((inscricao) => (
        inscricao.lote_id === input.lote_id
        && inscricao.ocupaVagaEm(input.reservado_em)
      )).length;
      const usuarioIdsDoCpf = [...usuarios.values()]
        .filter((value) => value.cpf === input.cpf)
        .map((value) => value.id);
      const cpfAtivo = inscricoes.filter((inscricao) => (
        inscricao.evento_id === input.evento_id
        && usuarioIdsDoCpf.includes(inscricao.usuario_id)
        && inscricao.ocupaVagaEm(input.reservado_em)
      )).length;

      if (cpfAtivo >= input.limite_ingressos_cpf) {
        return { tipo: "LIMITE_CPF_EXCEDIDO" };
      }
      if (
        entradasFila.some((entrada) => entrada.lote_id === input.lote_id)
        || ocupadas >= input.quantidade_total
      ) {
        const entrada = FilaEspera.create(
          input.usuario_id,
          input.evento_id,
          input.lote_id,
          input.reservado_em,
          input.preco,
        );
        if (input.preco?.cupom_id) {
          const reservado = await cupomRepositorio.reservarUso(
            input.preco.cupom_id,
            "FILA_ESPERA",
            entrada.id,
          );
          if (!reservado) return { tipo: "CUPOM_SEM_USOS" };
        }
        entradasFila.push(entrada);
        return { tipo: "FILA_ESPERA", entrada };
      }

      const inscricao = Inscricao.create(
        input.usuario_id,
        input.evento_id,
        input.lote_id,
        input.reservado_em,
        input.preco,
      );
      if (input.preco?.cupom_id) {
        const reservado = await cupomRepositorio.reservarUso(
          input.preco.cupom_id,
          "INSCRICAO",
          inscricao.id,
        );
        if (!reservado) return { tipo: "CUPOM_SEM_USOS" };
      }
      inscricoes.push(inscricao);
      return { tipo: "RESERVA", inscricao };
    },
    promoverAtomica: async (input) => {
      const primeiraEntrada = entradasFila.find((entrada) => entrada.lote_id === input.lote_id);
      if (!primeiraEntrada || primeiraEntrada.id !== input.entrada_id) return null;
      const index = entradasFila.findIndex((entrada) => entrada.id === primeiraEntrada.id);

      const ocupadas = inscricoes.filter((inscricao) => (
        inscricao.lote_id === input.lote_id
        && inscricao.ocupaVagaEm(input.reservado_em)
      )).length;
      if (ocupadas >= input.quantidade_total) return null;

      const usuarioIdsDoCpf = [...usuarios.values()]
        .filter((value) => value.cpf === input.cpf)
        .map((value) => value.id);
      const cpfAtivo = inscricoes.filter((inscricao) => (
        inscricao.evento_id === input.evento_id
        && usuarioIdsDoCpf.includes(inscricao.usuario_id)
        && inscricao.ocupaVagaEm(input.reservado_em)
      )).length;
      if (cpfAtivo >= input.limite_ingressos_cpf) return null;

      const inscricao = Inscricao.create(
        input.usuario_id,
        input.evento_id,
        input.lote_id,
        input.reservado_em,
        primeiraEntrada.valor_original_centavos === null
          || primeiraEntrada.valor_desconto_centavos === null
          || primeiraEntrada.valor_final_centavos === null
          ? undefined
          : {
            cupom_id: primeiraEntrada.cupom_id,
            valor_original_centavos: primeiraEntrada.valor_original_centavos,
            valor_desconto_centavos: primeiraEntrada.valor_desconto_centavos,
            valor_final_centavos: primeiraEntrada.valor_final_centavos,
          },
      );
      if (primeiraEntrada.cupom_id) {
        const transferido = await cupomRepositorio.transferirUsoParaInscricao(
          primeiraEntrada.id,
          inscricao.id,
        );
        if (!transferido) {
          throw new Error(`Uso do cupom da entrada ${primeiraEntrada.id} não foi encontrado`);
        }
      }
      inscricoes.push(inscricao);
      entradasFila.splice(index, 1);
      return inscricao;
    },
  };
  const pagamentoRepositorio = new PagamentoRepositorioMemoria(inscricaoRepositorio);
  if (falharPersistenciaPagamento) {
    const salvar = pagamentoRepositorio.salvar.bind(pagamentoRepositorio);
    pagamentoRepositorio.salvar = async (pagamento) => {
      pagamentoRepositorio.salvar = salvar;
      throw new Error(`Falha ao salvar o pagamento ${pagamento.id}`);
    };
  }
  const criarPagamento = new CriarPagamento(
    inscricaoRepositorio,
    loteRepositorio,
    pagamentoRepositorio,
    () => agora,
  );
  const confirmarInscricao = new ConfirmarInscricao(inscricaoRepositorio, () => agora);
  const pagamentoReserva = new IniciarPagamentoReserva(
    inscricaoRepositorio,
    loteRepositorio,
    criarPagamento,
    confirmarInscricao,
  );
  const promotorFilaEspera = new PromoverFilaEspera(
    inscricaoRepositorio,
    filaEsperaRepositorio,
    loteRepositorio,
    usuarioRepositorio,
    eventoRepositorio,
    pagamentoReserva,
    () => agora,
  );

  return {
    usuario,
    evento,
    lote,
    usuarios,
    eventos,
    lotes,
    inscricoes,
    entradasFila,
    cupomRepositorio,
    filaEsperaRepositorio,
    inscricaoRepositorio,
    pagamentoRepositorio,
    pagamentoReserva,
    promotorFilaEspera,
    useCase: new ReservarInscricao(
      usuarioRepositorio,
      eventoRepositorio,
      loteRepositorio,
      inscricaoRepositorio,
      filaEsperaRepositorio,
      promotorFilaEspera,
      () => agora,
      cupomRepositorio,
    ),
  };
}

function esperarErro(
  promise: Promise<unknown>,
  codigo: ReservaInscricaoError["codigo"],
): Promise<void> {
  return assert.rejects(promise, (error: unknown) => (
    error instanceof ReservaInscricaoError && error.codigo === codigo
  ));
}

test("reserva ingresso para evento publicado e lote com vendas abertas", async () => {
  const contexto = criarContexto();

  const resultado = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });

  assert.equal(resultado.estado, "PENDENTE");
  assert.equal(resultado.expira_em, "2030-01-15T12:10:00.000Z");
  assert.equal(contexto.inscricoes.length, 1);
});

test("aplica cupom percentual ao preço e reserva o uso até o pagamento", async () => {
  const contexto = criarContexto();
  const cupom = Cupom.create(contexto.evento.id, "DESCONTO20", 20, 1, agora);
  await contexto.cupomRepositorio.salvar(cupom);

  const resultado = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: " desconto20 ",
  });
  assert.equal(resultado.tipo, "RESERVA");
  assert.equal(resultado.valor_original_centavos, 5000);
  assert.equal(resultado.valor_desconto_centavos, 1000);
  assert.equal(resultado.valor_final_centavos, 4000);

  const inscricao = await contexto.inscricaoRepositorio.buscarPorId(resultado.id);
  assert.equal(inscricao?.cupom_id, cupom.id);
  assert.equal(inscricao?.valor_final_centavos, 4000);
  const pagamento = await contexto.pagamentoReserva.execute({ inscricao_id: resultado.id });
  assert.equal(pagamento.pagamento?.valor_centavos, 4000);
  const confirmacao = await new ConfirmarPagamentoManual(
    contexto.pagamentoRepositorio,
    contexto.inscricaoRepositorio,
    () => new Date("2030-01-15T12:01:00.000Z"),
  ).execute({ pagamento_id: pagamento.pagamento?.id ?? "" });
  assert.equal(confirmacao.inscricao_estado, "CONFIRMADA");
  await new CancelarInscricao(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => agora,
  ).execute({ id: resultado.id });

  const outroUsuario = Usuario.create("12345678909", "Eva", "eva@example.com");
  contexto.usuarios.set(outroUsuario.id, outroUsuario);
  await esperarErro(contexto.useCase.execute({
    usuario_id: outroUsuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  }), "CUPOM_SEM_USOS");
});

test("rejeita cupom inativo ou vencido no instante da reserva", async () => {
  const contexto = criarContexto();
  const criadoEm = new Date(agora.getTime() - 60_000);
  const inativo = Cupom.create(contexto.evento.id, "INATIVO", 20, 1, criadoEm, { ativo: false });
  const vencido = Cupom.create(contexto.evento.id, "VENCIDO", 20, 1, criadoEm, { expira_em: agora.toISOString() });

  for (const cupom of [inativo, vencido]) {
    await contexto.cupomRepositorio.salvar(cupom);
    await esperarErro(contexto.useCase.execute({
      usuario_id: contexto.usuario.id,
      evento_id: contexto.evento.id,
      lote_id: contexto.lote.id,
      cupom_codigo: cupom.codigo,
    }), "CUPOM_INVALIDO");
  }
  assert.equal(contexto.inscricoes.length, 0);
});

test("rejeita cupom cadastrado para outro evento", async () => {
  const contexto = criarContexto();
  const outroEvento = Evento.create(
    "Outro evento",
    "Descrição",
    "2030-01-01T00:00:00.000Z",
    "2030-12-31T23:59:59.000Z",
    2,
  );
  const cupom = Cupom.create(outroEvento.id, "OUTROEVENTO", 10, 5, agora);
  await contexto.cupomRepositorio.salvar(cupom);

  await esperarErro(contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  }), "CUPOM_INVALIDO");
});

test("guarda o cupom na fila e aplica o desconto quando a inscrição é promovida", async () => {
  const contexto = criarContexto();
  const cupom = Cupom.create(contexto.evento.id, "FILA25", 25, 1, agora);
  await contexto.cupomRepositorio.salvar(cupom);
  const usuarioFila = Usuario.create("12345678910", "Fabi", "fabi@example.com");
  contexto.usuarios.set(usuarioFila.id, usuarioFila);
  const primeiraOcupacao = Inscricao.create(
    "ocupante-1",
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:50:00Z"),
  );
  primeiraOcupacao.confirmarPagamento(new Date("2030-01-15T11:51:00Z"));
  const segundaOcupacao = Inscricao.create(
    "ocupante-2",
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:52:00Z"),
  );
  segundaOcupacao.confirmarPagamento(new Date("2030-01-15T11:53:00Z"));
  contexto.inscricoes.push(primeiraOcupacao, segundaOcupacao);

  const aguardando = await contexto.useCase.execute({
    usuario_id: usuarioFila.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  });
  assert.equal(aguardando.tipo, "FILA_ESPERA");
  assert.equal(aguardando.valor_original_centavos, 5000);
  assert.equal(aguardando.valor_desconto_centavos, 1250);
  assert.equal(aguardando.valor_final_centavos, 3750);

  const outroUsuario = Usuario.create("12345678911", "Gabi", "gabi@example.com");
  contexto.usuarios.set(outroUsuario.id, outroUsuario);
  await esperarErro(contexto.useCase.execute({
    usuario_id: outroUsuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  }), "CUPOM_SEM_USOS");

  const cancelamento = await new CancelarInscricao(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => agora,
  ).execute({ id: primeiraOcupacao.id });
  assert.ok(cancelamento.inscricao_promovida_id);
  const promovida = await contexto.inscricaoRepositorio.buscarPorId(
    cancelamento.inscricao_promovida_id ?? "",
  );
  assert.equal(promovida?.usuario_id, usuarioFila.id);
  assert.equal(promovida?.cupom_id, cupom.id);
  assert.equal(promovida?.valor_final_centavos, 3750);
  assert.equal(
    (await contexto.pagamentoRepositorio.buscarPendentePorInscricao(promovida?.id ?? ""))
      ?.valor_centavos,
    3750,
  );

  await new CancelarInscricao(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => agora,
  ).execute({ id: promovida?.id ?? "" });
  const terceiroUsuario = Usuario.create("12345678912", "Hugo", "hugo@example.com");
  contexto.usuarios.set(terceiroUsuario.id, terceiroUsuario);
  const novaReserva = await contexto.useCase.execute({
    usuario_id: terceiroUsuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  });
  assert.equal(novaReserva.tipo, "RESERVA");
  assert.equal(novaReserva.valor_final_centavos, 3750);
});

test("cupom de 100 por cento confirma inscrição sem criar cobrança", async () => {
  const contexto = criarContexto();
  const cupom = Cupom.create(contexto.evento.id, "GRATIS100", 100, 1, agora);
  await contexto.cupomRepositorio.salvar(cupom);

  const reserva = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  });
  assert.equal(reserva.tipo, "RESERVA");
  assert.equal(reserva.valor_final_centavos, 0);

  const pagamento = await contexto.pagamentoReserva.execute({ inscricao_id: reserva.id });
  assert.equal(pagamento.inscricao_estado, "CONFIRMADA");
  assert.equal(pagamento.pagamento, null);
});

test("expiração libera o uso reservado do cupom", async () => {
  const contexto = criarContexto();
  const cupom = Cupom.create(contexto.evento.id, "EXPIRA10", 10, 1, agora);
  await contexto.cupomRepositorio.salvar(cupom);
  const reserva = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  });

  const expiracao = await new ExpirarInscricoesPendentes(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => new Date("2030-01-15T12:11:00.000Z"),
  ).execute();
  assert.equal(expiracao.quantidade_expirada, 1);
  assert.equal(
    (await contexto.inscricaoRepositorio.buscarPorId(reserva.id))?.estado,
    "EXPIRADA",
  );

  const outroUsuario = Usuario.create("12345678913", "Ivo", "ivo@example.com");
  contexto.usuarios.set(outroUsuario.id, outroUsuario);
  const novaReserva = await contexto.useCase.execute({
    usuario_id: outroUsuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
    cupom_codigo: cupom.codigo,
  });
  assert.equal(novaReserva.tipo, "RESERVA");
});

test("rejeita usuário inexistente", async () => {
  const contexto = criarContexto();

  await esperarErro(contexto.useCase.execute({
    usuario_id: "inexistente",
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  }), "USUARIO_NAO_ENCONTRADO");
});

test("rejeita evento que não está publicado", async () => {
  const contexto = criarContexto();
  const rascunho = Evento.create("Rascunho", "Descrição", "2030-01-01", "2030-12-31", 2);
  const loteRascunho = Lote.create(
    rascunho.id,
    "Lote do rascunho",
    50,
    2,
    "2030-01-01T00:00:00.000Z",
    "2030-02-01T00:00:00.000Z",
  );
  contexto.eventos.set(rascunho.id, rascunho);
  contexto.lotes.set(loteRascunho.id, loteRascunho);

  await esperarErro(contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: rascunho.id,
    lote_id: loteRascunho.id,
  }), "EVENTO_NAO_PUBLICADO");
});

test("rejeita lote associado a outro evento", async () => {
  const contexto = criarContexto();
  const outroLote = Lote.create(
    "outro-evento",
    "Outro lote",
    50,
    2,
    "2030-01-01T00:00:00.000Z",
    "2030-02-01T00:00:00.000Z",
  );
  contexto.lotes.set(outroLote.id, outroLote);

  await esperarErro(contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: outroLote.id,
  }), "LOTE_NAO_PERTENCE_AO_EVENTO");
});

test("rejeita lote fora do período de vendas", async () => {
  const contexto = criarContexto();
  const closedLot = Lote.create(
    contexto.evento.id,
    "Lote encerrado",
    50,
    2,
    "2030-01-01T00:00:00.000Z",
    "2030-01-10T00:00:00.000Z",
  );
  const useCase = new ReservarInscricao(
    {
      buscarPorId: async () => contexto.usuario,
      listar: async () => [contexto.usuario],
      salvar: async () => {},
      deletar: async () => {},
      atualizar: async () => {},
    },
    {
      buscarPorId: async () => contexto.evento,
      listar: async () => [contexto.evento],
      salvar: async () => {},
      remover: async () => true,
      atualizar: async () => {},
    },
    {
      buscarPorId: async () => closedLot,
      listarPorEvento: async () => [closedLot],
      salvar: async () => {},
    },
    {
      buscarPorId: async () => null,
      listarPorUsuario: async () => [],
      listarPorCpfEEvento: async () => [],
      listarPorLote: async () => [],
      listarPendentesExpiradas: async () => [],
      salvar: async () => {},
      atualizar: async () => {},
    },
    {
      buscarPorUsuarioELote: async () => null,
      listarPorLoteEmOrdemDeEntrada: async () => [],
      salvar: async () => {},
      remover: async () => {},
      reservarAtomica: async (input) => ({
        tipo: "FILA_ESPERA",
        entrada: FilaEspera.create(
          input.usuario_id,
          input.evento_id,
          input.lote_id,
          input.reservado_em,
        ),
      }),
      promoverAtomica: async () => null,
    },
    { execute: async () => null },
    () => agora,
  );

  await esperarErro(useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: closedLot.id,
  }), "VENDAS_FECHADAS");
});

test("adiciona à fila quando não há capacidade no lote", async () => {
  const contexto = criarContexto();
  contexto.inscricoes.push(
    Inscricao.create("outro-usuario", contexto.evento.id, contexto.lote.id, new Date("2030-01-15T11:55:00Z")),
    Inscricao.create("outro-usuario-2", contexto.evento.id, contexto.lote.id, new Date("2030-01-15T11:56:00Z")),
  );

  const resultado = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });

  assert.equal(resultado.tipo, "FILA_ESPERA");
  assert.equal(resultado.estado, "AGUARDANDO");
  assert.equal(contexto.inscricoes.length, 2);
  assert.equal(contexto.entradasFila.length, 1);
});

test("promove a primeira pessoa da fila após cancelamento e cria uma reserva", async () => {
  const contexto = criarContexto();
  const usuarioFila = Usuario.create("12345678902", "Bia", "bia@example.com");
  const usuarioSeguinte = Usuario.create("12345678903", "Caio", "caio@example.com");
  contexto.usuarios.set(usuarioFila.id, usuarioFila);
  contexto.usuarios.set(usuarioSeguinte.id, usuarioSeguinte);
  const cancelada = Inscricao.create(
    contexto.usuario.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:55:00Z"),
  );
  const ocupada = Inscricao.create(
    "outro-usuario",
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:56:00Z"),
  );
  contexto.inscricoes.push(cancelada, ocupada);
  const entradaSeguinte = FilaEspera.create(
    usuarioSeguinte.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:53:00Z"),
  );
  const primeiraEntrada = FilaEspera.create(
    usuarioFila.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:52:00Z"),
  );
  contexto.entradasFila.push(primeiraEntrada, entradaSeguinte);

  const resultado = await new CancelarInscricao(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => agora,
  ).execute({ id: cancelada.id });

  const inscricaoPromovidaId = resultado.inscricao_promovida_id;
  assert.ok(inscricaoPromovidaId);
  assert.deepEqual(contexto.entradasFila.map((entrada) => entrada.id), [entradaSeguinte.id]);
  const promovida = await contexto.inscricaoRepositorio.buscarPorId(inscricaoPromovidaId);
  assert.equal(promovida?.usuario_id, usuarioFila.id);
  assert.equal(promovida?.estado, "PENDENTE");
  assert.equal(promovida?.expira_em, "2030-01-15T12:10:00.000Z");
  assert.ok(await contexto.pagamentoRepositorio
    .buscarPorChaveIdempotencia(`reserva-${inscricaoPromovidaId}`));
});

test("mantém a entrada na fila quando o evento é cancelado ou a venda acaba", async () => {
  for (const motivo of ["evento cancelado", "venda encerrada"]) {
    const contexto = criarContexto();
    const entrada = FilaEspera.create(contexto.usuario.id, contexto.evento.id, contexto.lote.id, agora);
    await contexto.filaEsperaRepositorio.salvar(entrada);
    if (motivo === "evento cancelado") {
      contexto.evento.cancelar();
    } else {
      contexto.lotes.set(contexto.lote.id, Lote.fromPersistence({
        ...contexto.lote.toPersistence(),
        data_hora_fim_venda: agora.toISOString(),
      }));
    }

    assert.equal(await contexto.promotorFilaEspera.execute({ lote_id: contexto.lote.id }), null, motivo);
    assert.deepEqual(contexto.entradasFila.map(({ id }) => id), [entrada.id]);
    assert.equal(contexto.inscricoes.length, 0);
  }
});

test("promove da fila ao cancelar uma reserva pendente já expirada", async () => {
  const contexto = criarContexto();
  const usuarioFila = Usuario.create("12345678908", "Dani", "dani@example.com");
  contexto.usuarios.set(usuarioFila.id, usuarioFila);
  const pendenteExpirada = Inscricao.create(
    contexto.usuario.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:50:00Z"),
  );
  const ocupada = Inscricao.create(
    "outro-usuario",
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:51:00Z"),
  );
  contexto.inscricoes.push(pendenteExpirada, ocupada);
  const entradaFila = FilaEspera.create(
    usuarioFila.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:52:00Z"),
  );
  contexto.entradasFila.push(entradaFila);

  const resultado = await new CancelarInscricao(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => agora,
  ).execute({ id: pendenteExpirada.id });

  assert.equal(resultado.estado, "CANCELADA");
  assert.ok(resultado.inscricao_promovida_id);
  assert.deepEqual(contexto.entradasFila, []);
  const promovida = await contexto.inscricaoRepositorio.buscarPorId(
    resultado.inscricao_promovida_id,
  );
  assert.equal(promovida?.usuario_id, usuarioFila.id);
  assert.equal(promovida?.estado, "PENDENTE");
});

function adicionarFilaComPrimeiraPessoaInelegivel(
  contexto: ReturnType<typeof criarContexto>,
): { primeira: FilaEspera; seguinte: FilaEspera } {
  const usuarioInelegivel = Usuario.create(
    "12345678906",
    "Fila bloqueada",
    "fila-bloqueada@example.com",
  );
  const usuarioSeguinte = Usuario.create(
    "12345678907",
    "Fila seguinte",
    "fila-seguinte@example.com",
  );
  contexto.usuarios.set(usuarioInelegivel.id, usuarioInelegivel);
  contexto.usuarios.set(usuarioSeguinte.id, usuarioSeguinte);

  for (let index = 0; index < contexto.evento.limite_ingressos_cpf; index += 1) {
    const ativa = Inscricao.create(
      usuarioInelegivel.id,
      contexto.evento.id,
      "outro-lote-do-evento",
      new Date(`2030-01-15T11:${40 + index}:00.000Z`),
    );
    ativa.confirmarPagamento(new Date(`2030-01-15T11:${41 + index}:00.000Z`));
    contexto.inscricoes.push(ativa);
  }

  const primeira = FilaEspera.create(
    usuarioInelegivel.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:52:00.000Z"),
  );
  const seguinte = FilaEspera.create(
    usuarioSeguinte.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:53:00.000Z"),
  );
  contexto.entradasFila.push(primeira, seguinte);
  return { primeira, seguinte };
}

test("FIFO estrita não pula a primeira pessoa inelegível da fila", async () => {
  const contexto = criarContexto();
  const { primeira, seguinte } = adicionarFilaComPrimeiraPessoaInelegivel(contexto);

  const promovida = await contexto.promotorFilaEspera.execute({
    lote_id: contexto.lote.id,
  });

  assert.equal(promovida, null);
  assert.deepEqual(
    (await contexto.filaEsperaRepositorio.listarPorLoteEmOrdemDeEntrada(contexto.lote.id))
      .map((entrada) => entrada.id),
    [primeira.id, seguinte.id],
  );
});

test("nova reserva entra no fim da fila se a primeira pessoa estiver inelegível", async () => {
  const contexto = criarContexto();
  const { primeira, seguinte } = adicionarFilaComPrimeiraPessoaInelegivel(contexto);

  const resultado = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });

  assert.equal(resultado.tipo, "FILA_ESPERA");
  assert.equal(contexto.inscricoes.some((inscricao) => (
    inscricao.usuario_id === contexto.usuario.id
    && inscricao.lote_id === contexto.lote.id
  )), false);
  assert.deepEqual(
    (await contexto.filaEsperaRepositorio.listarPorLoteEmOrdemDeEntrada(contexto.lote.id))
      .map((entrada) => entrada.id),
    [primeira.id, seguinte.id, resultado.id],
  );
});

test("preserva a ordem de entrada quando os horários são iguais", async () => {
  const repositorio = new FilaEsperaRepositorioMemoria();
  const criadoEm = "2030-01-15T11:52:00.000Z";
  await repositorio.salvar(FilaEspera.fromPersistence({
    id: "entrada-z",
    usuario_id: "usuario-z",
    evento_id: "evento-1",
    lote_id: "lote-1",
    criado_em: criadoEm,
  }));
  await repositorio.salvar(FilaEspera.fromPersistence({
    id: "entrada-a",
    usuario_id: "usuario-a",
    evento_id: "evento-1",
    lote_id: "lote-1",
    criado_em: criadoEm,
  }));

  const fila = await repositorio.listarPorLoteEmOrdemDeEntrada("lote-1");

  assert.deepEqual(fila.map((entrada) => entrada.id), ["entrada-z", "entrada-a"]);
});

test("repositório em memória impede promover diretamente quem não está na frente", async () => {
  const repositorio = new FilaEsperaRepositorioMemoria();
  const primeira = FilaEspera.create(
    "usuario-primeiro",
    "evento-1",
    "lote-1",
    new Date("2030-01-15T11:52:00.000Z"),
  );
  const seguinte = FilaEspera.create(
    "usuario-seguinte",
    "evento-1",
    "lote-1",
    new Date("2030-01-15T11:53:00.000Z"),
  );
  await repositorio.salvar(primeira);
  await repositorio.salvar(seguinte);

  const resultado = await repositorio.promoverAtomica({
    entrada_id: seguinte.id,
    usuario_id: seguinte.usuario_id,
    evento_id: seguinte.evento_id,
    lote_id: seguinte.lote_id,
    cpf: "12345678901",
    quantidade_total: 1,
    limite_ingressos_cpf: 1,
    reservado_em: new Date("2030-01-15T12:00:00.000Z"),
  });

  assert.equal(resultado, null);
  assert.deepEqual(
    (await repositorio.listarPorLoteEmOrdemDeEntrada("lote-1")).map((entrada) => entrada.id),
    [primeira.id, seguinte.id],
  );
});

test("nova reserva não ultrapassa quem já está na fila", async () => {
  const contexto = criarContexto();
  const usuarioFila = Usuario.create("12345678904", "Dani", "dani@example.com");
  const usuarioNovo = Usuario.create("12345678905", "Eva", "eva@example.com");
  contexto.usuarios.set(usuarioFila.id, usuarioFila);
  contexto.usuarios.set(usuarioNovo.id, usuarioNovo);
  contexto.inscricoes.push(Inscricao.create(
    "outro-usuario",
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:56:00Z"),
  ));
  contexto.entradasFila.push(FilaEspera.create(
    usuarioFila.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:52:00Z"),
  ));

  const resultado = await contexto.useCase.execute({
    usuario_id: usuarioNovo.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });

  assert.equal(resultado.tipo, "FILA_ESPERA");
  assert.equal(contexto.inscricoes.some((inscricao) => (
    inscricao.usuario_id === usuarioFila.id && inscricao.estado === "PENDENTE"
  )), true);
  assert.equal(contexto.entradasFila.length, 1);
  assert.equal(contexto.entradasFila[0].usuario_id, usuarioNovo.id);
});

test("promove da fila ao expirar uma reserva pendente", async () => {
  const contexto = criarContexto();
  const usuarioFila = Usuario.create("12345678903", "Caio", "caio@example.com");
  contexto.usuarios.set(usuarioFila.id, usuarioFila);
  const vencida = Inscricao.create(
    contexto.usuario.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:50:00Z"),
  );
  const ocupada = Inscricao.create(
    "outro-usuario",
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:51:00Z"),
  );
  contexto.inscricoes.push(vencida, ocupada);
  contexto.entradasFila.push(FilaEspera.create(
    usuarioFila.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:52:00Z"),
  ));

  const resultado = await new ExpirarInscricoesPendentes(
    contexto.inscricaoRepositorio,
    contexto.promotorFilaEspera,
    () => agora,
  ).execute();

  assert.equal(resultado.quantidade_expirada, 1);
  assert.equal(resultado.quantidade_promovida, 1);
  assert.equal(contexto.entradasFila.length, 0);
  const reservaPromovida = contexto.inscricoes.find(
    (inscricao) => inscricao.usuario_id === usuarioFila.id,
  );
  assert.equal(reservaPromovida?.estado, "PENDENTE");
});

test("não permite inserir o mesmo usuário duas vezes na fila do lote", async () => {
  const contexto = criarContexto();
  contexto.inscricoes.push(
    Inscricao.create("outro-usuario", contexto.evento.id, contexto.lote.id, new Date("2030-01-15T11:55:00Z")),
    Inscricao.create("outro-usuario-2", contexto.evento.id, contexto.lote.id, new Date("2030-01-15T11:56:00Z")),
  );
  await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });

  await esperarErro(contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  }), "JA_NA_FILA");
  assert.equal(contexto.entradasFila.length, 1);
});

test("lista apenas as entradas do lote na ordem em que foram salvas", async () => {
  const repositorio = new FilaEsperaRepositorioMemoria();
  const primeiro = FilaEspera.create(
    "usuario-primeiro",
    "evento",
    "lote",
    new Date("2030-01-15T12:00:00.000Z"),
  );
  const segundo = FilaEspera.create(
    "usuario-segundo",
    "evento",
    "lote",
    new Date("2030-01-15T12:01:00.000Z"),
  );
  const terceiro = FilaEspera.create(
    "usuario-terceiro",
    "evento",
    "lote",
    new Date("2030-01-15T12:01:00.000Z"),
  );
  const outroLote = FilaEspera.create(
    "usuario-outro-lote",
    "evento",
    "outro-lote",
    new Date("2030-01-15T11:00:00.000Z"),
  );

  await repositorio.salvar(segundo);
  await repositorio.salvar(outroLote);
  await repositorio.salvar(terceiro);
  await repositorio.salvar(primeiro);

  const entradas = await repositorio.listarPorLoteEmOrdemDeEntrada("lote");
  assert.deepEqual(entradas.map((entrada) => entrada.id), [
    segundo.id,
    terceiro.id,
    primeiro.id,
  ]);
});

test("rejeita reserva ao atingir limite por CPF entre lotes", async () => {
  const contexto = criarContexto();
  contexto.inscricoes.push(
    Inscricao.create(contexto.usuario.id, contexto.evento.id, "outro-lote-1", new Date("2030-01-15T11:55:00Z")),
    Inscricao.create(contexto.usuario.id, contexto.evento.id, "outro-lote-2", new Date("2030-01-15T11:56:00Z")),
  );

  await esperarErro(contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  }), "LIMITE_CPF_EXCEDIDO");
});

test("reservas pendentes expiradas não consomem capacidade nem limite por CPF", async () => {
  const contexto = criarContexto();
  const reservaExpirada = Inscricao.create(
    contexto.usuario.id,
    contexto.evento.id,
    contexto.lote.id,
    new Date("2030-01-15T11:00:00Z"),
  );
  reservaExpirada.expirar(new Date("2030-01-15T11:10:00Z"));
  contexto.inscricoes.push(reservaExpirada);

  const resultado = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });

  assert.equal(resultado.estado, "PENDENTE");
  assert.equal(contexto.inscricoes.length, 2);
});

test("HTTP cria reserva pendente e informa sua expiração", async (t) => {
  const contexto = criarContexto();
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/eventos/${contexto.evento.id}/lotes/${contexto.lote.id}/inscricoes`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ usuario_id: contexto.usuario.id }),
    },
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.data.estado, "PENDENTE");
  assert.equal(body.data.expira_em, "2030-01-15T12:10:00.000Z");
  assert.ok(body.data.pagamento_id);
  assert.equal(body.data.pagamento.valor_centavos, 5000);
  assert.equal(body.data.pagamento.expira_em, body.data.expira_em);
  assert.equal(contexto.inscricoes.length, 1);
});

test("HTTP aplica cupom na reserva e envia o preço com desconto ao pagamento", async (t) => {
  const contexto = criarContexto();
  const cupom = Cupom.create(contexto.evento.id, "HTTP15", 15, 2, agora);
  await contexto.cupomRepositorio.salvar(cupom);
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/eventos/${contexto.evento.id}/lotes/${contexto.lote.id}/inscricoes`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        usuario_id: contexto.usuario.id,
        cupom_codigo: cupom.codigo,
      }),
    },
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.data.valor_original_centavos, 5000);
  assert.equal(body.data.valor_desconto_centavos, 750);
  assert.equal(body.data.valor_final_centavos, 4250);
  assert.equal(body.data.pagamento.valor_centavos, 4250);
});

test("HTTP retorna 400 para payload de reserva inválido", async (t) => {
  const contexto = criarContexto();
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/eventos/${contexto.evento.id}/lotes/${contexto.lote.id}/inscricoes`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ usuario_id: " " }),
    },
  );

  assert.equal(response.status, 400);
});

test("HTTP adiciona à fila quando o lote está esgotado", async (t) => {
  const contexto = criarContexto();
  contexto.inscricoes.push(
    Inscricao.create("outro-usuario", contexto.evento.id, contexto.lote.id, new Date("2030-01-15T11:55:00Z")),
    Inscricao.create("outro-usuario-2", contexto.evento.id, contexto.lote.id, new Date("2030-01-15T11:56:00Z")),
  );
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/eventos/${contexto.evento.id}/lotes/${contexto.lote.id}/inscricoes`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ usuario_id: contexto.usuario.id }),
    },
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.data.tipo, "FILA_ESPERA");
  assert.equal(body.data.estado, "AGUARDANDO");
  assert.equal(body.data.pagamento_id, null);
  assert.equal(body.data.pagamento, null);
  assert.equal(contexto.entradasFila.length, 1);
});

test("HTTP cancela inscrição e libera a vaga", async (t) => {
  const contexto = criarContexto();
  const reserva = await contexto.useCase.execute({
    usuario_id: contexto.usuario.id,
    evento_id: contexto.evento.id,
    lote_id: contexto.lote.id,
  });
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/inscricoes/${reserva.id}`,
    { method: "DELETE" },
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.estado, "CANCELADA");
  const inscricao = await contexto.inscricaoRepositorio.buscarPorId(reserva.id);
  assert.equal(inscricao?.ocupaVagaEm(agora), false);
});

test("HTTP confirma uma reserva gratuita sem criar cobrança", async (t) => {
  const contexto = criarContexto(0);
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const response = await fetch(
    `http://127.0.0.1:${address.port}/eventos/${contexto.evento.id}/lotes/${contexto.lote.id}/inscricoes`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ usuario_id: contexto.usuario.id }),
    },
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.data.estado, "CONFIRMADA");
  assert.equal(body.data.pagamento_id, null);
  assert.equal(body.data.pagamento, null);
});

test("falha ao persistir pagamento permite retomar a mesma reserva por HTTP", async (t) => {
  const contexto = criarContexto(50, true);
  const app = express();
  app.use(express.json());
  app.use(createInscricaoRoutes(new InscricaoControle(
    contexto.useCase,
    new CancelarInscricao(contexto.inscricaoRepositorio, contexto.promotorFilaEspera),
    contexto.pagamentoReserva,
  )));

  const server = app.listen(0);
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Servidor de teste não abriu uma porta TCP");
  }

  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/eventos/${contexto.evento.id}/lotes/${contexto.lote.id}/inscricoes`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ usuario_id: contexto.usuario.id }),
      },
    );
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.id, contexto.inscricoes[0].id);
    assert.equal(body.data.pagamento_id, null);
    assert.equal(await contexto.pagamentoRepositorio.buscarPendentePorInscricao(body.data.id), null);

    const retomar = await fetch(`http://127.0.0.1:${address.port}${body.retomar_pagamento}`, { method: "POST" });
    assert.equal(retomar.status, 200);
    const resultado = await retomar.json();
    assert.equal(resultado.data.pagamento.estado, "PENDENTE");
    const repetida = await fetch(`http://127.0.0.1:${address.port}${body.retomar_pagamento}`, { method: "POST" });
    assert.equal(repetida.status, 200);
    assert.equal((await repetida.json()).data.pagamento.id, resultado.data.pagamento.id);
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(contexto.inscricoes.length, 1);
  assert.equal(contexto.inscricoes[0].estado, "PENDENTE");
});

test("falha no pagamento da promoção preserva a inscrição promovida e permite retomada", async () => {
  const contexto = criarContexto(50, true);
  const entrada = FilaEspera.create(contexto.usuario.id, contexto.evento.id, contexto.lote.id, agora);
  await contexto.filaEsperaRepositorio.salvar(entrada);

  const promovida = await contexto.promotorFilaEspera.execute({ lote_id: contexto.lote.id });
  assert.ok(promovida);
  assert.equal(promovida.estado, "PENDENTE");
  assert.equal(contexto.entradasFila.length, 0);
  assert.equal(await contexto.pagamentoRepositorio.buscarPendentePorInscricao(promovida.id), null);

  const resultado = await contexto.pagamentoReserva.execute({ inscricao_id: promovida.id });
  assert.equal(resultado.pagamento?.estado, "PENDENTE");
  assert.equal((await contexto.pagamentoRepositorio.buscarPendentePorInscricao(promovida.id))?.id, resultado.pagamento?.id);
});
