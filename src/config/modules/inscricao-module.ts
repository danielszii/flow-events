import { ReservarInscricao } from "../../aplicacao/usecase/inscricao/ReservarInscricao";
import { CancelarInscricao } from "../../aplicacao/usecase/inscricao/CancelarInscricao";
import { ConfirmarInscricao } from "../../aplicacao/usecase/inscricao/ConfirmarInscricao";
import { ExpirarInscricoesPendentes } from "../../aplicacao/usecase/inscricao/ExpirarInscricoesPendentes";
import { PromoverFilaEspera } from "../../aplicacao/usecase/inscricao/PromoverFilaEspera";
import { CriarPagamento } from "../../aplicacao/usecase/inscricao/CriarPagamento";
import { ConfirmarPagamentoManual } from "../../aplicacao/usecase/inscricao/ConfirmarPagamentoManual";
import { ConsultarPagamentoStatus } from "../../aplicacao/usecase/inscricao/ConsultarPagamentoStatus";
import { EventoRepositorioPostgres } from "../../infra/bd/postgres/EventoRepositorioPostgres";
import { LoteRepositorioPostgres } from "../../infra/bd/postgres/LoteRepositorioPostgres";
import { UsuarioRepositorioPostgres } from "../../infra/bd/postgres/UsuarioRepositorioPostgres";
import { InscricaoRepositorioPostgres } from "../../infra/bd/postgres/InscricaoRepositorioPostgres";
import { FilaEsperaRepositorioPostgres } from "../../infra/bd/postgres/FilaEsperaRepositorioPostgres";
import { PagamentoRepositorioPostgres } from "../../infra/bd/postgres/PagamentoRepositorioPostgres";
import { InscricaoControle } from "../../infra/web/express/controle/InscricaoControle";
import { PagamentoControle } from "../../infra/web/express/controle/PagamentoControle";
import { AgendadorExpiracaoInscricoes } from "../../infra/worker/AgendadorExpiracaoInscricoes";
import { IniciarPagamentoReserva } from "../../aplicacao/usecase/inscricao/IniciarPagamentoReserva";
import { CupomRepositorioPostgres } from "../../infra/bd/postgres/CupomRepositorioPostgres";
import { CredenciamentoControle } from "../../infra/web/express/controle/CredenciamentoControle";
import { ObterQrCodeInscricao } from "../../aplicacao/usecase/inscricao/ObterQrCodeInscricao";
import { RegistrarPresenca } from "../../aplicacao/usecase/inscricao/RegistrarPresenca";
import { ObterDadosCertificado } from "../../aplicacao/usecase/inscricao/ObterDadosCertificado";

const usuarioRepositorio = new UsuarioRepositorioPostgres();
const eventoRepositorio = new EventoRepositorioPostgres();
const loteRepositorio = new LoteRepositorioPostgres();
const inscricaoRepositorio = new InscricaoRepositorioPostgres();
const filaEsperaRepositorio = new FilaEsperaRepositorioPostgres();
const pagamentoRepositorio = new PagamentoRepositorioPostgres();
const cupomRepositorio = new CupomRepositorioPostgres();

export const confirmarInscricao = new ConfirmarInscricao(inscricaoRepositorio);
export const criarPagamento = new CriarPagamento(
  inscricaoRepositorio,
  loteRepositorio,
  pagamentoRepositorio,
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
  undefined,
  (id, erro) => console.error(`Falha ao iniciar pagamento da inscrição promovida ${id}`, erro),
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

const confirmarPagamentoManual = process.env.NODE_ENV === "development"
  && process.env.PAGAMENTO_MANUAL_HABILITADO === "true"
  ? new ConfirmarPagamentoManual(pagamentoRepositorio, inscricaoRepositorio)
  : undefined;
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
  consultarPagamentoStatus,
  confirmarPagamentoManual,
);

export const credenciamentoControle = new CredenciamentoControle(
  new ObterQrCodeInscricao(inscricaoRepositorio),
  new RegistrarPresenca(inscricaoRepositorio),
  new ObterDadosCertificado(inscricaoRepositorio, usuarioRepositorio, eventoRepositorio),
);
