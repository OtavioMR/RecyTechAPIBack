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
  const base = removerAvatarDoPedido(pedido);
  if (!base.catador) {
    return base;
  }
  const {
    latitude: _latitude,
    longitude: _longitude,
    localizacaoFonte: _fonte,
    localizacaoAtualizadaEm: _atualizadaEm,
    tokenVersion: _tokenVersion,
    ...catadorSeguro
  } = base.catador;
  void [_latitude, _longitude, _fonte, _atualizadaEm, _tokenVersion];
  // Payload de WS/HTTP: nunca inclui o `tokenVersion` (sessão) de morador ou catador.
  const { tokenVersion: _tvUsuario, ...usuarioSeguro } = base.usuario ?? ({} as Pedido['usuario']);
  void _tvUsuario;
  return {
    ...base,
    ...(base.usuario ? { usuario: usuarioSeguro as Pedido['usuario'] } : {}),
    catador: catadorSeguro as Pedido['catador'],
  };
}

/**
 * Clona preservando o protótipo (para que `@Exclude()` do class-transformer continue valendo
 * na serialização HTTP) e sem a propriedade `avatarUrl`.
 */
function omitirAvatar<T extends object | null | undefined>(conta: T): T {
  if (!conta || typeof conta !== 'object' || !('avatarUrl' in conta)) {
    return conta;
  }
  const clone = Object.assign(Object.create(Object.getPrototypeOf(conta)) as object, conta);
  delete (clone as { avatarUrl?: unknown }).avatarUrl;
  return clone as T;
}

/**
 * REC-12: o avatar (Data URL de até ~700 KB) nunca viaja em payloads de pedido (HTTP ou WS);
 * ele só é entregue nas respostas da própria conta (`/me`, login).
 */
export function removerAvatarDoPedido<T extends Pedido>(pedido: T): T {
  const clone = Object.assign(Object.create(Object.getPrototypeOf(pedido)) as object, pedido) as T;
  clone.usuario = omitirAvatar(pedido.usuario);
  clone.catador = omitirAvatar(pedido.catador);
  if (pedido.recusas) {
    clone.recusas = pedido.recusas.map((r) => {
      const recusa = Object.assign(Object.create(Object.getPrototypeOf(r)) as object, r) as typeof r;
      recusa.catador = omitirAvatar(r.catador);
      return recusa;
    });
  }
  return clone;
}
