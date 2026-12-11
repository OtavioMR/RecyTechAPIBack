import { ClassSerializerInterceptor, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { corsOriginOption, resolveCorsOrigin, SocketIoAdapter } from './realtime/socket-io.adapter';

/** Limite global de corpo JSON/urlencoded (REC-29). */
export const DEFAULT_BODY_LIMIT = '100kb';
/** Limite maior apenas para rotas que aceitam `avatarUrl` (imagem em data URL). */
export const AVATAR_BODY_LIMIT = '1mb';
/** Rotas PATCH que aceitam avatarUrl. */
export const AVATAR_ROUTES = ['/usuarios/me', '/catadores/me'];

/**
 * Aplica toda a configuração HTTP da aplicação (segurança, parsers, CORS, validação, Swagger).
 * Compartilhada entre `main.ts` e os testes E2E.
 */
export function configureApp(app: NestExpressApplication): void {
  const nodeEnv = process.env.NODE_ENV || 'development';

  // Atrás de proxy reverso: número de hops confiáveis (REC-06). Sem a variável, desativado.
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy !== undefined && trustProxy.trim() !== '') {
    app.set('trust proxy', Number(trustProxy));
  }

  // Headers HTTP de segurança (XSS, Clickjacking, MIME-sniffing, etc.)
  app.use(helmet());

  // CORS antes dos parsers: erros de corpo (400/413) também precisam dos headers CORS, senão o
  // navegador os reporta como falha de CORS e esconde o status real.
  // CORS configurável via variável de ambiente
  const corsOrigin = resolveCorsOrigin(app.get(ConfigService));
  app.enableCors({
    origin: corsOriginOption(corsOrigin),
    // Sessão via cookies HttpOnly: o navegador só envia/aceita cookies com credentials.
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization, X-Auth-Scope',
    // REC-18: o front lê o total das listagens paginadas neste header.
    exposedHeaders: ['X-Total-Count'],
  });

  // Parser maior apenas nas rotas de avatar; precisa vir antes do parser global
  // (o body-parser ignora requisições cujo corpo já foi lido).
  const avatarJson = json({ limit: AVATAR_BODY_LIMIT });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'PATCH' && AVATAR_ROUTES.includes(req.path.replace(/\/+$/, ''))) {
      return avatarJson(req, res, next);
    }
    next();
  });
  app.use(json({ limit: DEFAULT_BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: DEFAULT_BODY_LIMIT }));

  // Socket.IO com a mesma política de origens do CORS HTTP (REC-10)
  app.useWebSocketAdapter(new SocketIoAdapter(app));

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

  // Swagger somente fora de produção (REC-13)
  if (nodeEnv !== 'production') {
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
          'O SPA usa cookies HttpOnly (`X-Auth-Scope`). Para testes aqui, clique em **Authorize** e informe o `access_token` retornado no login (ou `Bearer <token>`).',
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
  }
}
