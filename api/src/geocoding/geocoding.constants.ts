/**
 * REC-27: constantes da geocodificação centralizada no backend.
 * O navegador nunca contata os provedores; só este módulo (allowlist fixa abaixo).
 */
export type ProviderId = 'nominatim' | 'photon' | 'viacep' | 'ipwho' | 'geojs';

export interface ProviderConfig {
  /** Origem base (https). Pode ser sobrescrita por variável de ambiente (ver `env.validation.ts`). */
  baseUrl: string;
  /** Timeout por requisição ao provedor. */
  timeoutMs: number;
  /** Intervalo mínimo entre requisições ao provedor (a política do Nominatim exige ≤ 1 req/s). */
  minIntervalMs: number;
  /** Máximo de requisições aguardando a vez; acima disso responde "ocupado" em vez de empilhar. */
  maxQueue: number;
}

export const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  nominatim: {
    baseUrl: 'https://nominatim.openstreetmap.org',
    timeoutMs: 5_000,
    minIntervalMs: 1_100,
    maxQueue: 6,
  },
  photon: {
    baseUrl: 'https://photon.komoot.io',
    timeoutMs: 5_000,
    minIntervalMs: 250,
    maxQueue: 8,
  },
  viacep: {
    baseUrl: 'https://viacep.com.br',
    timeoutMs: 5_000,
    minIntervalMs: 100,
    maxQueue: 10,
  },
  ipwho: {
    baseUrl: 'https://ipwho.is',
    timeoutMs: 4_000,
    minIntervalMs: 100,
    maxQueue: 10,
  },
  geojs: {
    baseUrl: 'https://get.geojs.io',
    timeoutMs: 4_000,
    minIntervalMs: 100,
    maxQueue: 10,
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];

/** Variável de ambiente que sobrescreve a URL base de cada provedor. */
export const PROVIDER_URL_ENV: Record<ProviderId, string> = {
  nominatim: 'GEOCODING_NOMINATIM_URL',
  photon: 'GEOCODING_PHOTON_URL',
  viacep: 'GEOCODING_VIACEP_URL',
  ipwho: 'GEOCODING_IPWHO_URL',
  geojs: 'GEOCODING_GEOJS_URL',
};

/** Lista (separada por vírgula) de provedores desligados pelo operador. */
export const DISABLED_PROVIDERS_ENV = 'GEOCODING_DISABLED_PROVIDERS';
/** Contato incluído no User-Agent exigido pela política do Nominatim (opcional; nunca fixo no código). */
export const CONTACT_ENV = 'GEOCODING_CONTACT';

/** Tamanho máximo aceito da resposta de um provedor. */
export const MAX_UPSTREAM_BYTES = 512 * 1024;
/** Falhas consecutivas que abrem o disjuntor de um provedor e por quanto tempo. */
export const CIRCUIT_FAILURE_THRESHOLD = 5;
export const CIRCUIT_OPEN_MS = 30_000;

/** Orçamento por usuário autenticado (REC-27). Em `NODE_ENV=test` é praticamente ilimitado. */
export const USER_RATE_LIMIT = 60;
export const USER_RATE_WINDOW_MS = 60_000;
/** Limite por IP da camada global do throttler nestas rotas (vários usuários podem dividir um IP/NAT). */
export const IP_RATE_LIMIT = 120;

export function limiteGeocodingPorUsuario(): number {
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.E2E_THROTTLE_STRICT !== 'true'
  )
    return 100_000;
  return USER_RATE_LIMIT;
}

export function limiteGeocodingPorIp(): number {
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.E2E_THROTTLE_STRICT !== 'true'
  )
    return 100_000;
  return IP_RATE_LIMIT;
}

/** Caixa envolvente do Brasil (com folga): a plataforma só opera no país. */
export const BRAZIL_BBOX = {
  latMin: -35,
  latMax: 6,
  lngMin: -75,
  lngMax: -27,
} as const;

/** Rejeita caracteres de controle (inclui CR/LF/NUL) em qualquer texto livre. */
// eslint-disable-next-line no-control-regex
export const NO_CONTROL_CHARS = /^[^\u0000-\u001f\u007f]*$/;

export const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;
