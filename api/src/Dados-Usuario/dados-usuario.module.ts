import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DadosUsuarioController } from './controller/dados-usuario.controller';
import { DadosUsuario } from './entity/dados-usuario.entity';
import { DadosUsuarioService } from './service/dados-usuario.service';

@Module({
  imports: [TypeOrmModule.forFeature([DadosUsuario])],
  controllers: [DadosUsuarioController],
  providers: [DadosUsuarioService],
  exports: [DadosUsuarioService],
})
export class DadosUsuarioModule {}
