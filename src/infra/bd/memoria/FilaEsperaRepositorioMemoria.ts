import { FilaEspera } from "../../../dominio/entidades/FilaEspera";
import { FilaEsperaRepositorio } from "../../../dominio/repositorios/FilaEsperaRepositorio";
import {
  PromocaoAtomicaInput,
  PromocaoAtomicaResultado,
  ReservaAtomicaInput,
  ReservaAtomicaResultado,
} from "../../../dominio/repositorios/FilaEsperaRepositorio";
import { InscricaoRepositorio } from "../../../dominio/repositorios/InscricaoRepositorio";
import { Inscricao } from "../../../dominio/entidades/Inscricao";

export class FilaEsperaRepositorioMemoria implements FilaEsperaRepositorio {
  private readonly entradas = new Map<string, FilaEspera>();

  constructor(private readonly inscricaoRepositorio?: InscricaoRepositorio) {}

  public async buscarPorUsuarioELote(usuario_id: string, lote_id: string): Promise<FilaEspera | null> {
    return [...this.entradas.values()].find((entrada) => (
      entrada.usuario_id === usuario_id && entrada.lote_id === lote_id
    )) ?? null;
  }

  public async listarPorLoteEmOrdemDeEntrada(lote_id: string): Promise<FilaEspera[]> {
    return [...this.entradas.values()]
      .filter((entrada) => entrada.lote_id === lote_id)
      .sort((a, b) => Date.parse(a.criado_em) - Date.parse(b.criado_em));
  }

  public async salvar(entrada: FilaEspera): Promise<void> {
    if (this.entradas.has(entrada.id)) {
      throw new Error(`Entrada de fila ${entrada.id} já existe`);
    }

    this.entradas.set(entrada.id, entrada);
  }

  public async remover(id: string): Promise<void> {
    if (!this.entradas.delete(id)) {
      throw new Error(`Entrada de fila ${id} não encontrada`);
    }
  }

  public async reservarAtomica(input: ReservaAtomicaInput): Promise<ReservaAtomicaResultado> {
      const existente = await this.buscarPorUsuarioELote(input.usuario_id, input.lote_id);
      if (existente) {
        return { tipo: "JA_NA_FILA" };
      }

      if (this.inscricaoRepositorio) {
        const [doLote, doCpf] = await Promise.all([
          this.inscricaoRepositorio.listarPorLote(input.lote_id),
          this.inscricaoRepositorio.listarPorCpfEEvento(input.cpf, input.evento_id),
        ]);
        const ocupadas = doLote.filter((inscricao) => inscricao.ocupaVagaEm(input.reservado_em)).length;
        const cpfAtivo = doCpf.filter((inscricao) => inscricao.ocupaVagaEm(input.reservado_em)).length;

        if (cpfAtivo >= input.limite_ingressos_cpf) {
          return { tipo: "LIMITE_CPF_EXCEDIDO" };
        }
        if (ocupadas >= input.quantidade_total) {
          const entrada = FilaEspera.create(
            input.usuario_id,
            input.evento_id,
            input.lote_id,
            input.reservado_em,
          );
          await this.salvar(entrada);
          return { tipo: "FILA_ESPERA", entrada };
        }

        const inscricao = Inscricao.create(
          input.usuario_id,
          input.evento_id,
          input.lote_id,
          input.reservado_em,
        );
        await this.inscricaoRepositorio.salvar(inscricao);
        return { tipo: "RESERVA", inscricao };
      }

      const entrada = FilaEspera.create(
        input.usuario_id,
        input.evento_id,
        input.lote_id,
        input.reservado_em,
      );
      await this.salvar(entrada);
      return { tipo: "FILA_ESPERA", entrada };
  }

  public async promoverAtomica(input: PromocaoAtomicaInput): Promise<PromocaoAtomicaResultado> {
    const entrada = [...this.entradas.values()].find((item) => item.id === input.entrada_id);
    if (!entrada) {
      return null;
    }

    if (this.inscricaoRepositorio) {
      const [doLote, doCpf] = await Promise.all([
        this.inscricaoRepositorio.listarPorLote(input.lote_id),
        this.inscricaoRepositorio.listarPorCpfEEvento(input.cpf, input.evento_id),
      ]);
      const ocupadas = doLote.filter((item) => item.ocupaVagaEm(input.reservado_em)).length;
      if (ocupadas >= input.quantidade_total) {
        return null;
      }
      const ingressosAtivosDoCpf = doCpf
        .filter((item) => item.ocupaVagaEm(input.reservado_em)).length;
      if (ingressosAtivosDoCpf >= input.limite_ingressos_cpf) {
        return null;
      }

      const inscricao = Inscricao.create(
        input.usuario_id,
        input.evento_id,
        input.lote_id,
        input.reservado_em,
      );
      await this.inscricaoRepositorio.salvar(inscricao);
      await this.remover(entrada.id);
      return inscricao;
    }

    const inscricao = Inscricao.create(
      input.usuario_id,
      input.evento_id,
      input.lote_id,
      input.reservado_em,
    );
    await this.remover(entrada.id);
    return inscricao;
  }
}
