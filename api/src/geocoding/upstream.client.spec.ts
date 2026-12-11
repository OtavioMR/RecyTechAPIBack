/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { Logger } from '@nestjs/common';
import { UpstreamClient, UpstreamError } from './upstream.client';

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });

describe('UpstreamClient (REC-27)', () => {
  let client: UpstreamClient;
  let fetchMock: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    client = new UpstreamClient();
    fetchMock = jest.spyOn(globalThis, 'fetch');
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.GEOCODING_DISABLED_PROVIDERS;
    delete process.env.GEOCODING_NOMINATIM_URL;
    delete process.env.GEOCODING_CONTACT;
  });

  it('monta URL só no host do provedor, codifica segmentos/consulta e proíbe redirect', async () => {
    fetchMock.mockResolvedValue(jsonResponse([{ ok: 1 }]));
    await client.getJson('viacep', ['ws', '../../etc/passwd?x=1#y', 'json'], {
      q: 'a&b=c',
    });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.origin).toBe('https://viacep.com.br');
    expect(url.pathname).toBe('/ws/..%2F..%2Fetc%2Fpasswd%3Fx%3D1%23y/json');
    expect(url.searchParams.get('q')).toBe('a&b=c');
    expect(init.redirect).toBe('error');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['User-Agent']).toBe(
      'RecyTech-API/1.0',
    );
    expect(init.signal).toBeDefined();
  });

  it('não envia cookies/credenciais do usuário e usa contato só se configurado', async () => {
    process.env.GEOCODING_CONTACT = 'ops@exemplo.test';
    fetchMock.mockResolvedValue(jsonResponse({}));
    await client.getJson('nominatim', ['search']);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(Object.keys(init.headers as object).sort()).toEqual([
      'Accept',
      'User-Agent',
    ]);
    expect((init.headers as Record<string, string>)['User-Agent']).toContain(
      'ops@exemplo.test',
    );
  });

  it('respeita sobrescrita de URL base por ambiente', async () => {
    process.env.GEOCODING_NOMINATIM_URL = 'https://nominatim.interno.test/base';
    fetchMock.mockResolvedValue(jsonResponse({}));
    await client.getJson('nominatim', ['search']);
    expect((fetchMock.mock.calls[0][0] as URL).href).toBe(
      'https://nominatim.interno.test/base/search',
    );
  });

  it('provedor desligado não faz requisição', async () => {
    process.env.GEOCODING_DISABLED_PROVIDERS = 'ipwho, GEOJS';
    await expect(client.getJson('ipwho', ['1.1.1.1'])).rejects.toMatchObject({
      kind: 'disabled',
    });
    await expect(client.getJson('geojs', ['x'])).rejects.toMatchObject({
      kind: 'disabled',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['timeout', Object.assign(new Error('t'), { name: 'TimeoutError' })],
    ['timeout', Object.assign(new Error('a'), { name: 'AbortError' })],
    ['network', new TypeError('fetch failed')],
  ])('classifica falha %s', async (kind, err) => {
    fetchMock.mockRejectedValue(err);
    await expect(client.getJson('photon', ['api'])).rejects.toMatchObject({
      kind,
    });
  });

  it('HTTP não-2xx, JSON inválido e resposta grande viram UpstreamError', async () => {
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 503 }));
    await expect(client.getJson('photon', ['api'])).rejects.toMatchObject({
      kind: 'http',
      status: 503,
    });
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    await expect(client.getJson('photon', ['api'])).rejects.toMatchObject({
      kind: 'invalid',
    });
    fetchMock.mockResolvedValueOnce(
      new Response('x'.repeat(600 * 1024), { status: 200 }),
    );
    await expect(client.getJson('photon', ['api'])).rejects.toMatchObject({
      kind: 'invalid',
    });
    fetchMock.mockResolvedValueOnce(
      new Response('{}', {
        status: 200,
        headers: { 'content-length': '999999999' },
      }),
    );
    await expect(client.getJson('photon', ['api'])).rejects.toMatchObject({
      kind: 'invalid',
    });
  });

  it('abre o disjuntor após 5 falhas consecutivas e não chama mais o provedor', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    for (let i = 0; i < 5; i++)
      await expect(client.getJson('photon', ['api'])).rejects.toBeInstanceOf(
        UpstreamError,
      );
    fetchMock.mockClear();
    await expect(client.getJson('photon', ['api'])).rejects.toMatchObject({
      kind: 'circuit-open',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    // outro provedor segue funcionando
    fetchMock.mockResolvedValue(jsonResponse({}));
    await expect(client.getJson('viacep', ['ws'])).resolves.toEqual({});
  });

  it('erros 4xx do provedor não abrem o disjuntor', async () => {
    fetchMock.mockResolvedValue(new Response('bad', { status: 400 }));
    for (let i = 0; i < 8; i++)
      await expect(client.getJson('viacep', ['ws'])).rejects.toMatchObject({
        status: 400,
      });
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it('logs não contêm consulta, coordenadas nem IP', async () => {
    fetchMock.mockRejectedValue(
      new TypeError('fetch failed https://x/?q=Rua+Secreta+123&lat=-23.5'),
    );
    await expect(
      client.getJson('nominatim', ['search'], {
        q: 'Rua Secreta 123',
        lat: -23.55,
        lon: -46.63,
      }),
    ).rejects.toBeInstanceOf(UpstreamError);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toMatch(/Secreta|23\.5|46\.6|fetch failed/);
    expect(logged).toContain('nominatim');
  });

  it('com espaçamento ativo, serializa as chamadas e recusa excesso de fila (busy)', async () => {
    process.env.NODE_ENV = 'production';
    jest.useFakeTimers();
    try {
      fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({})));
      const pend = Array.from({ length: 6 }, () =>
        client.getJson('nominatim', ['search']),
      );
      const extra = client.getJson('nominatim', ['search']);
      await expect(extra).rejects.toMatchObject({ kind: 'busy' });
      await jest.advanceTimersByTimeAsync(10_000);
      await Promise.all(pend);
      expect(fetchMock).toHaveBeenCalledTimes(6);
    } finally {
      jest.useRealTimers();
      process.env.NODE_ENV = 'test';
    }
  });
});
