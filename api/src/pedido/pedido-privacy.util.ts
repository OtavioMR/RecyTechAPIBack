import { Pedido } from './entity/pedido.entity';

/**
 * Helpers de privacidade (REC-04 / REC-05): centralizam o mascaramento do pedido enquanto
 * ele ainda não foi aceito pelo catador que o consulta e a remoção da localização do catador.
 */

const CASAS_COORDENADA_APROXIMADA = 2;

export function primeiroNome(nomeCompleto: string | null | undefined): string {
  return (nomeCompleto ?? '').trim().split(/\s+/)[0] ?? '';
}

export function arredondarCoordenada(valor: number | null | undefined): number | null {
  if (valor == null || Number.isNaN(valor)) {
    return null;
  }
  const fator = 10 ** CASAS_COORDENADA_APROXIMADA;
  return Math.round(valor * fator) / fator;
}

/**
 * Payload reduzido de um pedido para catador que AINDA NÃO o aceitou.
 * Mantém as mesmas chaves do pedido completo, porém sem dados de rua/contato
 * e com coordenadas aproximadas (2 casas decimais, ~1 km).
 */
export function mascararPedidoParaCatador(pedido: Pedido) {
  const endereco = pedido.endereco;
  return {
    id: pedido.id,
    status: pedido.status,
    observacao: null,
    motivoCancelamento: null,
    raioAtualKm: pedido.raioAtualKm,
    ultimaExpansaoEm: null,
    criadoEm: pedido.criadoEm,
    aceitoEm: null,
    concluidoEm: null,
    canceladoEm: null,
    usuario: pedido.usuario
      ? {
          id: pedido.usuario.id,
          nomeCompleto: primeiroNome(pedido.usuario.nomeCompleto),
          avatarUrl: null,
        }
      : null,
    catador: null,
    endereco: endereco
      ? {
          id: endereco.id,
          logradouro: null,
          numero: null,
          complemento: null,
          bairro: endereco.bairro,
          cidade: endereco.cidade,
          estado: endereco.estado,
          cep: null,
          apelido: null,
          favorito: false,
          latitude: arredondarCoordenada(endereco.latitude),
          longitude: arredondarCoordenada(endereco.longitude),
        }
      : null,
    itens: (pedido.itens ?? []).map((item) => ({
      id: item.id,
      quantidade: item.quantidade,
      tipoLixo: item.tipoLixo,
    })),
  };
}

/**
 * Retorna cópia do pedido sem a localização (viva) do catador, para HTTP/WS enviados
 * ao morador dono do pedido ou ao próprio catador.
 */
export function removerLocalizacaoDoCatador<T extends Pedido>(pedido: T): T {
  if (!pedido.catador) {
    return pedido;
  }
  const {
    latitude: _latitude,
    longitude: _longitude,
    localizacaoFonte: _fonte,
    localizacaoAtualizadaEm: _atualizadaEm,
    ...catadorSeguro
  } = pedido.catador;
  void [_latitude, _longitude, _fonte, _atualizadaEm];
  return { ...pedido, catador: catadorSeguro as Pedido['catador'] };
}
