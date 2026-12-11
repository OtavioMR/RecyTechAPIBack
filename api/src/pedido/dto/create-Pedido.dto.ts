import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { QuantidadeItem } from '../../item-pedido/enums/quantidade-item.enum';

/**
 * Item individual de material reciclável incluído no pedido.
 */
export class CreateItemPedidoDto {
  @ApiProperty({ example: 1, description: 'ID da categoria de lixo reciclável' })
  @IsInt()
  @IsPositive()
  idTipoLixo: number;

  @ApiProperty({ enum: QuantidadeItem, example: QuantidadeItem.MEDIO })
  @IsEnum(QuantidadeItem, {
    message: 'A quantidade deve ser "pouco", "medio" ou "muito".',
  })
  quantidade: QuantidadeItem;
}

/**
 * DTO validado para criação de um novo pedido de coleta pelo Morador.
 */
export class CreatePedidoDto {
  @ApiProperty({ example: 1, description: 'ID do endereço de coleta pertencente ao morador' })
  @IsInt()
  @IsPositive()
  idEndereco: number;

  @ApiPropertyOptional({
    example: 'Sacolas separadas na portaria do bloco B',
    description: 'Observações opcionais para orientar o catador',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  observacao?: string;

  @ApiProperty({
    type: [CreateItemPedidoDto],
    description: 'Lista de materiais recicláveis (mínimo 1 item, sem tipos repetidos)',
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'O pedido deve conter pelo menos 1 item reciclável.' })
  @ArrayMaxSize(10, { message: 'O pedido pode conter no máximo 10 itens.' })
  @ValidateNested({ each: true })
  @Type(() => CreateItemPedidoDto)
  itens: CreateItemPedidoDto[];
}
