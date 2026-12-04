import { ReservarInscricao } from "../../aplicacao/usecase/inscricao/ReservarInscricao";
import { CancelarInscricao } from "../../aplicacao/usecase/inscricao/CancelarInscricao";
import { ConfirmarInscricao } from "../../aplicacao/usecase/inscricao/ConfirmarInscricao";
import { ExpirarInscricoesPendentes } from "../../aplicacao/usecase/inscricao/ExpirarInscricoesPendentes";
import { PromoverFilaEspera } from "../../aplicacao/usecase/inscricao/PromoverFilaEspera";
import { CriarPagamento } from "../../aplicacao/usecase/inscricao/CriarPagamento";
import { ProcessarNotificacaoPagamento } from "../../aplicacao/usecase/inscricao/ProcessarNotificacaoPagamento";
import { ConsultarPagamentoStatus } from "../../aplicacao/usecase/inscricao/ConsultarPagamentoStatus";
import { EventoRepositorioPostgres } from "../../infra/bd/postgres/EventoRepositorioPostgres";
import { LoteRepositorioPostgres } from "../../infra/bd/postgres/LoteRepositorioPostgres";
import { UsuarioRepositorioPostgres } from "../../infra/bd/postgres/UsuarioRepositorioPostgres";
import { InscricaoRepositorioPostgres } from "../../infra/bd/postgres/InscricaoRepositorioPostgres";
import { FilaEsperaRepositorioPostgres } from "../../infra/bd/postgres/FilaEsperaRepositorioPostgres";
import { PagamentoRepositorioPostgres } from "../../infra/bd/postgres/PagamentoRepositorioPostgres";
import { GatewayPagamentoSimulado } from "../../infra/pagamento/GatewayPagamentoSimulado";
import { InscricaoControle } from "../../infra/web/express/controle/InscricaoControle";
import { PagamentoWebhookControle } from "../../infra/web/express/controle/PagamentoWebhookControle";
import { PagamentoControle } from "../../infra/web/express/controle/PagamentoControle";
import { AgendadorExpiracaoInscricoes } from "../../infra/worker/AgendadorExpiracaoInscricoes";
import { IniciarPagamentoReserva } from "../../aplicacao/usecase/inscricao/IniciarPagamentoReserva";
import { CupomRepositorioPostgres } from "../../infra/bd/postgres/CupomRepositorioPostgres";

const usuarioRepositorio = new UsuarioRepositorioPostgres();
const eventoRepositorio = new EventoRepositorioPostgres();
const loteRepositorio = new LoteRepositorioPostgres();
const inscricaoRepositorio = new InscricaoRepositorioPostgres();
const filaEsperaRepositorio = new FilaEsperaRepositorioPostgres();
const pagamentoRepositorio = new PagamentoRepositorioPostgres();
const cupomRepositorio = new CupomRepositorioPostgres();
const segredoWebhookPagamento = process.env.PAYMENT_SIMULATOR_WEBHOOK_SECRET;
const gatewayPagamento = new GatewayPagamentoSimulado(segredoWebhookPagamento);

export const confirmarInscricao = new ConfirmarInscricao(inscricaoRepositorio);
export const criarPagamento = new CriarPagamento(
  inscricaoRepositorio,
  loteRepositorio,
  pagamentoRepositorio,
  gatewayPagamento,
);
export const iniciarPagamentoReserva = new IniciarPagamentoReserva(
  inscricaoRepositorio,
  loteRepositorio,
  criarPagamento,
  confirmarInscricao,
);

const promoverFilaEspera = new PromoverFilaEspera(
  inscricaoRepositorio,
  filaEsperaRepositorio,
  loteRepositorio,
  usuarioRepositorio,
  eventoRepositorio,
  iniciarPagamentoReserva,
);

const reservarInscricao = new ReservarInscricao(
  usuarioRepositorio,
  eventoRepositorio,
  loteRepositorio,
  inscricaoRepositorio,
  filaEsperaRepositorio,
  promoverFilaEspera,
  undefined,
  cupomRepositorio,
);

export const processarNotificacaoPagamento = new ProcessarNotificacaoPagamento(
  pagamentoRepositorio,
  inscricaoRepositorio,
);
export const consultarPagamentoStatus = new ConsultarPagamentoStatus(pagamentoRepositorio);
export const cancelarInscricao = new CancelarInscricao(inscricaoRepositorio, promoverFilaEspera);
export const expirarInscricoesPendentes = new ExpirarInscricoesPendentes(
  inscricaoRepositorio,
  promoverFilaEspera,
);
export const agendadorExpiracaoInscricoes = new AgendadorExpiracaoInscricoes(
  expirarInscricoesPendentes,
);

export const inscricaoControle = new InscricaoControle(
  reservarInscricao,
  cancelarInscricao,
  iniciarPagamentoReserva,
);
export const pagamentoControle = new PagamentoControle(
  criarPagamento,
  consultarPagamentoStatus,
);

const webhookPagamentoHabilitado = process.env.NODE_ENV !== "production"
  && process.env.PAYMENT_SIMULATOR_WEBHOOK_ENABLED === "true";
if (webhookPagamentoHabilitado && !segredoWebhookPagamento) {
  throw new Error(
    "PAYMENT_SIMULATOR_WEBHOOK_SECRET é obrigatório para habilitar o webhook de pagamento",
  );
}

export const pagamentoWebhookControle = webhookPagamentoHabilitado
  ? new PagamentoWebhookControle(processarNotificacaoPagamento, gatewayPagamento)
  : undefined;
