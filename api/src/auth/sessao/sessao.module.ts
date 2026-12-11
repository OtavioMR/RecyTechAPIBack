import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RefreshToken } from './refresh-token.entity';
import { SessaoAuth } from './sessao-auth.entity';
import { SessaoService } from './sessao.service';

@Module({
  imports: [TypeOrmModule.forFeature([SessaoAuth, RefreshToken])],
  providers: [SessaoService],
  exports: [SessaoService],
})
export class SessaoModule {}
