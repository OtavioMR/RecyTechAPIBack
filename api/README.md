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
