import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ColetasGateway } from '../../realtime/coletas.gateway';
import { Usuario } from '../../Usuario/entity/usuario.entity';
import { DadosUsuario } from '../entity/dados-usuario.entity';
import { DadosUsuarioService } from './dados-usuario.service';

describe('DadosUsuarioService', () => {
  let service: DadosUsuarioService;
  const mockRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (e) => e),
  };
  const hash = bcrypt.hashSync('SenhaAtual@1', 4);
  const mockUsuarioRepo = {
    increment: jest.fn(),
    createQueryBuilder: jest.fn(() => ({
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOneOrFail: jest.fn().mockResolvedValue({ senha: hash }),
    })),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DadosUsuarioService,
        { provide: getRepositoryToken(DadosUsuario), useValue: mockRepo },
        { provide: getRepositoryToken(Usuario), useValue: mockUsuarioRepo },
        { provide: ColetasGateway, useValue: { disconnectUser: jest.fn() } },
      ],
    }).compile();

    service = module.get<DadosUsuarioService>(DadosUsuarioService);
  });

  it('deve atualizar telefone do morador autenticado', async () => {
    mockRepo.findOne.mockResolvedValue({
      id: 1,
      emailUsuario: 'm@recytech.com',
      telefone: null,
    });

    const res = await service.updateDados({ telefone: '11999990000' }, 1);
    expect(res.telefone).toBe('11999990000');
  });

  it('deve lançar ConflictException ao tentar usar e-mail já cadastrado por outro usuário', async () => {
    mockRepo.findOne
      .mockResolvedValueOnce({ id: 1, emailUsuario: 'm@recytech.com' })
      .mockResolvedValueOnce({ id: 2, emailUsuario: 'outro@recytech.com' });

    await expect(
      service.updateDados({ emailUsuario: 'outro@recytech.com', senhaAtual: 'SenhaAtual@1' }, 1),
    ).rejects.toThrow(ConflictException);
  });

  it('deve exigir senhaAtual correta para trocar o e-mail (REC-09)', async () => {
    mockRepo.findOne.mockResolvedValue({ id: 1, emailUsuario: 'm@recytech.com' });
    await expect(service.updateDados({ emailUsuario: 'novo@recytech.com' }, 1)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.updateDados({ emailUsuario: 'novo@recytech.com', senhaAtual: 'errada' }, 1),
    ).rejects.toThrow(BadRequestException);
    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  it('deve trocar o e-mail com senhaAtual correta e revogar sessões', async () => {
    mockRepo.findOne
      .mockResolvedValueOnce({ id: 1, emailUsuario: 'm@recytech.com' })
      .mockResolvedValueOnce(null);
    await service.updateDados({ emailUsuario: 'novo@recytech.com', senhaAtual: 'SenhaAtual@1' }, 1);
    expect(mockUsuarioRepo.increment).toHaveBeenCalledWith({ id: 1 }, 'tokenVersion', 1);
  });

  it('deve lançar NotFoundException se dados não existirem', async () => {
    mockRepo.findOne.mockResolvedValue(null);
    await expect(service.findByUsuarioId(99)).rejects.toThrow(NotFoundException);
  });
});
