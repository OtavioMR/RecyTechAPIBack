import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AdminModule } from '../admin/admin.module';
import { CatadorModule } from '../catador/catador.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { UsuarioModule } from '../Usuario/usuario.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './guards/permissions.guard';
import { RolesGuard } from './guards/roles.guard';
import { JWT_ALGORITHM, JWT_ISSUER } from './jwt.constants';
import { JwtStrategy } from './jwt.strategy';
import { SessaoModule } from './sessao/sessao.module';

@Module({
  imports: [
    ConfigModule,
    PassportModule,
    UsuarioModule,
    CatadorModule,
    AdminModule,
    RealtimeModule,
    SessaoModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const expiresIn = config.get<string>('JWT_EXPIRES_IN', '15m') as JwtSignOptions['expiresIn'];
        return {
          secret: config.getOrThrow<string>('JWT_SECRET'),
          signOptions: { expiresIn, algorithm: JWT_ALGORITHM, issuer: JWT_ISSUER },
          verifyOptions: { algorithms: [JWT_ALGORITHM], issuer: JWT_ISSUER },
        };
      },
    }),
  ],
  providers: [AuthService, JwtStrategy, RolesGuard, PermissionsGuard],
  controllers: [AuthController],
  exports: [AuthService, RolesGuard, PermissionsGuard, SessaoModule],
})
export class AuthModule {}
