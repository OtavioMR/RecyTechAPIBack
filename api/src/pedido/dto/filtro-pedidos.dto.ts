import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { StatusPedido } from '../enums/status-pedido.enum';

/**
 * Filtro de query string para listagem de pedidos por status.
 */
export class FiltroPedidosDto {
  @ApiPropertyOptional({ enum: StatusPedido, description: 'Filtrar pedidos por status' })
  @IsOptional()
  @IsEnum(StatusPedido, { message: 'Status de filtro inválido.' })
  status?: StatusPedido;
}
