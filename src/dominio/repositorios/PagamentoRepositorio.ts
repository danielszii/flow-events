import { Pagamento } from "../entidades/Pagamento";
import { Inscricao } from "../entidades/Inscricao";

export interface PagamentoRepositorio {
  buscarPorId(id: string): Promise<Pagamento | null>;
  buscarPorChaveIdempotencia(chave: string): Promise<Pagamento | null>;
  buscarPendentePorInscricao(inscricao_id: string): Promise<Pagamento | null>;
  salvar(pagamento: Pagamento): Promise<void>;
  confirmarPagamentoAtomico(pagamento: Pagamento, inscricao: Inscricao): Promise<void>;
}
