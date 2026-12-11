import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { AdminLevel, ASSIGNABLE_ADMIN_LEVELS } from '../enums/admin-level.enum';
import { AdminPermission } from '../enums/admin-permission.enum';

export class UpdateAdminDto {
  @ApiPropertyOptional({ example: 'Ana Paula Silva' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(3)
  nomeCompleto?: string;

  @ApiPropertyOptional({ example: 'ana.admin@recytech.com' })
  @ValidateIf((_, v) => v !== undefined)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ minLength: 6 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MinLength(6)
  senha?: string;

  @ApiPropertyOptional({
    enum: ASSIGNABLE_ADMIN_LEVELS,
    description: 'Novo nível hierárquico subordinado.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(ASSIGNABLE_ADMIN_LEVELS, {
    message: 'Nível inválido. Apenas admin, operador ou visualizador podem ser atribuídos.',
  })
  nivel?: AdminLevel;

  @ApiPropertyOptional({ enum: AdminPermission, isArray: true })
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @IsEnum(AdminPermission, { each: true })
  permissoes?: AdminPermission[];

  @ApiPropertyOptional()
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  ativo?: boolean;
}
