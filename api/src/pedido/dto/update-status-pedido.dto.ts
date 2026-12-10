import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { StatusPedido } from '../enums/status-pedido.enum';

/**
 * DTO para avanço da máquina de estados ou desistência/cancelamento pelo Catador responsável.
 */
export class UpdateStatusPedidoDto {
  @ApiProperty({
    enum: StatusPedido,
    example: StatusPedido.A_CAMINHO,
    description: 'Novo status do pedido conforme transições válidas',
  })
  @IsEnum(StatusPedido, { message: 'Status de pedido inválido.' })
  status: StatusPedido;

  @ApiPropertyOptional({
    example: 'Pneu furado no trajeto',
    description: 'Motivo opcional caso o catador cancele durante o deslocamento',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivoCancelamento?: string;
}
