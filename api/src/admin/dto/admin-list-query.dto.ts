import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginacaoQueryDto } from '../../common/dto/paginacao-query.dto';

/** Query string das listagens administrativas (REC-18): paginação + removidos. */
export class AdminListQueryDto extends PaginacaoQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  incluirRemovidos?: string;
}

/** Listagens administrativas com busca textual (`busca` limitada a 80 caracteres). */
export class AdminListBuscaQueryDto extends AdminListQueryDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'A busca deve ter no máximo 80 caracteres.' })
  busca?: string;
}
