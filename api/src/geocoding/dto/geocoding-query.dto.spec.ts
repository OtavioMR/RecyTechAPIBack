import {
  ArgumentMetadata,
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';
import {
  CepByStreetQueryDto,
  CepParamDto,
  ForwardQueryDto,
  PlacesQueryDto,
  ReverseQueryDto,
} from './geocoding-query.dto';

// Mesma configuração do ValidationPipe global (app.setup.ts).
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
});
const run = (
  metatype: new () => object,
  value: unknown,
  type: ArgumentMetadata['type'] = 'query',
) => pipe.transform(value, { type, metatype });

describe('DTOs de geocodificação (REC-27)', () => {
  it('places: aceita texto válido (com trim) e rejeita curto, longo, controle, array e extras', async () => {
    await expect(
      run(PlacesQueryDto, { q: '  Av Paulista ' }),
    ).resolves.toMatchObject({ q: 'Av Paulista' });
    for (const bad of [
      { q: 'a' },
      { q: ' a ' },
      { q: 'x'.repeat(121) },
      { q: 'abc\r\nHost: x' },
      { q: 'a\u0000b' },
      { q: ['ab', 'cd'] },
      { q: 'ab', extra: '1' },
      {},
      { q: { $ne: 1 } },
    ]) {
      await expect(run(PlacesQueryDto, bad)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
  });

  it('reverse: converte string→número e exige coordenadas finitas dentro do Brasil', async () => {
    await expect(
      run(ReverseQueryDto, { lat: '-23.55', lng: '-46.63' }),
    ).resolves.toMatchObject({ lat: -23.55, lng: -46.63 });
    for (const bad of [
      { lat: 'abc', lng: '-46' },
      { lat: ['-23'], lng: '-46' },
      { lat: '1e1', lng: '-46' },
      { lat: '0x10', lng: '-46' },
      { lat: '-23', lng: 'NaN' },
      { lat: 'Infinity', lng: '-46' },
      { lat: '48.85', lng: '2.35' },
      { lat: '-90', lng: '-46' },
      { lat: '-23' },
      { lat: '-23', lng: '-46', x: 1 },
    ]) {
      await expect(run(ReverseQueryDto, bad)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
  });

  it('forward: UF válida (case-insensitive), CEP opcional, limites de tamanho', async () => {
    const ok = {
      logradouro: 'Rua A',
      cidade: 'Santos',
      estado: 'sp',
      cep: '11010-000',
    };
    await expect(run(ForwardQueryDto, ok)).resolves.toMatchObject({
      estado: 'SP',
    });
    for (const bad of [
      { ...ok, estado: 'XX' },
      { ...ok, estado: 'SPP' },
      { ...ok, cep: '1234' },
      { ...ok, logradouro: '' },
      { ...ok, logradouro: 'x'.repeat(151) },
      { ...ok, numero: 'n'.repeat(21) },
      { ...ok, cidade: 'a\nb' },
    ]) {
      await expect(run(ForwardQueryDto, bad)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
  });

  it('cep param: só 8 dígitos (com ou sem hífen)', async () => {
    await expect(
      run(CepParamDto, { cep: '01310200' }, 'param'),
    ).resolves.toBeDefined();
    await expect(
      run(CepParamDto, { cep: '01310-200' }, 'param'),
    ).resolves.toBeDefined();
    for (const bad of [
      '1',
      '0131020a',
      '../../etc',
      '01310-2000',
      '01310200/x',
    ]) {
      await expect(
        run(CepParamDto, { cep: bad }, 'param'),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('cep-by-street: UF e textos mínimos', async () => {
    await expect(
      run(CepByStreetQueryDto, {
        estado: 'rj',
        cidade: 'Rio',
        logradouro: 'Rua A',
      }),
    ).resolves.toMatchObject({ estado: 'RJ' });
    await expect(
      run(CepByStreetQueryDto, {
        estado: 'RJ',
        cidade: 'Ri',
        logradouro: 'Rua A',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      run(CepByStreetQueryDto, {
        estado: 'ZZ',
        cidade: 'Rio',
        logradouro: 'Rua A',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
