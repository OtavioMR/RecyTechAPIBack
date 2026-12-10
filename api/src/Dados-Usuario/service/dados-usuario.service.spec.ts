import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DadosUsuario } from '../entity/dados-usuario.entity';
import { DadosUsuarioService } from './dados-usuario.service';

describe('DadosUsuarioService', () => {
  let service: DadosUsuarioService;
  const mockRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (e) => e),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DadosUsuarioService,
        { provide: getRepositoryToken(DadosUsuario), useValue: mockRepo },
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

    await expect(service.updateDados({ emailUsuario: 'outro@recytech.com' }, 1)).rejects.toThrow(
      ConflictException,
    );
  });

  it('deve lançar NotFoundException se dados não existirem', async () => {
    mockRepo.findOne.mockResolvedValue(null);
    await expect(service.findByUsuarioId(99)).rejects.toThrow(NotFoundException);
  });
});
