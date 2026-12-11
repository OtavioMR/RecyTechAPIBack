import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RealtimeModule } from '../realtime/realtime.module';
import { DadosUsuario } from '../Dados-Usuario/entity/dados-usuario.entity';
import { UsuarioController } from './controller/usuario.controller';
import { Usuario } from './entity/usuario.entity';
import { UsuarioService } from './service/usuario.service';

@Module({
  imports: [TypeOrmModule.forFeature([Usuario, DadosUsuario]), RealtimeModule],
  controllers: [UsuarioController],
  providers: [UsuarioService],
  exports: [UsuarioService],
})
export class UsuarioModule {}
