import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NormalizarEmail } from '../../common/transformers/normalizar-email.transform';

export class LoginAdminDto {
  @ApiProperty({ example: 'admin@example.com' })
  @NormalizarEmail()
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  email: string;

  @ApiProperty({ example: 'SenhaExemplo#2024' })
  @IsString()
  @IsNotEmpty({ message: 'A senha é obrigatória.' })
  // Teto histórico de 100 (o cadastro agora limita a 72): evita hash de entrada gigante sem trancar contas antigas.
  @MaxLength(100)
  senha: string;
}
