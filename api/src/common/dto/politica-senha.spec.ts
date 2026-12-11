import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateAdminDto } from '../../admin/dto/create-admin.dto';
import { CreateCatadorDto } from '../../catador/dto/create-catador.dto';
import { LoginUsuarioDto } from '../../auth/dto/loginUsuario.dto';
import { CreateUsuarioDto } from '../../Usuario/dto/create-usuario.dto';
import { CreatePedidoDto } from '../../pedido/dto/create-Pedido.dto';

const erros = <T extends object>(cls: new () => T, plain: object) =>
  validateSync(plainToInstance(cls, plain)).map((e) => e.property);

describe('DTOs (REC-16/18/22)', () => {
  it('normaliza e-mail (trim + minúsculas) nos DTOs de cadastro e login', () => {
    const u = plainToInstance(CreateUsuarioDto, { email: '  Ana@X.COM ' });
    expect(u.email).toBe('ana@x.com');
    expect(plainToInstance(CreateCatadorDto, { email: 'B@Y.com' }).email).toBe('b@y.com');
    expect(plainToInstance(LoginUsuarioDto, { email: 'C@Z.com' }).email).toBe('c@z.com');
    expect(plainToInstance(CreateAdminDto, { email: 'D@W.com' }).email).toBe('d@w.com');
  });

  it('usuário/catador: senha de 8 a 72 caracteres', () => {
    const base = { nomeCompleto: 'Ana', email: 'a@b.com' };
    expect(erros(CreateUsuarioDto, { ...base, senha: 'a'.repeat(7) })).toContain('senha');
    expect(erros(CreateUsuarioDto, { ...base, senha: 'a'.repeat(8) })).not.toContain('senha');
    expect(erros(CreateUsuarioDto, { ...base, senha: 'a'.repeat(72) })).not.toContain('senha');
    expect(erros(CreateUsuarioDto, { ...base, senha: 'a'.repeat(73) })).toContain('senha');
    expect(erros(CreateCatadorDto, { ...base, senha: 'a'.repeat(73) })).toContain('senha');
  });

  it('admin: senha de 12 a 72 caracteres', () => {
    const base = { nomeCompleto: 'Ana', email: 'a@b.com', nivel: 'operador' };
    expect(erros(CreateAdminDto, { ...base, senha: 'a'.repeat(11) })).toContain('senha');
    expect(erros(CreateAdminDto, { ...base, senha: 'a'.repeat(12) })).not.toContain('senha');
    expect(erros(CreateAdminDto, { ...base, senha: 'a'.repeat(73) })).toContain('senha');
  });

  it('pedido: no máximo 10 itens', () => {
    const itens = (n: number) => Array.from({ length: n }, () => ({ idTipoLixo: 1, quantidade: 'pouco' }));
    expect(erros(CreatePedidoDto, { idEndereco: 1, itens: itens(10) })).toHaveLength(0);
    expect(erros(CreatePedidoDto, { idEndereco: 1, itens: itens(11) })).toContain('itens');
  });
});
