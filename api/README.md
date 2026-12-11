# RecyTech API

API RESTful em **NestJS 11 + TypeScript + TypeORM + PostgreSQL** para a plataforma **RecyTech** (conexão estilo Uber/99 entre **Moradores** e **Catadores**).

---

## 1. URLs Principais (VS Code)

Ao iniciar a aplicação na porta padrão (`3000`), os seguintes endereços ficam disponíveis:

| Serviço | URL |
| :--- | :--- |
| **Aplicação (API Base)** | `http://localhost:3000` |
| **Swagger UI (Documentação Interativa)** | `http://localhost:3000/api` |
| **Swagger JSON (OpenAPI)** | `http://localhost:3000/api-json` |
| **Health Check (API + PostgreSQL)** | `http://localhost:3000/health` |

---

## 2. Como Executar Localmente

1. No seu **PostgreSQL local**, crie os bancos `recytech` e `recytech_test`.
2. Configure suas credenciais locais em `RecyTechAPIBack/api/.env` (`DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `DB_TEST_DATABASE`).
3. Instale as dependências (caso necessário) e inicie o servidor:

```bash
npm install
npm run start:dev
```

---

## 3. Testes Automatizados

```bash
# Testes unitários (com mocks)
npm test

# Testes E2E e de concorrência (conecta no DB_TEST_DATABASE do .env)
npm run test:e2e
```

## Geocodificação centralizada (REC-27)

O navegador **não** acessa Nominatim, Photon, ViaCEP, ipwho.is nem get.geojs.io. Tudo passa por `GET /geocoding/*`
(`places`, `reverse`, `forward`, `cep/:cep`, `cep-by-street`, `ip`), autenticado (morador/catador), somente leitura.

- Provedores fixos em `src/geocoding/geocoding.constants.ts` (allowlist); URL base sobrescrevível por `GEOCODING_*_URL` (https em produção). `GEOCODING_DISABLED_PROVIDERS` desliga provedores.
- Validação estrita (DTOs; texto sem caracteres de controle; coordenadas dentro do Brasil; UF/CEP por regex).
- Limites: por IP (`@Throttle`, 120/min) e por conta (60/min, 429 + `Retry-After`); fila por provedor com intervalo mínimo (Nominatim ≤ 1 req/s) e disjuntor.
- Timeout de 4–5 s por provedor, resposta ≤ 512 KB, sem redirecionamentos, erros genéricos (502/503) para o cliente.
- Sem persistência nem cache de endereços/coordenadas; logs só registram provedor e tipo de falha. `Cache-Control: no-store`.
- `/geocoding/ip` usa sempre o IP da própria requisição (configure `TRUST_PROXY` corretamente) e ignora IPs privados.
- Defina `GEOCODING_CONTACT` (e-mail/URL institucional) para o User-Agent exigido pela política do Nominatim.
