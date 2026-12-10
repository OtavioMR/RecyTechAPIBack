import { existsSync } from 'fs';
import { join } from 'path';
import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

/**
 * Inicializa a aplicação NestJS com todas as camadas de segurança,
 * validação global, serialização de entidades e documentação Swagger.
 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const cwdPublic = join(process.cwd(), 'public');
  const distPublic = join(__dirname, '..', 'public');
  const publicPath = existsSync(cwdPublic) ? cwdPublic : distPublic;
  app.useStaticAssets(publicPath);

  // Headers HTTP de segurança (XSS, Clickjacking, MIME-sniffing, etc.)
  app.use(helmet());

  // CORS configurável via variável de ambiente
  const corsOrigin = process.env.CORS_ORIGIN || '*';
  app.enableCors({
    origin: corsOrigin === '*' ? '*' : corsOrigin.split(',').map((o) => o.trim()),
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization',
  });

  // Validação rigorosa de DTOs: remove propriedades extras e rejeita payloads não permitidos
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Aplica decorators @Exclude() / @Expose() (ex.: nunca expor hash de senha no JSON)
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  // Configuração da documentação interativa Swagger (OpenAPI 3)
  const swaggerConfig = new DocumentBuilder()
    .setTitle('RecyTech API')
    .setDescription(
      [
        'API RESTful da plataforma **RecyTech** — conexão em tempo real entre **Moradores (Usuários)** e **Catadores** de materiais recicláveis.',
        '',
        '### Fluxo de Uso Rápido',
        '1. **Morador**: Cadastre-se em `POST /usuarios`, faça login em `POST /auth/login/usuario`, cadastre um endereço em `POST /enderecos` e crie um pedido de coleta em `POST /pedidos`.',
        '2. **Catador**: Cadastre-se em `POST /catadores`, faça login em `POST /auth/login/catador`, informe seu telefone em `PATCH /dados-catador/me`, cadastre um veículo em `POST /veiculos` e aceite coletas em `POST /pedidos/:id/aceitar`.',
        '',
        '### Autenticação',
        'Clique no botão **Authorize** acima e informe apenas o token JWT (ou `Bearer <token>`) retornado no login.',
      ].join('\n'),
    )
    .setVersion('2.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Insira o token JWT obtido no endpoint de login',
      },
      'access-token',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const port = Number(process.env.PORT) || 3000;
  const env = process.env.NODE_ENV || 'development';
  await app.listen(port);

  // Banner claro no terminal (VS Code / Docker) com todas as URLs úteis
  const baseUrl = `http://localhost:${port}`;
  console.log('');
  console.log('==============================================================');
  console.log('  RecyTech API iniciada com sucesso!');
  console.log('--------------------------------------------------------------');
  console.log(`  Aplicacao    : ${baseUrl}`);
  console.log(`  Painel Admin : ${baseUrl}/admin`);
  console.log(`  Swagger UI   : ${baseUrl}/api`);
  console.log(`  Swagger JSON : ${baseUrl}/api-json`);
  console.log(`  Health Check : ${baseUrl}/health`);
  console.log(`  Ambiente     : ${env}`);
  console.log('==============================================================');
  console.log('');
}

bootstrap();
