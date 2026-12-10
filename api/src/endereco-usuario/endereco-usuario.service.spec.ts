import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EnderecoUsuarioService } from './endereco-usuario.service';
import { EnderecoUsuario } from './entity/endereco-usuario.entity';

describe('EnderecoUsuarioService', () => {
  let service: EnderecoUsuarioService;
  const mockRepo = {
    create: jest.fn((data) => data),
    save: jest.fn(async (e) => ({ id: 1, ...e })),
    find: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
    softRemove: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EnderecoUsuarioService,
        { provide: getRepositoryToken(EnderecoUsuario), useValue: mockRepo },
      ],
    }).compile();

    service = module.get<EnderecoUsuarioService>(EnderecoUsuarioService);
  });

  it('deve cadastrar endereço normalizando UF para maiúsculas', async () => {
    const res = await service.create(
      {
        logradouro: 'Rua A',
        numero: '10',
        bairro: 'Centro',
        cidade: 'São Paulo',
        estado: 'sp',
        cep: '01001-000',
      },
      7,
    );

    expect(res.estado).toBe('SP');
    expect(res.usuario).toEqual({ id: 7 });
  });

  it('deve lançar ForbiddenException ao acessar endereço de outro morador', async () => {
    mockRepo.findOne.mockResolvedValue({ id: 5, usuario: { id: 99 } });
    await expect(service.findOneByOwner(5, 1)).rejects.toThrow(ForbiddenException);
  });

  it('deve lançar NotFoundException quando endereço não existir', async () => {
    mockRepo.findOne.mockResolvedValue(null);
    await expect(service.findOneByOwner(999, 1)).rejects.toThrow(NotFoundException);
  });

  it('deve realizar soft delete ao remover endereço do morador', async () => {
    const endereco = { id: 2, usuario: { id: 7 } };
    mockRepo.findOne.mockResolvedValue(endereco);

    await service.remove(2, 7);

    expect(mockRepo.softRemove).toHaveBeenCalledWith(endereco);
    expect(mockRepo.remove).not.toHaveBeenCalled();
  });
});
