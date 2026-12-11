import { Injectable, Logger, OnModuleDestroy, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { DataSource, IsNull, LessThan, Repository } from 'typeorm';
import { resolveCookieSettings } from './auth-cookies';
import { RefreshToken } from './refresh-token.entity';
import { PapelSessao, SessaoAuth } from './sessao-auth.entity';

/**
 * Janela em que a reapresentação de um refresh token recém-rotacionado é tratada como
 * concorrência legítima (duas abas renovando ao mesmo tempo), e não como roubo.
 */
export const REFRESH_REUSE_GRACE_MS = 15_000;
/** Sessão sem renovação por este período expira (inatividade). */
export const SESSION_IDLE_MS = Number(process.env.SESSION_IDLE_DAYS || 7) * 86_400_000;
const LIMPEZA_INTERVALO_MS = 6 * 3_600_000;

const MSG_SESSAO_INVALIDA = 'Sessão inválida ou expirada. Faça login novamente.';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export type ResultadoRotacao =
  | { tipo: 'rotacionado'; sessao: SessaoAuth; refreshToken: string }
  | { tipo: 'concorrente'; sessao: SessaoAuth };

/**
 * Sessões de login com refresh token rotativo, detecção de reuso e revogação no servidor.
 * Toda transição crítica roda em transação com lock de linha, segura com múltiplas instâncias.
 */
@Injectable()
export class SessaoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessaoService.name);
  private limpezaTimer?: NodeJS.Timeout;
  private readonly ouvintesRevogacao: Array<(sessaoId: string, motivo: string) => void> = [];

  constructor(
    @InjectRepository(SessaoAuth) private readonly sessaoRepo: Repository<SessaoAuth>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.limpezaTimer = setInterval(() => void this.limparExpiradas(), LIMPEZA_INTERVALO_MS);
    this.limpezaTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.limpezaTimer) clearInterval(this.limpezaTimer);
  }

  /**
   * Registra um ouvinte chamado sempre que UMA sessão é revogada no servidor (logout, reuso de
   * refresh token, conta alterada, expiração). Usado pelo gateway para derrubar os WebSockets da
   * sessão na hora, em vez de esperar o próximo vencimento do access token.
   */
  onSessaoRevogada(ouvinte: (sessaoId: string, motivo: string) => void): void {
    this.ouvintesRevogacao.push(ouvinte);
  }

  private notificarRevogacao(sessaoId: string, motivo: string): void {
    for (const ouvinte of this.ouvintesRevogacao) {
      try {
        ouvinte(sessaoId, motivo);
      } catch (err) {
        this.logger.warn(`Falha ao notificar revogação: ${(err as Error).message}`);
      }
    }
  }

  private novoTokenOpaco(): string {
    return randomBytes(32).toString('base64url');
  }

  /** Cria a sessão e o primeiro refresh token. */
  async criar(papel: PapelSessao, contaId: number, tokenVersion: number): Promise<{ sessao: SessaoAuth; refreshToken: string }> {
    const agora = new Date();
    const refreshToken = this.novoTokenOpaco();
    const sessao = await this.dataSource.transaction(async (em) => {
      const criada = await em.save(
        em.create(SessaoAuth, {
          id: randomUUID(),
          papel,
          contaId,
          tokenVersion,
          expiraEm: new Date(agora.getTime() + resolveCookieSettings().sessionTtlMs),
          ultimoUsoEm: agora,
          revogadoEm: null,
          motivoRevogacao: null,
        }),
      );
      await em.save(em.create(RefreshToken, { id: randomUUID(), sessaoId: criada.id, tokenHash: hashToken(refreshToken), usadoEm: null }));
      return criada;
    });
    return { sessao, refreshToken };
  }

  /**
   * Consome um refresh token. Token válido → rotaciona (uso único). Token já usado há menos de
   * `REFRESH_REUSE_GRACE_MS` → concorrência legítima (sem novo refresh). Fora disso → reuso:
   * revoga a sessão inteira (o atacante e a vítima perdem o acesso; a vítima refaz login).
   */
  async rotacionar(refreshToken: string): Promise<ResultadoRotacao> {
    if (!refreshToken || refreshToken.length > 128) throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    const hash = hashToken(refreshToken);

    const resultado = await this.dataSource.transaction(async (em) => {
      const token = await em.findOne(RefreshToken, {
        where: { tokenHash: hash },
        lock: { mode: 'pessimistic_write' },
      });
      if (!token) return { erro: true as const };

      const sessao = await em.findOne(SessaoAuth, {
        where: { id: token.sessaoId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!sessao || sessao.revogadoEm) return { erro: true as const };

      const agora = Date.now();
      if (sessao.expiraEm.getTime() <= agora || sessao.ultimoUsoEm.getTime() + SESSION_IDLE_MS <= agora) {
        await em.update(SessaoAuth, { id: sessao.id }, { revogadoEm: new Date(), motivoRevogacao: 'expirada' });
        return { erro: true as const, revogada: sessao.id, motivo: 'expirada' };
      }

      if (token.usadoEm) {
        if (agora - token.usadoEm.getTime() <= REFRESH_REUSE_GRACE_MS) {
          return { tipo: 'concorrente' as const, sessao };
        }
        await em.update(SessaoAuth, { id: sessao.id }, { revogadoEm: new Date(), motivoRevogacao: 'reuso_refresh' });
        return { erro: true as const, reuso: sessao.id, revogada: sessao.id, motivo: 'reuso_refresh' };
      }

      const novo = this.novoTokenOpaco();
      await em.update(RefreshToken, { id: token.id }, { usadoEm: new Date(agora) });
      await em.save(em.create(RefreshToken, { id: randomUUID(), sessaoId: sessao.id, tokenHash: hashToken(novo), usadoEm: null }));
      sessao.ultimoUsoEm = new Date(agora);
      await em.update(SessaoAuth, { id: sessao.id }, { ultimoUsoEm: sessao.ultimoUsoEm });
      return { tipo: 'rotacionado' as const, sessao, refreshToken: novo };
    });

    if ('erro' in resultado) {
      // A transação já confirmou a revogação: derruba os sockets da sessão (fora da transação).
      if ('revogada' in resultado && resultado.revogada && resultado.motivo) {
        this.notificarRevogacao(resultado.revogada, resultado.motivo);
      }
      if ('reuso' in resultado) {
        this.logger.warn(`Reuso de refresh token detectado: sessão ${resultado.reuso} revogada.`);
      }
      throw new UnauthorizedException(MSG_SESSAO_INVALIDA);
    }
    return resultado;
  }

  /** Sessão existe, pertence à conta, não foi revogada e não expirou. */
  async estaAtiva(sessaoId: string, papel: PapelSessao, contaId: number): Promise<boolean> {
    if (!/^[0-9a-f-]{36}$/i.test(sessaoId)) return false;
    const sessao = await this.sessaoRepo.findOne({
      where: { id: sessaoId },
      select: ['id', 'papel', 'contaId', 'revogadoEm', 'expiraEm'],
    });
    return (
      !!sessao &&
      sessao.papel === papel &&
      sessao.contaId === contaId &&
      !sessao.revogadoEm &&
      sessao.expiraEm.getTime() > Date.now()
    );
  }

  async buscarPorRefresh(refreshToken: string): Promise<SessaoAuth | null> {
    if (!refreshToken || refreshToken.length > 128) return null;
    const token = await this.dataSource.getRepository(RefreshToken).findOne({
      where: { tokenHash: hashToken(refreshToken) },
      relations: { sessao: true },
    });
    return token?.sessao ?? null;
  }

  async revogar(sessaoId: string, motivo: string): Promise<void> {
    await this.sessaoRepo.update({ id: sessaoId, revogadoEm: IsNull() }, { revogadoEm: new Date(), motivoRevogacao: motivo });
    this.notificarRevogacao(sessaoId, motivo);
  }

  async revogarTodas(papel: PapelSessao, contaId: number, motivo: string): Promise<void> {
    await this.sessaoRepo.update({ papel, contaId, revogadoEm: IsNull() }, { revogadoEm: new Date(), motivoRevogacao: motivo });
  }

  /** Remove sessões expiradas/revogadas há mais de 1 dia (idempotente entre instâncias). */
  async limparExpiradas(): Promise<void> {
    try {
      const limite = new Date(Date.now() - 86_400_000);
      await this.sessaoRepo.delete({ expiraEm: LessThan(limite) });
      await this.sessaoRepo.delete({ revogadoEm: LessThan(limite) });
      await this.sessaoRepo.delete({ ultimoUsoEm: LessThan(new Date(limite.getTime() - SESSION_IDLE_MS)) });
    } catch (err) {
      this.logger.warn(`Falha na limpeza de sessões: ${(err as Error).message}`);
    }
  }
}
