import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JWT_ALGORITHM, JWT_ISSUER } from '../auth/jwt.constants';
import { SessaoModule } from '../auth/sessao/sessao.module';
import { Catador } from '../catador/entity/catador.entity';
import { DadosCatador } from '../dados-catador/entity/dados-catador.entity';
import { Pedido } from '../pedido/entity/pedido.entity';
import { RecusaPedido } from '../pedido/entity/recusa-pedido.entity';
import { Usuario } from '../Usuario/entity/usuario.entity';
import { VeiculoCatador } from '../veiculo-catador/entity/veiculo.entity';
import { ColetasGateway } from './coletas.gateway';
import { DespachoService } from './despacho.service';

@Module({
  imports: [
    ConfigModule,
    SessaoModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { algorithm: JWT_ALGORITHM, issuer: JWT_ISSUER },
        verifyOptions: { algorithms: [JWT_ALGORITHM], issuer: JWT_ISSUER },
      }),
    }),
    TypeOrmModule.forFeature([Pedido, RecusaPedido, Catador, DadosCatador, VeiculoCatador, Usuario]),
  ],
  providers: [ColetasGateway, DespachoService],
  exports: [ColetasGateway, DespachoService],
})
export class RealtimeModule {}
