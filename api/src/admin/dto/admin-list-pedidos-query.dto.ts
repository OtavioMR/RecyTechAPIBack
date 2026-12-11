import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { StatusPedido } from '../../pedido/enums/status-pedido.enum';

/** Query string de `GET /admin/api/pedidos` (REC-17: status inválido vira 400, não 500). */
export class AdminListPedidosQueryDto {
  @ApiPropertyOptional({ enum: StatusPedido })
  @IsOptional()
  @IsEnum(StatusPedido, { message: 'Status de filtro inválido.' })
  status?: StatusPedido;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  incluirRemovidos?: string;
}
