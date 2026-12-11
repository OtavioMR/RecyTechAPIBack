import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

/**
 * Inicializa a aplicação NestJS com todas as camadas de segurança,
 * validação global, serialização de entidades e documentação Swagger (fora de produção).
 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);

  // Encerramento gracioso (SIGTERM/SIGINT) para orquestradores (REC-31)
  app.enableShutdownHooks();

  const port = Number(process.env.PORT) || 3000;
  const env = process.env.NODE_ENV || 'development';
  await app.listen(port);

  // Timeouts compatíveis com load balancers (keep-alive do proxy deve ser menor)
  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  // Banner claro no terminal (VS Code / Docker) com todas as URLs úteis
  const baseUrl = `http://localhost:${port}`;
  const swaggerOn = env !== 'production';
  console.log('');
  console.log('==============================================================');
  console.log('  RecyTech API iniciada com sucesso!');
  console.log('--------------------------------------------------------------');
  console.log(`  Aplicacao    : ${baseUrl}`);
  if (swaggerOn) {
    console.log(`  Swagger UI   : ${baseUrl}/api`);
    console.log(`  Swagger JSON : ${baseUrl}/api-json`);
  }
  console.log(`  Health Check : ${baseUrl}/health`);
  console.log(`  Ambiente     : ${env}`);
  console.log('==============================================================');
  console.log('');
}

void bootstrap();
