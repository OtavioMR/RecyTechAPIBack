import { BadRequestException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Catador } from '../catador/entity/catador.entity';
import { ColetasGateway } from '../realtime/coletas.gateway';
import { DadosCatadorService } from './dados-catador.service';
import { DadosCatador } from './entity/dados-catador.entity';

describe('DadosCatadorService', () => {
  let service: DadosCatadorService;
  const mockRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (e) => e),
  };
  const hash = bcrypt.hashSync('SenhaAtual@1', 4);
  const mockCatadorRepo = {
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
        DadosCatadorService,
        { provide: getRepositoryToken(DadosCatador), useValue: mockRepo },
        { provide: getRepositoryToken(Catador), useValue: mockCatadorRepo },
        { provide: ColetasGateway, useValue: { disconnectUser: jest.fn() } },
      ],
    }).compile();

    service = module.get<DadosCatadorService>(DadosCatadorService);
  });

  it('deve cadastrar telefone na primeira atualização sem exigir CPF', async () => {
    mockRepo.findOne.mockResolvedValue({
      id: 1,
      email: 'carlos@recytech.com',
      telefone: null,
    });

    const res = await service.atualizarDados({ telefone: '11999998888' }, 1);
    expect(res.telefone).toBe('11999998888');
  });

  it('deve lançar ConflictException ao tentar usar e-mail já utilizado', async () => {
    mockRepo.findOne
      .mockResolvedValueOnce({ id: 1, email: 'carlos@recytech.com' })
      .mockResolvedValueOnce({ id: 2, email: 'outro@recytech.com' });

    await expect(
      service.atualizarDados({ email: 'outro@recytech.com', senhaAtual: 'SenhaAtual@1' }, 1),
    ).rejects.toThrow(ConflictException);
  });

  it('deve exigir senhaAtual correta para trocar o e-mail (REC-09)', async () => {
    mockRepo.findOne.mockResolvedValue({ id: 1, email: 'carlos@recytech.com' });
    await expect(
      service.atualizarDados({ email: 'novo@recytech.com' }, 1),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.atualizarDados({ email: 'novo@recytech.com', senhaAtual: 'errada' }, 1),
    ).rejects.toThrow(BadRequestException);
    expect(mockRepo.save).not.toHaveBeenCalled();
  });

  it('deve trocar o e-mail com senhaAtual correta e revogar sessões', async () => {
    mockRepo.findOne
      .mockResolvedValueOnce({ id: 1, email: 'carlos@recytech.com' })
      .mockResolvedValueOnce(null);
    await service.atualizarDados({ email: 'novo@recytech.com', senhaAtual: 'SenhaAtual@1' }, 1);
    expect(mockCatadorRepo.increment).toHaveBeenCalledWith({ id: 1 }, 'tokenVersion', 1);
  });
});
