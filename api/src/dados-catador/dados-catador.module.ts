import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DadosCatadorController } from './dados-catador.controller';
import { DadosCatadorService } from './dados-catador.service';
import { DadosCatador } from './entity/dados-catador.entity';

@Module({
  imports: [TypeOrmModule.forFeature([DadosCatador])],
  controllers: [DadosCatadorController],
  providers: [DadosCatadorService],
  exports: [DadosCatadorService],
})
export class DadosCatadorModule {}
