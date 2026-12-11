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
});
