import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export class CreateAdminDto {
  @ApiProperty({ example: 'Ana Paula Silva' })
  @IsString()
  @MinLength(3)
  nomeCompleto: string;

  @ApiProperty({ example: 'ana.admin@recytech.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'senhaSegura123', minLength: 6 })
  @IsString()
  @MinLength(6)
  senha: string;

  @ApiProperty({
    enum: ASSIGNABLE_ADMIN_LEVELS,
    example: AdminLevel.OPERADOR,
    description: 'Nível hierárquico subordinado (não é permitido criar super_admin).',
  })
  @IsIn(ASSIGNABLE_ADMIN_LEVELS, {
    message: 'Nível inválido. Apenas admin, operador ou visualizador podem ser atribuídos.',
  })
  nivel: AdminLevel;

  @ApiPropertyOptional({
    enum: AdminPermission,
    isArray: true,
    description: 'Permissões específicas. Se omitido, usa o preset padrão do nível.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @IsEnum(AdminPermission, { each: true })
  permissoes?: AdminPermission[];

  @ApiPropertyOptional({ default: true })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  ativo?: boolean;
}
