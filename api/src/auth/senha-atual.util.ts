import { BadRequestException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

/**
 * Exige e valida a senha atual do titular antes de trocar senha ou e-mail (REC-09).
 * Responde `400` (e não `401`) para não derrubar a sessão no front (o interceptor
 * encerra a sessão em qualquer `401` do token ativo).
 */
export async function assertSenhaAtual(
  senhaHash: string | null | undefined,
  senhaAtual: string | undefined,
): Promise<void> {
  if (!senhaAtual || !senhaHash) {
    throw new BadRequestException('Informe a senha atual para alterar a senha ou o e-mail.');
  }
  const ok = await bcrypt.compare(senhaAtual, senhaHash);
  if (!ok) {
    throw new BadRequestException('Senha atual incorreta.');
  }
}
