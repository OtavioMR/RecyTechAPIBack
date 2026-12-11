import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NormalizarEmail } from '../../common/transformers/normalizar-email.transform';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { AdminLevel, ASSIGNABLE_ADMIN_LEVELS } from '../enums/admin-level.enum';
import { AdminPermission } from '../enums/admin-permission.enum';

export class CreateAdminDto {
  @ApiProperty({ example: 'Ana Paula Silva' })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  nomeCompleto: string;

  @ApiProperty({ example: 'ana.admin@recytech.com' })
  @NormalizarEmail()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'senhaSegura123!', minLength: 12, maxLength: 72 })
  @IsString()
  @MinLength(12, { message: 'A senha do administrador deve ter pelo menos 12 caracteres.' })
  @MaxLength(72, { message: 'A senha deve ter no máximo 72 caracteres.' })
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
