import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RealtimeModule } from '../realtime/realtime.module';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { CatadorController } from './catador.controller';
import { Catador } from './entity/catador.entity';
import { CatadorService } from './catador.service';

@Module({
  imports: [TypeOrmModule.forFeature([Catador, DadosCatador]), RealtimeModule],
  controllers: [CatadorController],
  providers: [CatadorService],
  exports: [CatadorService],
})
export class CatadorModule {}
