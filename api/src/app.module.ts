import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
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

/**
 * Valida que todas as variáveis de ambiente obrigatórias estão presentes antes de subir a aplicação.
 * Falhar cedo (fail-fast) evita erros silenciosos de conexão ou segurança em produção.
 */
function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const required = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_DATABASE', 'JWT_SECRET'];
  for (const key of required) {
    if (!config[key] || String(config[key]).trim() === '') {
      throw new Error(`Variável de ambiente obrigatória ausente: ${key}`);
    }
  }
  return config;
}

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
        const isProd = env === 'production';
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
          synchronize: !isProd,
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
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
