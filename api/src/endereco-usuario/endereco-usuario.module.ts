import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EnderecoUsuarioController } from './endereco-usuario.controller';
import { EnderecoUsuarioService } from './endereco-usuario.service';
import { EnderecoUsuario } from './entity/endereco-usuario.entity';

@Module({
  imports: [TypeOrmModule.forFeature([EnderecoUsuario])],
  controllers: [EnderecoUsuarioController],
  providers: [EnderecoUsuarioService],
  exports: [EnderecoUsuarioService],
})
export class EnderecoUsuarioModule {}
