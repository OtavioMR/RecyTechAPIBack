import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Catador } from '../catador/entity/catador.entity';
import { RealtimeModule } from '../realtime/realtime.module';
import { DadosCatadorController } from './dados-catador.controller';
import { DadosCatadorService } from './dados-catador.service';
import { DadosCatador } from './entity/dados-catador.entity';

@Module({
  imports: [TypeOrmModule.forFeature([DadosCatador, Catador]), RealtimeModule],
  controllers: [DadosCatadorController],
  providers: [DadosCatadorService],
  exports: [DadosCatadorService],
})
export class DadosCatadorModule {}
