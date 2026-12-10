import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DadosCatadorService } from './dados-catador.service';
import { DadosCatador } from './entity/dados-catador.entity';

describe('DadosCatadorService', () => {
  let service: DadosCatadorService;
  const mockRepo = {
    findOne: jest.fn(),
    save: jest.fn(async (e) => e),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DadosCatadorService,
        { provide: getRepositoryToken(DadosCatador), useValue: mockRepo },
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

    await expect(service.atualizarDados({ email: 'outro@recytech.com' }, 1)).rejects.toThrow(
      ConflictException,
    );
  });
});
