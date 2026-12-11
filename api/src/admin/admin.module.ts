import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RealtimeModule } from '../realtime/realtime.module';
import { Catador } from '../catador/entity/catador.entity';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { DadosUsuario } from '../Dados-Usuario/entity/dados-usuario.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { Administrador } from './entity/administrador.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Administrador,
      Usuario,
      DadosUsuario,
      EnderecoUsuario,
      Catador,
      DadosCatador,
      VeiculoCatador,
      Pedido,
      TipoLixo,
    ]),
    RealtimeModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
