import { Pedido } from './entity/pedido.entity';
import { StatusPedido } from './enums/status-pedido.enum';
import { mascararPedidoParaCatador, removerLocalizacaoDoCatador } from './pedido-privacy.util';

describe('pedido-privacy.util', () => {
  const pedido = {
    id: 1,
    status: StatusPedido.PENDENTE,
    observacao: 'Portão azul',
    raioAtualKm: 6,
    criadoEm: new Date(),
    usuario: { id: 2, nomeCompleto: 'Ana Souza', avatarUrl: 'http://x/a.png' },
    catador: null,
    endereco: {
      id: 3,
      logradouro: 'Rua Secreta',
      numero: '10',
      complemento: 'Ap 1',
      bairro: 'Centro',
      cidade: 'Campinas',
      estado: 'SP',
      cep: '13000-000',
      latitude: -22.9012345,
      longitude: -47.0612345,
    },
    itens: [{ id: 1, quantidade: 'muito', tipoLixo: { id: 1, nome: 'Plástico' } }],
  } as unknown as Pedido;

  it('mascara endereço, observação, usuário e arredonda coordenadas', () => {
    const m = mascararPedidoParaCatador(pedido);
    expect(m.endereco).toMatchObject({
      logradouro: null,
      numero: null,
      complemento: null,
      cep: null,
      bairro: 'Centro',
      latitude: -22.9,
      longitude: -47.06,
    });
    expect(m.observacao).toBeNull();
    expect(m.usuario).toEqual({ id: 2, nomeCompleto: 'Ana', avatarUrl: null });
  });

  it('remove a localização do catador para payloads de WS/HTTP', () => {
    const comCatador = {
      ...pedido,
      catador: { id: 9, nomeCompleto: 'C', latitude: 1, longitude: 2, localizacaoFonte: 'gps' },
    } as unknown as Pedido;
    const seguro = removerLocalizacaoDoCatador(comCatador);
    expect(seguro.catador).toEqual({ id: 9, nomeCompleto: 'C' });
  });
});
