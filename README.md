# RecyTech API

Projeto **RecyTech** — Projeto Integrador do curso de **DSM da Fatec**, repositório responsável pela API RESTful e regras de negócio da plataforma de coleta inteligente de resíduos recicláveis (modelo Uber/99 conectando **Moradores** e **Catadores**).

---

## 1. Tecnologias e Estrutura

- **Framework:** NestJS 11 + TypeScript 5.7
- **Banco de Dados:** PostgreSQL local + TypeORM 0.3
- **Segurança:** JWT (`@nestjs/jwt` + `passport-jwt`), `bcrypt` (custo 12), `helmet`, `@nestjs/throttler` (rate limiting), `ValidationPipe` global e `ClassSerializerInterceptor`
- **Documentação:** Swagger / OpenAPI 3 (`@nestjs/swagger`)
- **Testes:** Jest + Supertest (unitários e E2E reais contra banco isolado `recytech_test`)

```text
RecyTechAPIBack/
├── README.md                   # Documentação principal (este arquivo)
└── api/
    ├── .env.example            # Modelo de variáveis de ambiente
    ├── .env                    # Variáveis de ambiente locais (PostgreSQL local)
    ├── src/                    # Código-fonte dos módulos NestJS
    └── test/                   # Testes E2E e de concorrência
```

---

## 2. Arquitetura, Segurança e Regras de Negócio

- **Separação de Papéis (RBAC):** `JwtAuthGuard` + `RolesGuard` diferenciam tokens de `usuario` (Morador) e `catador`, impedindo acesso cruzado entre tabelas e ataques BOLA/IDOR (rotas pessoais usam `/me` ou validam propriedade do recurso).
- **Privacidade e LGPD:**
  - A coluna `senha` possui `select: false` e `@Exclude()`, nunca sendo retornada em respostas JSON.
  - A plataforma não coleta nem armazena CPF; a identificação é feita por **e-mail e telefone**.
  - Para aceitar coletas, o catador precisa apenas ter **telefone cadastrado** e **pelo menos 1 veículo registrado**.
- **Consistência Transacional (Zero Race Condition):**
  - Cadastros de Morador e Catador usam `DataSource.transaction` (criando conta + dados de contato atomicamente).
  - O aceite de coleta (`POST /pedidos/:id/aceitar`) usa lock pessimista (`SELECT ... FOR UPDATE`), garantindo que apenas 1 catador vença mesmo em requisições simultâneas no mesmo milissegundo (`200 OK` para o vencedor e `409 Conflict` para os demais).
- **Recusa Individual (Modelo Uber/99):** quando um catador recusa um pedido (`POST /pedidos/:id/recusar`), o registro vai para `recusas_pedido`, ocultando o pedido apenas para ele enquanto continua `pendente` para outros catadores.

### Máquina de Estados do Pedido

```text
pendente ──(aceitar)──► aceito ──(a_caminho)──► a_caminho ──(em_coleta)──► em_coleta ──(concluido)──► concluido
   │                      │                         │
   │ (cancelar morador)   │ (desistir -> pendente)  │ (cancelar catador)
   ▼                      ▼                         ▼
cancelado              pendente                 cancelado
```

---

## 3. URLs Principais da Aplicação

Com o servidor rodando na porta padrão (`3000`):

| Serviço | URL |
| :--- | :--- |
| **Aplicação (API Base)** | `http://localhost:3000` |
| **Swagger UI (Documentação Interativa)** | `http://localhost:3000/api` |
| **Swagger JSON (OpenAPI)** | `http://localhost:3000/api-json` |
| **Health Check (API + PostgreSQL)** | `http://localhost:3000/health` |

---

## 4. Como Configurar e Rodar Localmente (VS Code + PostgreSQL Local)

### Passo 1 — Criar os bancos no seu PostgreSQL local
No **pgAdmin** ou via `psql`, crie o banco principal e (opcionalmente para rodar testes E2E) o banco de testes:

```sql
CREATE DATABASE recytech;
CREATE DATABASE recytech_test;
```

### Passo 2 — Configurar suas credenciais em `api/.env`
Abra o arquivo `RecyTechAPIBack/api/.env` e preencha com os dados do seu PostgreSQL local:

```env
NODE_ENV=development
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=sua_senha_do_postgres
DB_DATABASE=recytech
DB_TEST_DATABASE=recytech_test

JWT_SECRET=recytech_super_secret_jwt_key_change_in_prod
JWT_EXPIRES_IN=1h

CORS_ORIGIN=*
```

### Passo 3 — Instalar dependências e iniciar a API
No terminal do VS Code, dentro da pasta `RecyTechAPIBack/api/`:

```bash
npm install
npm run start:dev
```

Ao iniciar, o TypeORM cria/sincroniza as tabelas automaticamente no banco `recytech` e o `TipoLixoService` popula as categorias padrão de recicláveis.

---

## 5. Mapa de Endpoints REST

### Sistema
- `GET /` — Informações da API
- `GET /health` — Status da API e conectividade com o PostgreSQL

### Autenticação (`/auth`)
- `POST /auth/login/usuario` — Login de Morador (retorna `access_token`)
- `POST /auth/login/catador` (alias `POST /auth/catador/login`) — Login de Catador
- `GET /auth/me` — Dados e papel (`usuario` ou `catador`) do token autenticado

### Moradores (`/usuarios`, `/dados-usuario`, `/enderecos`)
- `POST /usuarios` — Cadastro de Morador (público)
- `GET /usuarios/me` | `PATCH /usuarios/me` | `DELETE /usuarios/me` — Perfil do Morador autenticado
- `GET /dados-usuario/me` | `PATCH /dados-usuario/me` — Telefone e e-mail do Morador
- `POST /enderecos` | `GET /enderecos` | `GET /enderecos/:id` | `PATCH /enderecos/:id` | `DELETE /enderecos/:id` — Endereços do Morador

### Catadores (`/catadores`, `/dados-catador`, `/veiculos`)
- `POST /catadores` — Cadastro de Catador (público)
- `GET /catadores/me` | `PATCH /catadores/me` | `DELETE /catadores/me` — Perfil do Catador autenticado
- `GET /dados-catador/me` | `PATCH /dados-catador/me` — Telefone e e-mail do Catador
- `POST /veiculos` | `GET /veiculos` | `GET /veiculos/:id` | `PATCH /veiculos/:id` | `DELETE /veiculos/:id` — Veículos do Catador

### Tipos de Lixo (`/tipos-lixo`)
- `GET /tipos-lixo` — Lista categorias ativas (seeder automático: *Plástico, Papel e Papelão, Vidro, Metal e Alumínio, Eletrônicos, Óleo de Cozinha*)
- `POST /tipos-lixo` — Cadastra nova categoria (autenticado)

### Pedidos de Coleta (`/pedidos`)
- `POST /pedidos` *(Morador)* — Cria pedido de coleta com endereço e itens
- `GET /pedidos/meus` *(Morador / Catador)* — Lista pedidos do Morador ou coletas do Catador (filtro opcional `?status=`)
- `GET /pedidos/disponiveis` *(Catador)* — Lista pedidos `pendente` excluindo os recusados por este catador
- `GET /pedidos/:id` *(Morador / Catador)* — Detalhes do pedido autorizado
- `POST /pedidos/:id/aceitar` *(Catador)* — Aceite atômico com lock pessimista (`FOR UPDATE`)
- `POST /pedidos/:id/recusar` *(Catador)* — Oculta o pedido apenas para este catador
- `PATCH /pedidos/:id/status` *(Catador)* — Avança status (`a_caminho`, `em_coleta`, `concluido`, `cancelado`) ou desiste (`pendente`)
- `POST /pedidos/:id/cancelar` *(Morador)* — Cancela pedido `pendente` ou `aceito`

---

## 6. Testes Automatizados

Na pasta `RecyTechAPIBack/api/`:

```bash
# Testes unitários (19 suítes com mocks)
npm test

# Testes E2E e de concorrência contra o PostgreSQL local (usa DB_TEST_DATABASE do .env)
npm run test:e2e
```
