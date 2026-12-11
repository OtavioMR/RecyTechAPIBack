import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CsrfMiddleware } from './common/middleware/csrf.middleware';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { DatabaseExceptionFilter } from './common/filters/database-exception.filter';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './common/guards/login-throttler.guard';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsuarioModule } from './Usuario/usuario.module';
import { DadosUsuarioModule } from './Dados-Usuario/dados-usuario.module';
import { AuthModule } from './auth/auth.module';
import { EnderecoUsuarioModule } from './endereco-usuario/endereco-usuario.module';
import { CatadorModule } from './catador/catador.module';
import { DadosCatadorModule } from './dados-catador/dados-catador.module';
import { VeiculoCatadorModule } from './veiculo-catador/veiculo-catador.module';
import { TipoLixoModule } from './tipo-lixo/tipo-lixo.module';
import { PedidoModule } from './pedido/pedido.module';
import { ItemPedidoModule } from './item-pedido/item-pedido.module';
import { AdminModule } from './admin/admin.module';
import { RealtimeModule } from './realtime/realtime.module';
import { GeocodingModule } from './geocoding/geocoding.module';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),

    // Rate limiting global: 60 req/min em uso normal; liberado em ambiente de testes automatizados
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isTest = config.get<string>('NODE_ENV') === 'test';
        return [
          {
            ttl: 60_000,
            limit: isTest ? 10_000 : 60,
          },
        ];
      },
    }),

    // Conexão assíncrona com PostgreSQL via ConfigService
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const env = config.get<string>('NODE_ENV', 'development');
        const isTest = env === 'test';
        const database = isTest
          ? config.get<string>('DB_TEST_DATABASE') || config.getOrThrow<string>('DB_DATABASE')
          : config.getOrThrow<string>('DB_DATABASE');

        return {
          type: 'postgres',
          host: config.getOrThrow<string>('DB_HOST'),
          port: Number(config.getOrThrow<string>('DB_PORT')),
          username: config.getOrThrow<string>('DB_USERNAME'),
          password: config.getOrThrow<string>('DB_PASSWORD'),
          database,
          autoLoadEntities: true,
          // Schema só via migrations; synchronize exclusivamente no banco efêmero de testes (REC-02)
          synchronize: isTest,
          migrationsRun: false,
        };
      },
    }),

    UsuarioModule,
    DadosUsuarioModule,
    AuthModule,
    EnderecoUsuarioModule,
    CatadorModule,
    DadosCatadorModule,
    VeiculoCatadorModule,
    TipoLixoModule,
    PedidoModule,
    ItemPedidoModule,
    AdminModule,
    RealtimeModule,
    GeocodingModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: DatabaseExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Defesa CSRF da sessão por cookie HttpOnly (aplicada a todas as rotas).
    consumer.apply(CsrfMiddleware).forRoutes('*');
  }
}
