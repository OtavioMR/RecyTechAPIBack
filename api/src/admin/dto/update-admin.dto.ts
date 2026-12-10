import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { AdminLevel, ASSIGNABLE_ADMIN_LEVELS } from '../enums/admin-level.enum';
import { AdminPermission } from '../enums/admin-permission.enum';

export class UpdateAdminDto {
  @ApiPropertyOptional({ example: 'Ana Paula Silva' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  nomeCompleto?: string;

  @ApiPropertyOptional({ example: 'ana.admin@recytech.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ minLength: 6 })
  @IsOptional()
  @IsString()
  @MinLength(6)
  senha?: string;

  @ApiPropertyOptional({
    enum: ASSIGNABLE_ADMIN_LEVELS,
    description: 'Novo nível hierárquico subordinado.',
  })
  @IsOptional()
  @IsIn(ASSIGNABLE_ADMIN_LEVELS, {
    message: 'Nível inválido. Apenas admin, operador ou visualizador podem ser atribuídos.',
  })
  nivel?: AdminLevel;

  @ApiPropertyOptional({ enum: AdminPermission, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(AdminPermission, { each: true })
  permissoes?: AdminPermission[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}
