import { EXAMPLE_JWT_SECRET, validateEnv } from './env.validation';

const base = {
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_USERNAME: 'u',
  DB_PASSWORD: 'p',
  DB_DATABASE: 'd',
  JWT_SECRET: 'a'.repeat(48),
};

describe('validateEnv (REC-21)', () => {
  beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('aceita configuração válida de produção', () => {
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGIN: 'https://app.recytech.com' }),
    ).not.toThrow();
  });

  it('rejeita JWT_SECRET curto em produção', () => {
    expect(() =>
      validateEnv({ ...base, JWT_SECRET: 'curto', NODE_ENV: 'production', CORS_ORIGIN: 'https://a.com' }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejeita o segredo de exemplo em produção', () => {
    expect(() =>
      validateEnv({ ...base, JWT_SECRET: EXAMPLE_JWT_SECRET, NODE_ENV: 'production', CORS_ORIGIN: 'https://a.com' }),
    ).toThrow(/exemplo/);
  });

  it('apenas avisa sobre segredo fraco em development', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'curto', NODE_ENV: 'development' })).not.toThrow();
    expect(console.warn).toHaveBeenCalled();
  });

  it('exige CORS_ORIGIN explícito em produção', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(/CORS_ORIGIN/);
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);
  });

  it('valida NODE_ENV como enum', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('valida TRUST_PROXY numérico', () => {
    expect(() => validateEnv({ ...base, TRUST_PROXY: 'abc' })).toThrow(/TRUST_PROXY/);
    expect(() => validateEnv({ ...base, TRUST_PROXY: '1' })).not.toThrow();
  });

  it('exige variáveis obrigatórias', () => {
    expect(() => validateEnv({ ...base, DB_HOST: '' })).toThrow(/DB_HOST/);
  });

  describe('sessão por cookie (REC-07)', () => {
    const prod = { ...base, NODE_ENV: 'production', CORS_ORIGIN: 'https://app.recytech.com' };

    it('proíbe COOKIE_SECURE=false em produção', () => {
      expect(() => validateEnv({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    });

    it('SameSite=None exige Secure', () => {
      expect(() => validateEnv({ ...base, COOKIE_SAMESITE: 'none', COOKIE_SECURE: 'false' })).toThrow(/none/);
    });

    it('limita o access token a 1h em produção', () => {
      expect(() => validateEnv({ ...prod, JWT_EXPIRES_IN: '2h' })).toThrow(/JWT_EXPIRES_IN/);
      expect(() => validateEnv({ ...prod, JWT_EXPIRES_IN: '15m' })).not.toThrow();
    });

    it('rejeita duração inválida de sessão', () => {
      expect(() => validateEnv({ ...base, SESSION_TTL_DAYS: '0' })).toThrow(/SESSION_TTL_DAYS/);
    });
  });

  describe('geocodificação (REC-27)', () => {
    const prod = { ...base, NODE_ENV: 'production', CORS_ORIGIN: 'https://a.com' };

    it('aceita URL https e lista de provedores válida', () => {
      expect(() =>
        validateEnv({ ...prod, GEOCODING_NOMINATIM_URL: 'https://nominatim.interno.test', GEOCODING_DISABLED_PROVIDERS: 'ipwho, geojs' }),
      ).not.toThrow();
    });

    it('rejeita http em produção, mas aceita fora dela', () => {
      expect(() => validateEnv({ ...prod, GEOCODING_PHOTON_URL: 'http://photon.test' })).toThrow(/GEOCODING_PHOTON_URL/);
      expect(() => validateEnv({ ...base, GEOCODING_PHOTON_URL: 'http://localhost:2322' })).not.toThrow();
    });

    it('rejeita URL inválida, com credenciais, query ou protocolo estranho', () => {
      for (const v of ['nao-e-url', 'https://u:p@host.test', 'https://host.test/?a=1', 'file:///etc/passwd', 'javascript:alert(1)']) {
        expect(() => validateEnv({ ...base, GEOCODING_VIACEP_URL: v })).toThrow(/GEOCODING_VIACEP_URL/);
      }
    });

    it('rejeita provedor desconhecido em GEOCODING_DISABLED_PROVIDERS', () => {
      expect(() => validateEnv({ ...base, GEOCODING_DISABLED_PROVIDERS: 'ipwho,google' })).toThrow(/google/);
    });
  });
});
