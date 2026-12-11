/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/await-thenable */
import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { GeocodingService } from './geocoding.service';
import { UpstreamClient, UpstreamError } from './upstream.client';

describe('GeocodingService (REC-27)', () => {
  let getJson: jest.Mock;
  let service: GeocodingService;

  beforeEach(() => {
    getJson = jest.fn();
    service = new GeocodingService({ getJson } as unknown as UpstreamClient);
  });

  describe('reverse', () => {
    it('normaliza endereço do Nominatim (UF por nome e por ISO) e preserva as coordenadas pedidas', async () => {
      getJson.mockResolvedValue({
        address: {
          road: 'Av. Paulista',
          house_number: '1578',
          suburb: 'Bela Vista',
          city: 'São Paulo',
          state: 'São Paulo',
          postcode: '01310200',
        },
      });
      await expect(service.reverse(-23.56, -46.65)).resolves.toEqual({
        cep: '01310-200',
        logradouro: 'Av. Paulista',
        numero: '1578',
        bairro: 'Bela Vista',
        cidade: 'São Paulo',
        estado: 'SP',
        latitude: -23.56,
        longitude: -46.65,
      });
      getJson.mockResolvedValue({
        address: { town: 'X', 'ISO3166-2-lvl4': 'BR-MG', state: 'Minas' },
      });
      await expect((await service.reverse(-20, -44)).estado).toBe('MG');
    });

    it('descarta valores não-string e remove caracteres de controle vindos do provedor', async () => {
      getJson.mockResolvedValue({
        address: { road: 'Rua\r\nX', city: { a: 1 }, postcode: 123 },
      });
      const r = await service.reverse(-20, -44);
      expect(r.logradouro).toBe('Rua  X');
      expect(r.cidade).toBe('');
      expect(r.cep).toBe('');
    });

    it('falha do provedor vira 502 genérico; indisponibilidade vira 503', async () => {
      getJson.mockRejectedValue(new UpstreamError('nominatim', 'timeout'));
      await expect(service.reverse(-20, -44)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      getJson.mockRejectedValue(new UpstreamError('nominatim', 'circuit-open'));
      await expect(service.reverse(-20, -44)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      getJson.mockRejectedValue(new Error('bug interno'));
      await expect(service.reverse(-20, -44)).rejects.toThrow('bug interno');
    });
  });

  describe('forward', () => {
    const addr = {
      logradouro: 'Rua A',
      numero: '10',
      cidade: 'Santos',
      estado: 'SP',
      cep: '11010-000',
      bairro: 'Centro',
    };

    it('usa o primeiro provedor que responder e para a cascata', async () => {
      getJson.mockResolvedValueOnce([{ lat: '-23.9', lon: '-46.3' }]);
      await expect(service.forward(addr)).resolves.toEqual({
        lat: -23.9,
        lng: -46.3,
      });
      expect(getJson).toHaveBeenCalledTimes(1);
      expect(getJson.mock.calls[0][2]).toMatchObject({
        street: '10 Rua A',
        city: 'Santos',
        state: 'SP',
        country: 'Brazil',
      });
    });

    it('cai para Photon (lng,lat) quando o Nominatim não acha', async () => {
      getJson
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce({
          features: [{ geometry: { coordinates: [-46.3, -23.9] } }],
        });
      await expect(service.forward(addr)).resolves.toEqual({
        lat: -23.9,
        lng: -46.3,
      });
    });

    it('rejeita coordenadas inválidas do provedor e retorna null se nada for localizado', async () => {
      getJson.mockResolvedValue([{ lat: 'abc', lon: '1' }]);
      await expect(service.forward(addr)).resolves.toBeNull();
    });

    it('se TODOS os provedores falharem responde 503 (não "endereço inexistente")', async () => {
      getJson.mockRejectedValue(new UpstreamError('nominatim', 'network'));
      await expect(service.forward(addr)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('falha parcial seguida de "não encontrado" devolve null', async () => {
      getJson
        .mockRejectedValueOnce(new UpstreamError('nominatim', 'network'))
        .mockResolvedValue([]);
      getJson.mockResolvedValueOnce([]);
      await expect(service.forward(addr)).resolves.toBeNull();
    });
  });

  describe('places', () => {
    it('mapeia, deduplica e limita a 6 resultados do Nominatim', async () => {
      const list = Array.from({ length: 9 }, (_, i) => ({
        place_id: i,
        name: `Local ${i}`,
        lat: `-23.${i}`,
        lon: '-46.6',
        address: { road: 'Rua', city: 'SP', state: 'São Paulo' },
      }));
      list.push({ ...list[0] });
      getJson.mockResolvedValue(list);
      const r = await service.places('local');
      expect(r).toHaveLength(6);
      expect(r[0]).toMatchObject({
        label: 'Local 0',
        address: { estado: 'SP' },
      });
      expect(r[0].id).toMatch(/^nom-0-/);
    });

    it('usa Photon quando o Nominatim falha ou vem vazio e filtra outros países', async () => {
      getJson
        .mockRejectedValueOnce(new UpstreamError('nominatim', 'http', 500))
        .mockResolvedValueOnce({
          features: [
            {
              geometry: { coordinates: [-46.6, -23.5] },
              properties: {
                street: 'Rua B',
                housenumber: '5',
                city: 'SP',
                state: 'São Paulo',
                postcode: '01000000',
                countrycode: 'BR',
              },
            },
            {
              geometry: { coordinates: [2.3, 48.8] },
              properties: { name: 'Paris', countrycode: 'FR' },
            },
          ],
        });
      const r = await service.places('rua b');
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({
        label: 'Rua B, 5',
        address: { cep: '01000-000', estado: 'SP' },
      });
    });

    it('Nominatim vazio + Photon fora do ar = lista vazia; ambos fora do ar = 503/502', async () => {
      getJson
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new UpstreamError('photon', 'timeout'));
      await expect(service.places('xx')).resolves.toEqual([]);
      getJson.mockRejectedValue(new UpstreamError('nominatim', 'timeout'));
      await expect(service.places('xx')).rejects.toBeInstanceOf(
        BadGatewayException,
      );
    });
  });

  describe('cep / cepByStreet', () => {
    it('consulta CEP só com dígitos e normaliza a resposta', async () => {
      getJson.mockResolvedValue({
        cep: '01310-200',
        logradouro: 'Av Paulista',
        bairro: 'Bela Vista',
        localidade: 'São Paulo',
        uf: 'sp',
      });
      await expect(service.cep('01310-200')).resolves.toEqual({
        logradouro: 'Av Paulista',
        bairro: 'Bela Vista',
        cidade: 'São Paulo',
        estado: 'SP',
        cep: '01310-200',
      });
      expect(getJson.mock.calls[0][1]).toEqual(['ws', '01310200', 'json']);
    });

    it('CEP inexistente (erro:true) vira 404', async () => {
      getJson.mockResolvedValue({ erro: true });
      await expect(service.cep('00000-000')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('cepByStreet: sem resultado → null; 400 do ViaCEP → null; indisponível → 503', async () => {
      getJson.mockResolvedValueOnce([]);
      await expect(
        service.cepByStreet('SP', 'Santos', 'Rua A'),
      ).resolves.toBeNull();
      getJson.mockRejectedValueOnce(new UpstreamError('viacep', 'http', 400));
      await expect(
        service.cepByStreet('SP', 'Santos', 'Rua A'),
      ).resolves.toBeNull();
      getJson.mockRejectedValueOnce(
        new UpstreamError('viacep', 'circuit-open'),
      );
      await expect(
        service.cepByStreet('SP', 'Santos', 'Rua A'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        service.cepByStreet('SP', 'Santos', '(x)'),
      ).resolves.toBeNull();
    });
  });

  describe('ipLocation', () => {
    it('IP privado/loopback/ inválido nunca é enviado a provedores', async () => {
      for (const ip of [
        '127.0.0.1',
        '::1',
        '::ffff:10.0.0.5',
        '192.168.0.2',
        undefined,
        'x',
      ]) {
        await expect(service.ipLocation(ip)).resolves.toBeNull();
      }
      expect(getJson).not.toHaveBeenCalled();
    });

    it('usa ipwho e cai para geojs; devolve null se ambos falharem', async () => {
      getJson.mockResolvedValueOnce({
        success: true,
        latitude: -23.5,
        longitude: -46.6,
        city: 'SP',
        region: 'SP',
      });
      await expect(service.ipLocation('8.8.8.8')).resolves.toEqual({
        lat: -23.5,
        lng: -46.6,
        source: 'ip',
        city: 'SP',
        region: 'SP',
      });
      expect(getJson.mock.calls[0]).toEqual(['ipwho', ['8.8.8.8']]);

      getJson
        .mockRejectedValueOnce(new UpstreamError('ipwho', 'timeout'))
        .mockResolvedValueOnce({ latitude: '-22.9', longitude: '-43.2' });
      await expect(service.ipLocation('8.8.8.8')).resolves.toMatchObject({
        lat: -22.9,
        lng: -43.2,
      });

      getJson.mockRejectedValue(new UpstreamError('ipwho', 'timeout'));
      await expect(service.ipLocation('8.8.8.8')).resolves.toBeNull();
    });
  });
});
