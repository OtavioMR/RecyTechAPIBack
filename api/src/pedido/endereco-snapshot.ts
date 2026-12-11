import type { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';

/**
 * REC-23: cópia imutável do endereço no momento da criação do pedido. Edições ou exclusões
 * posteriores do endereço do morador não alteram retroativamente o pedido nem o histórico.
 */
export interface EnderecoSnapshot {
  id: number;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  estado: string;
  cep: string;
  apelido: string | null;
  favorito: boolean;
  latitude: number | null;
  longitude: number | null;
}

export function criarSnapshotEndereco(endereco: EnderecoUsuario): EnderecoSnapshot {
  return {
    id: endereco.id,
    logradouro: endereco.logradouro,
    numero: endereco.numero,
    complemento: endereco.complemento ?? null,
    bairro: endereco.bairro,
    cidade: endereco.cidade,
    estado: endereco.estado,
    cep: endereco.cep,
    apelido: endereco.apelido ?? null,
    favorito: endereco.favorito ?? false,
    latitude: endereco.latitude ?? null,
    longitude: endereco.longitude ?? null,
  };
}
