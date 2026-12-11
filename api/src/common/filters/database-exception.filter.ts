import { ArgumentsHost, Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';

/** Códigos SQLSTATE do PostgreSQL tratados como erro do cliente (REC-17). */
const PG_UNIQUE_VIOLATION = '23505';
const PG_NOT_NULL_VIOLATION = '23502';
const PG_INVALID_TEXT_REPRESENTATION = '22P02';

/**
 * Filtro global: converte erros de integridade do PostgreSQL em respostas 4xx genéricas
 * (sem vazar SQL/constraint). Demais exceções seguem o comportamento padrão do Nest.
 */
@Catch()
export class DatabaseExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(DatabaseExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() === 'http' && !(exception instanceof HttpException)) {
      const mapped = this.mapear(exception);
      if (mapped) {
        const mappedException = new HttpException(
          { statusCode: mapped.status, message: mapped.message, error: mapped.error },
          mapped.status,
        );
        super.catch(mappedException, host);
        return;
      }
    }
    super.catch(exception, host);
  }

  private mapear(exception: unknown): { status: number; message: string; error: string } | null {
    if (!(exception instanceof QueryFailedError)) {
      return null;
    }
    const code = (exception.driverError as { code?: string } | undefined)?.code;
    switch (code) {
      case PG_UNIQUE_VIOLATION:
        return {
          status: HttpStatus.CONFLICT,
          message: 'Registro já existe ou conflita com uma operação em andamento.',
          error: 'Conflict',
        };
      case PG_NOT_NULL_VIOLATION:
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Há campos obrigatórios ausentes ou nulos.',
          error: 'Bad Request',
        };
      case PG_INVALID_TEXT_REPRESENTATION:
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Valor inválido informado.',
          error: 'Bad Request',
        };
      default:
        this.logger.debug?.(`QueryFailedError não mapeado (code=${code ?? 'n/d'}).`);
        return null;
    }
  }
}
