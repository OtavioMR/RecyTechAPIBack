import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppService } from './app.service';

describe('AppService.checkHealth (REC-13)', () => {
  it('não expõe environment/uptime e faz cache de 5s', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const service = new AppService({ query } as unknown as DataSource);

    const res = await service.checkHealth();
    await service.checkHealth();

    expect(Object.keys(res).sort()).toEqual(['database', 'status', 'timestamp']);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('retorna 503 quando o banco falha', async () => {
    const service = new AppService({ query: jest.fn().mockRejectedValue(new Error('x')) } as unknown as DataSource);
    await expect(service.checkHealth()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
