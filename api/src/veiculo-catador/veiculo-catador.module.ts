import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VeiculoCatador } from './entity/veiculo.entity';
import { VeiculoCatadorController } from './veiculo-catador.controller';
import { VeiculoCatadorService } from './veiculo-catador.service';

@Module({
  imports: [TypeOrmModule.forFeature([VeiculoCatador])],
  controllers: [VeiculoCatadorController],
  providers: [VeiculoCatadorService],
  exports: [VeiculoCatadorService],
})
export class VeiculoCatadorModule {}
