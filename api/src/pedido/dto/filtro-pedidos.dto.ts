import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  ValidateIf,
} from 'class-validator';
import { StatusPedido } from '../enums/status-pedido.enum';

/**
 * Filtro de query string para listagem de pedidos por status.
 */
export class FiltroPedidosDto {
  @ApiPropertyOptional({ enum: StatusPedido, description: 'Filtrar pedidos por status' })
  @ValidateIf((_, v) => v !== undefined)
  @IsEnum(StatusPedido, { message: 'Status de filtro inválido.' })
  status?: StatusPedido;
}
