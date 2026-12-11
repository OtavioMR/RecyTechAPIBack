import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { PaginacaoQueryDto } from '../../common/dto/paginacao-query.dto';
import { StatusPedido } from '../../pedido/enums/status-pedido.enum';

/** Query string de `GET /admin/api/pedidos` (REC-17: status inválido vira 400, não 500; REC-18: paginação). */
export class AdminListPedidosQueryDto extends PaginacaoQueryDto {
  @ApiPropertyOptional({ enum: StatusPedido })
  @IsOptional()
  @IsEnum(StatusPedido, { message: 'Status de filtro inválido.' })
  status?: StatusPedido;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  incluirRemovidos?: string;
}
