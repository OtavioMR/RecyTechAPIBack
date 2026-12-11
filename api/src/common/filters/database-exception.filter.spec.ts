import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';
import { DatabaseExceptionFilter } from './database-exception.filter';

describe('DatabaseExceptionFilter', () => {
  const host = { getType: () => 'http' } as unknown as ArgumentsHost;
  let delegado: jest.SpyInstance<void, [exception: unknown, host: ArgumentsHost]>;

  beforeEach(() => {
    delegado = jest.spyOn(BaseExceptionFilter.prototype, 'catch').mockImplementation(() => undefined);
  });
  afterEach(() => delegado.mockRestore());

  const erroPg = (code: string) =>
    new QueryFailedError('INSERT INTO secreto ...', [], Object.assign(new Error('duplicate key'), { code }));

  it.each([
    ['23505', 409],
    ['23502', 400],
    ['22P02', 400],
  ])('mapeia SQLSTATE %s para %i sem vazar SQL', (code, status) => {
    new DatabaseExceptionFilter().catch(erroPg(code), host);
    const mapeada = delegado.mock.calls[0][0] as { getStatus(): number; getResponse(): unknown };
    expect(mapeada.getStatus()).toBe(status);
    expect(JSON.stringify(mapeada.getResponse())).not.toMatch(/INSERT|secreto|duplicate/i);
  });

  it('mantém outros erros inalterados', () => {
    const outro = erroPg('42P01');
    new DatabaseExceptionFilter().catch(outro, host);
    expect(delegado.mock.calls[0][0]).toBe(outro);
    const http = new BadRequestException();
    new DatabaseExceptionFilter().catch(http, host);
    expect(delegado.mock.calls[1][0]).toBe(http);
  });
});
