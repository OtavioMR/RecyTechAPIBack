import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * DTO opcional para informar o motivo ao cancelar um pedido.
 */
export class CancelarPedidoDto {
  @ApiPropertyOptional({
    example: 'Precisei sair de casa, solicitarei novamente mais tarde',
    description: 'Motivo opcional do cancelamento',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivoCancelamento?: string;
}
