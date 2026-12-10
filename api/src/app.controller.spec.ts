import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;
  const mockAppService = {
    getInfo: jest.fn().mockReturnValue({ nome: 'RecyTech API' }),
    checkHealth: jest.fn().mockResolvedValue({ status: 'ok', database: 'connected' }),
  };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: AppService, useValue: mockAppService }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('deve retornar informações básicas da API', () => {
    expect(appController.getInfo()).toEqual({ nome: 'RecyTech API' });
  });

  it('deve retornar health check saudável', async () => {
    await expect(appController.checkHealth()).resolves.toEqual({
      status: 'ok',
      database: 'connected',
    });
  });
});
