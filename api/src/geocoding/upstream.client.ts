import { Injectable, Logger } from '@nestjs/common';
import {
  CIRCUIT_FAILURE_THRESHOLD,
  CIRCUIT_OPEN_MS,
  CONTACT_ENV,
  DISABLED_PROVIDERS_ENV,
  MAX_UPSTREAM_BYTES,
  PROVIDER_URL_ENV,
  PROVIDERS,
  type ProviderConfig,
  type ProviderId,
} from './geocoding.constants';

export type UpstreamErrorKind =
  | 'disabled'
  | 'circuit-open'
  | 'busy'
  | 'timeout'
  | 'network'
  | 'http'
  | 'invalid';

/** Falha de um provedor externo. A mensagem nunca carrega consulta, coordenadas ou IP. */
export class UpstreamError extends Error {
  constructor(
    readonly provider: ProviderId,
    readonly kind: UpstreamErrorKind,
    readonly status?: number,
  ) {
    super(
      `Falha no provedor ${provider}: ${kind}${status ? ` (${status})` : ''}`,
    );
    this.name = 'UpstreamError';
  }
}

interface CircuitState {
  failures: number;
  openUntil: number;
}

/**
 * Único ponto de saída para provedores de geocodificação (REC-27). Garante: allowlist de hosts,
 * HTTPS, sem redirecionamento, timeout, limite de tamanho, espaçamento mínimo entre requisições
 * (política do Nominatim), fila limitada, disjuntor e logs sem dados pessoais (só provedor + tipo da falha).
 */
@Injectable()
export class UpstreamClient {
  private readonly logger = new Logger('Geocoding');
  private readonly tails = new Map<ProviderId, Promise<void>>();
  private readonly lastStart = new Map<ProviderId, number>();
  private readonly waiting = new Map<ProviderId, number>();
  private readonly circuits = new Map<ProviderId, CircuitState>();

  isEnabled(provider: ProviderId): boolean {
    const disabled = (process.env[DISABLED_PROVIDERS_ENV] ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return !disabled.includes(provider);
  }

  private config(provider: ProviderId): ProviderConfig {
    const base = PROVIDERS[provider];
    const override = (process.env[PROVIDER_URL_ENV[provider]] ?? '').trim();
    // Em testes automatizados não há espera artificial entre chamadas (nenhuma rede real é usada).
    const minIntervalMs =
      process.env.NODE_ENV === 'test' ? 0 : base.minIntervalMs;
    return { ...base, baseUrl: override || base.baseUrl, minIntervalMs };
  }

  /** `segments` são codificados aqui; `query` só aceita strings (sem objetos aninhados). */
  async getJson<T>(
    provider: ProviderId,
    segments: string[],
    query: Record<string, string | number> = {},
  ): Promise<T> {
    if (!this.isEnabled(provider))
      throw new UpstreamError(provider, 'disabled');

    const cfg = this.config(provider);
    const circuit = this.circuits.get(provider);
    if (circuit && circuit.openUntil > Date.now())
      throw new UpstreamError(provider, 'circuit-open');

    const base = new URL(cfg.baseUrl);
    const url = new URL(
      `${base.pathname.replace(/\/+$/, '')}/${segments.map((s) => encodeURIComponent(s)).join('/')}`,
      base.origin,
    );
    for (const [k, v] of Object.entries(query))
      url.searchParams.set(k, String(v));
    if (url.origin !== base.origin)
      throw new UpstreamError(provider, 'invalid');

    await this.agendar(provider, cfg);

    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(cfg.timeoutMs),
        headers: { Accept: 'application/json', 'User-Agent': this.userAgent() },
      });
      if (!response.ok)
        throw new UpstreamError(provider, 'http', response.status);
      const text = await this.lerLimitado(provider, response);
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        throw new UpstreamError(provider, 'invalid');
      }
      this.circuits.delete(provider);
      return data as T;
    } catch (err) {
      const upstream = this.classificar(provider, err);
      this.registrarFalha(provider, upstream);
      throw upstream;
    }
  }

  private userAgent(): string {
    const contact = (process.env[CONTACT_ENV] ?? '').trim();
    return contact ? `RecyTech-API/1.0 (${contact})` : 'RecyTech-API/1.0';
  }

  private classificar(provider: ProviderId, err: unknown): UpstreamError {
    if (err instanceof UpstreamError) return err;
    const name = (err as { name?: string } | null)?.name;
    if (name === 'TimeoutError' || name === 'AbortError')
      return new UpstreamError(provider, 'timeout');
    return new UpstreamError(provider, 'network');
  }

  private registrarFalha(provider: ProviderId, err: UpstreamError): void {
    // 4xx do provedor (exceto 429) é erro da consulta, não indisponibilidade: não abre o disjuntor.
    const indisponibilidade =
      err.kind !== 'http' ||
      err.status === undefined ||
      err.status >= 500 ||
      err.status === 429;
    if (indisponibilidade) {
      const state = this.circuits.get(provider) ?? {
        failures: 0,
        openUntil: 0,
      };
      state.failures += 1;
      if (state.failures >= CIRCUIT_FAILURE_THRESHOLD) {
        state.openUntil = Date.now() + CIRCUIT_OPEN_MS;
        state.failures = 0;
        this.logger.warn(
          `Provedor ${provider} indisponível: disjuntor aberto por ${CIRCUIT_OPEN_MS / 1000}s.`,
        );
      }
      this.circuits.set(provider, state);
    }
    // Nunca registra URL, parâmetros, coordenadas ou IP.
    this.logger.warn(
      `${err.provider}: ${err.kind}${err.status ? ` ${err.status}` : ''}`,
    );
  }

  private async lerLimitado(
    provider: ProviderId,
    response: Response,
  ): Promise<string> {
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_UPSTREAM_BYTES)
      throw new UpstreamError(provider, 'invalid');
    if (!response.body) return response.text();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_UPSTREAM_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new UpstreamError(provider, 'invalid');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  /** Serializa o início das requisições ao provedor respeitando o intervalo mínimo e a fila máxima. */
  private async agendar(
    provider: ProviderId,
    cfg: ProviderConfig,
  ): Promise<void> {
    if (cfg.minIntervalMs <= 0) return;
    const queued = this.waiting.get(provider) ?? 0;
    if (queued >= cfg.maxQueue) throw new UpstreamError(provider, 'busy');
    this.waiting.set(provider, queued + 1);

    const previous = this.tails.get(provider) ?? Promise.resolve();
    let release!: () => void;
    this.tails.set(
      provider,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    try {
      await previous;
      const wait =
        (this.lastStart.get(provider) ?? 0) + cfg.minIntervalMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      this.lastStart.set(provider, Date.now());
    } finally {
      this.waiting.set(provider, (this.waiting.get(provider) ?? 1) - 1);
      release();
    }
  }
}
