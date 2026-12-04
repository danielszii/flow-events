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
import { CupomRepositorio } from "../../../dominio/repositorios/CupomRepositorio";

export class FilaEsperaRepositorioMemoria implements FilaEsperaRepositorio {
  private readonly entradas = new Map<string, FilaEspera>();

  constructor(
    private readonly inscricaoRepositorio?: InscricaoRepositorio,
    private readonly cupomRepositorio?: CupomRepositorio,
  ) {}

  public async buscarPorUsuarioELote(usuario_id: string, lote_id: string): Promise<FilaEspera | null> {
    return [...this.entradas.values()].find((entrada) => (
      entrada.usuario_id === usuario_id && entrada.lote_id === lote_id
    )) ?? null;
  }

  public async listarPorLoteEmOrdemDeEntrada(lote_id: string): Promise<FilaEspera[]> {
    return [...this.entradas.values()]
      .filter((entrada) => entrada.lote_id === lote_id)
      .sort((a, b) => (
        Date.parse(a.criado_em) - Date.parse(b.criado_em)
        || a.id.localeCompare(b.id)
      ));
  }

  public async salvar(entrada: FilaEspera): Promise<void> {
    if (this.entradas.has(entrada.id)) {
      throw new Error(`Entrada de fila ${entrada.id} já existe`);
    }

    this.entradas.set(entrada.id, entrada);
  }

  public async remover(id: string): Promise<void> {
    const entrada = this.entradas.get(id);
    if (!entrada) {
      throw new Error(`Entrada de fila ${id} não encontrada`);
    }
    if (entrada.cupom_id) {
      if (!this.cupomRepositorio) {
        throw new Error("Repositório de cupons é obrigatório para remover uma entrada com cupom");
      }
      await this.cupomRepositorio.liberarUso("FILA_ESPERA", id);
    }
    this.entradas.delete(id);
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
        const filaExistente = await this.listarPorLoteEmOrdemDeEntrada(input.lote_id);
        if (filaExistente.length > 0 || ocupadas >= input.quantidade_total) {
          const entrada = FilaEspera.create(
            input.usuario_id,
            input.evento_id,
            input.lote_id,
            input.reservado_em,
            input.preco,
          );
          if (input.preco?.cupom_id) {
            if (!this.cupomRepositorio) {
              throw new Error("Repositório de cupons é obrigatório para reservar um cupom");
            }
            const reservado = await this.cupomRepositorio.reservarUso(
              input.preco.cupom_id,
              "FILA_ESPERA",
              entrada.id,
            );
            if (!reservado) return { tipo: "CUPOM_SEM_USOS" };
          }
          await this.salvar(entrada);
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
          if (!this.cupomRepositorio) {
            throw new Error("Repositório de cupons é obrigatório para reservar um cupom");
          }
          const reservado = await this.cupomRepositorio.reservarUso(
            input.preco.cupom_id,
            "INSCRICAO",
            inscricao.id,
          );
          if (!reservado) return { tipo: "CUPOM_SEM_USOS" };
        }
        await this.inscricaoRepositorio.salvar(inscricao);
        return { tipo: "RESERVA", inscricao };
      }

      const entrada = FilaEspera.create(
        input.usuario_id,
        input.evento_id,
        input.lote_id,
        input.reservado_em,
        input.preco,
      );
      if (input.preco?.cupom_id) {
        if (!this.cupomRepositorio) {
          throw new Error("Repositório de cupons é obrigatório para reservar um cupom");
        }
        const reservado = await this.cupomRepositorio.reservarUso(
          input.preco.cupom_id,
          "FILA_ESPERA",
          entrada.id,
        );
        if (!reservado) return { tipo: "CUPOM_SEM_USOS" };
      }
      await this.salvar(entrada);
      return { tipo: "FILA_ESPERA", entrada };
  }

  public async promoverAtomica(input: PromocaoAtomicaInput): Promise<PromocaoAtomicaResultado> {
    const entrada = await this.listarPorLoteEmOrdemDeEntrada(input.lote_id);
    const primeiraEntrada = entrada[0];
    if (!primeiraEntrada || primeiraEntrada.id !== input.entrada_id) {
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
        this.precoDaEntrada(primeiraEntrada),
      );
      if (primeiraEntrada.cupom_id) {
        if (!this.cupomRepositorio) {
          throw new Error("Repositório de cupons é obrigatório para promover um cupom");
        }
        const transferido = await this.cupomRepositorio.transferirUsoParaInscricao(
          primeiraEntrada.id,
          inscricao.id,
        );
        if (!transferido) {
          throw new Error(`Uso do cupom da entrada ${primeiraEntrada.id} não foi encontrado`);
        }
      }
      await this.inscricaoRepositorio.salvar(inscricao);
      await this.remover(primeiraEntrada.id);
      return inscricao;
    }

    const inscricao = Inscricao.create(
      input.usuario_id,
      input.evento_id,
      input.lote_id,
      input.reservado_em,
      this.precoDaEntrada(primeiraEntrada),
    );
    if (primeiraEntrada.cupom_id) {
      if (!this.cupomRepositorio) {
        throw new Error("Repositório de cupons é obrigatório para promover um cupom");
      }
      const transferido = await this.cupomRepositorio.transferirUsoParaInscricao(
        primeiraEntrada.id,
        inscricao.id,
      );
      if (!transferido) {
        throw new Error(`Uso do cupom da entrada ${primeiraEntrada.id} não foi encontrado`);
      }
    }
    await this.remover(primeiraEntrada.id);
    return inscricao;
  }

  private precoDaEntrada(entrada: FilaEspera) {
    if (
      entrada.valor_original_centavos === null
      || entrada.valor_desconto_centavos === null
      || entrada.valor_final_centavos === null
    ) {
      return undefined;
    }

    return {
      cupom_id: entrada.cupom_id,
      valor_original_centavos: entrada.valor_original_centavos,
      valor_desconto_centavos: entrada.valor_desconto_centavos,
      valor_final_centavos: entrada.valor_final_centavos,
    };
  }
}
