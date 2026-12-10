import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ItemPedido } from './entity/itemPedido.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ItemPedido])],
  exports: [TypeOrmModule],
})
export class ItemPedidoModule {}
