import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Role } from '../auth/enums/role.enum';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { Catador } from '../catador/entity/catador.entity';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { DadosUsuario } from '../Dados-Usuario/entity/dados-usuario.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { AdminService, SUPER_ADMIN_SEED } from './admin.service';
import { Administrador } from './entity/administrador.entity';
import { AdminLevel } from './enums/admin-level.enum';
import { AdminPermission, ALL_ADMIN_PERMISSIONS } from './enums/admin-permission.enum';

describe('AdminService & PermissionsGuard', () => {
  let service: AdminService;

  const mockAdminRepo = {
    findOne: jest.fn(),
    create: jest.fn((v) => v),
    save: jest.fn((v) => Promise.resolve({ id: 1, ...v })),
    remove: jest.fn(),
    softDelete: jest.fn(),
    restore: jest.fn(),
    update: jest.fn(),
    find: jest.fn(),
    count: jest.fn().mockResolvedValue(1),
    createQueryBuilder: jest.fn(),
  };

  const emptyRepo = () => ({
    findOne: jest.fn(),
    find: jest.fn(),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn((v) => v),
    save: jest.fn((v) => Promise.resolve(v)),
    remove: jest.fn(),
    softRemove: jest.fn(),
    softDelete: jest.fn(),
    restore: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(),
  });

  const mockManager = {
    count: jest.fn().mockResolvedValue(0),
    update: jest.fn().mockResolvedValue({}),
    softDelete: jest.fn().mockResolvedValue({}),
    restore: jest.fn().mockResolvedValue({}),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(() => ({
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({}),
    })),
  };
  const mockDataSource = {
    transaction: jest.fn(async (cb) => cb(mockManager)),
  };

  const mockTipoLixoRepo = emptyRepo();
  const mockUsuarioRepo = emptyRepo();

  const superActor: AuthenticatedUser = {
    id: 1,
    nomeCompleto: SUPER_ADMIN_SEED.nomeCompleto,
    email: SUPER_ADMIN_SEED.email,
    role: Role.SUPER_ADMIN,
    adminNivel: AdminLevel.SUPER_ADMIN,
    permissoes: [...ALL_ADMIN_PERMISSIONS],
  };

  const adminActor: AuthenticatedUser = {
    id: 2,
    nomeCompleto: 'Admin Comum',
    email: 'admin@recytech.com',
    role: Role.ADMIN,
    adminNivel: AdminLevel.ADMIN,
    permissoes: [AdminPermission.ADMINS_VER, AdminPermission.ADMINS_GERENCIAR, AdminPermission.PEDIDOS_VER],
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: getRepositoryToken(Administrador), useValue: mockAdminRepo },
        { provide: getRepositoryToken(Usuario), useValue: mockUsuarioRepo },
        { provide: getRepositoryToken(DadosUsuario), useValue: emptyRepo() },
        { provide: getRepositoryToken(EnderecoUsuario), useValue: emptyRepo() },
        { provide: getRepositoryToken(Catador), useValue: emptyRepo() },
        { provide: getRepositoryToken(DadosCatador), useValue: emptyRepo() },
        { provide: getRepositoryToken(VeiculoCatador), useValue: emptyRepo() },
        { provide: getRepositoryToken(Pedido), useValue: emptyRepo() },
        { provide: getRepositoryToken(TipoLixo), useValue: mockTipoLixoRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  it('deve semear o Super Administrador quando não existir no banco', async () => {
    mockAdminRepo.findOne.mockResolvedValue(null);

    const seeded = await service.ensureSuperAdminSeeded();

    expect(mockAdminRepo.save).toHaveBeenCalled();
    expect(seeded.email).toBe('otavvioo11@gmail.com');
    expect(seeded.nivel).toBe(AdminLevel.SUPER_ADMIN);
    expect(seeded.permissoes).toEqual(ALL_ADMIN_PERMISSIONS);
  });

  it('deve bloquear criação ou promoção para super_admin', async () => {
    await expect(
      service.createAdmin(
        {
          nomeCompleto: 'Intruso',
          email: 'intruso@recytech.com',
          senha: 'Password@123',
          nivel: AdminLevel.SUPER_ADMIN,
        },
        superActor,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('deve bloquear edição e remoção do Super Administrador', async () => {
    mockAdminRepo.findOne.mockResolvedValue({
      id: 1,
      email: SUPER_ADMIN_SEED.email,
      nivel: AdminLevel.SUPER_ADMIN,
      permissoes: ALL_ADMIN_PERMISSIONS,
      ativo: true,
    });

    await expect(
      service.updateAdmin(1, { nomeCompleto: 'Outro' }, adminActor),
    ).rejects.toThrow(ForbiddenException);

    await expect(service.removeAdmin(1, adminActor)).rejects.toThrow(ForbiddenException);
  });

  it('deve impedir administrador comum de editar outro de nível igual ou superior', async () => {
    mockAdminRepo.findOne.mockResolvedValue({
      id: 3,
      email: 'outro@recytech.com',
      nivel: AdminLevel.ADMIN,
      permissoes: [AdminPermission.PEDIDOS_VER],
      ativo: true,
    });

    await expect(
      service.updateAdmin(3, { ativo: false }, adminActor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('PermissionsGuard deve liberar Super Admin sempre e exigir permissão exata de Admin comum', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([AdminPermission.USUARIOS_GERENCIAR]),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    const ctxSuper = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => ({ user: superActor }) }),
    } as unknown as ExecutionContext;
    expect(guard.canActivate(ctxSuper)).toBe(true);

    const ctxAdminSemPerm = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => ({ user: adminActor }) }),
    } as unknown as ExecutionContext;
    expect(() => guard.canActivate(ctxAdminSemPerm)).toThrow(ForbiddenException);
  });

  it('deve fazer soft delete de tipo de lixo marcando ativo=false e preservando histórico', async () => {
    mockTipoLixoRepo.findOne.mockResolvedValue({ id: 2, nome: 'Papel', ativo: true });

    await service.removeTipoLixo(2);

    expect(mockManager.update).toHaveBeenCalledWith(TipoLixo, 2, { ativo: false });
    expect(mockManager.softDelete).toHaveBeenCalledWith(TipoLixo, 2);
  });

  it('deve fazer soft delete e restaurar administrador subordinado', async () => {
    const sub = {
      id: 5,
      email: 'op@recytech.com',
      nivel: AdminLevel.OPERADOR,
      ativo: true,
      deletedAt: null,
    };
    mockAdminRepo.findOne.mockResolvedValueOnce(sub);

    await service.removeAdmin(5, superActor);

    expect(mockManager.update).toHaveBeenCalledWith(Administrador, 5, { ativo: false });
    expect(mockManager.softDelete).toHaveBeenCalledWith(Administrador, 5);

    mockAdminRepo.findOne
      .mockResolvedValueOnce({ ...sub, ativo: false, deletedAt: new Date() })
      .mockResolvedValueOnce({ ...sub, ativo: true, deletedAt: null });
    mockAdminRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    });

    const restored = await service.restaurarAdmin(5, superActor);
    expect(mockManager.restore).toHaveBeenCalledWith(Administrador, 5);
    expect(mockManager.update).toHaveBeenCalledWith(Administrador, 5, { ativo: true });
    expect(restored.ativo).toBe(true);
  });
});
