import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { EnderecoUsuario } from '../endereco-usuario/entity/endereco-usuario.entity';
import { ItemPedido } from '../item-pedido/entity/itemPedido.entity';
import { TipoLixo } from '../tipo-lixo/entity/tipoLixo.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { Pedido } from './entity/pedido.entity';
import { RecusaPedido } from './entity/recusa-pedido.entity';
import { PedidoController } from './pedido.controller';
import { PedidoService } from './pedido.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Pedido,
      RecusaPedido,
      ItemPedido,
      EnderecoUsuario,
      TipoLixo,
      DadosCatador,
      VeiculoCatador,
    ]),
  ],
  controllers: [PedidoController],
  providers: [PedidoService],
  exports: [PedidoService],
})
export class PedidoModule {}
