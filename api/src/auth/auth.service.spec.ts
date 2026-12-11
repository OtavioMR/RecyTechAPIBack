import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { CatadorService } from '../catador/catador.service';
import { AdminService } from '../admin/admin.service';
import { AdminLevel } from '../admin/enums/admin-level.enum';
import { ALL_ADMIN_PERMISSIONS } from '../admin/enums/admin-permission.enum';
import { ColetasGateway } from '../realtime/coletas.gateway';
import { UsuarioService } from '../Usuario/service/usuario.service';
import { AuthService } from './auth.service';
import { Role } from './enums/role.enum';
import { SessaoService } from './sessao/sessao.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;

  const mockUsuarioService = { findByEmailWithPassword: jest.fn() };
  const mockCatadorService = { findByEmailWithPassword: jest.fn() };
  const mockAdminService = { findByEmailWithPassword: jest.fn() };
  const mockJwtService = { sign: jest.fn().mockReturnValue('jwt.token.mock') };
  const SID = '11111111-1111-1111-1111-111111111111';
  const mockSessaoService = {
    criar: jest.fn().mockResolvedValue({ sessao: { id: SID }, refreshToken: 'refresh.mock' }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsuarioService, useValue: mockUsuarioService },
        { provide: CatadorService, useValue: mockCatadorService },
        { provide: AdminService, useValue: mockAdminService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ColetasGateway, useValue: { disconnectUser: jest.fn(), disconnectSession: jest.fn() } },
        { provide: SessaoService, useValue: mockSessaoService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('deve autenticar morador e emitir JWT com role usuario sem expor senha', async () => {
    mockUsuarioService.findByEmailWithPassword.mockResolvedValue({
      emailUsuario: 'maria@recytech.com',
      usuario: {
        id: 10,
        nomeCompleto: 'Maria',
        senha: 'hash',
      },
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const res = await service.loginUsuario('maria@recytech.com', '123456');

    expect(mockJwtService.sign).toHaveBeenCalledWith({ sub: 10, role: Role.USUARIO, tv: 0, sid: SID });
    expect(res.tokens).toEqual({ accessToken: 'jwt.token.mock', refreshToken: 'refresh.mock' });
    expect((res.usuario as Record<string, unknown>).senha).toBeUndefined();
  });

  it('deve autenticar catador gravando catador.id (e não dadosCatador.id) no sub do JWT', async () => {
    mockCatadorService.findByEmailWithPassword.mockResolvedValue({
      id: 99,
      email: 'carlos@recytech.com',
      catador: {
        id: 42,
        nomeCompleto: 'Carlos',
        senha: 'hash',
      },
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const res = await service.loginCatador('carlos@recytech.com', '123456');

    expect(mockJwtService.sign).toHaveBeenCalledWith({ sub: 42, role: Role.CATADOR, tv: 0, sid: SID });
    expect(res.catador.id).toBe(42);
    expect((res.catador as Record<string, unknown>).senha).toBeUndefined();
  });

  it('deve lançar UnauthorizedException com mensagem genérica para credenciais inválidas', async () => {
    mockCatadorService.findByEmailWithPassword.mockResolvedValue(null);
    await expect(service.loginCatador('x@x.com', '123')).rejects.toThrow(UnauthorizedException);

    mockUsuarioService.findByEmailWithPassword.mockResolvedValue({
      emailUsuario: 'maria@recytech.com',
      usuario: { id: 1, senha: 'hash' },
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);
    await expect(service.loginUsuario('maria@recytech.com', 'errada')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('REC-15: compara a senha com um hash dummy (custo 12) quando a conta não existe ou está inativa', async () => {
    (bcrypt.compare as jest.Mock).mockResolvedValue(false);
    const hashDummy = expect.stringMatching(/^\$2[aby]\$12\$/);

    mockUsuarioService.findByEmailWithPassword.mockResolvedValue(null);
    await expect(service.loginUsuario('x@x.com', 'abc')).rejects.toThrow('Credenciais inválidas');
    expect(bcrypt.compare).toHaveBeenLastCalledWith('abc', hashDummy);

    mockCatadorService.findByEmailWithPassword.mockResolvedValue(null);
    await expect(service.loginCatador('x@x.com', 'abc')).rejects.toThrow('Credenciais inválidas');
    expect(bcrypt.compare).toHaveBeenLastCalledWith('abc', hashDummy);

    mockAdminService.findByEmailWithPassword.mockResolvedValue(null);
    await expect(service.loginAdmin('x@x.com', 'abc')).rejects.toThrow('Credenciais inválidas');
    expect(bcrypt.compare).toHaveBeenLastCalledWith('abc', hashDummy);

    // Admin inativo com a senha CORRETA continua sendo rejeitado, com a mesma mensagem.
    mockAdminService.findByEmailWithPassword.mockResolvedValue({ id: 1, senha: 'hash', ativo: false });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    await expect(service.loginAdmin('a@a.com', 'abc')).rejects.toThrow('Credenciais inválidas');
    expect(bcrypt.compare).toHaveBeenCalledTimes(4);
  });

  it('deve autenticar Super Administrador e emitir JWT com role super_admin', async () => {
    mockAdminService.findByEmailWithPassword.mockResolvedValue({
      id: 1,
      nomeCompleto: 'Super Admin Teste',
      email: 'admin@example.com',
      senha: 'hash',
      nivel: AdminLevel.SUPER_ADMIN,
      permissoes: ALL_ADMIN_PERMISSIONS,
      ativo: true,
    });
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    const res = await service.loginAdmin('admin@example.com', 'SenhaExemplo#2024');

    expect(mockJwtService.sign).toHaveBeenCalledWith({ sub: 1, role: Role.SUPER_ADMIN, tv: 0, sid: SID });
    expect(res.administrador.role).toBe(Role.SUPER_ADMIN);
    expect((res.administrador as Record<string, unknown>).senha).toBeUndefined();
  });
});
