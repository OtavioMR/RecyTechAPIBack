import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { StatusPedido } from '../../pedido/enums/status-pedido.enum';

export class AdminUpdatePedidoStatusDto {
  @ApiProperty({ enum: StatusPedido })
  @IsEnum(StatusPedido)
  status: StatusPedido;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivoCancelamento?: string;
}
