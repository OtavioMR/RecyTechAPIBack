import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * DTO para cadastro de uma nova categoria de material reciclável.
 */
export class CreateTipoLixoDto {
  @ApiProperty({ example: 'Baterias e Pilhas', description: 'Nome único da categoria' })
  @IsString()
  @IsNotEmpty({ message: 'O nome do tipo de lixo é obrigatório.' })
  @MaxLength(80)
  nome: string;

  @ApiPropertyOptional({
    example: 'Pilhas alcalinas, baterias de celular e notebooks',
    description: 'Descrição orientativa opcional',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  descricao?: string;
}
