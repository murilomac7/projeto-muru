# Projeto Muru — pré-lançamento

Landing de pré-cadastro para a futura rede social. Nesta fase **não há** login, feed, comunidades nem convites reais.

**Muru** é nome de trabalho. A página aceita sugestões abertas para o nome definitivo.

## Stack

- Frontend estático (`public/`)
- API Node/Express (`server/`)
- PostgreSQL para persistência da waitlist
- SMTP opcional para double opt-in

## Local

```bash
cp .env.example .env
# Para rodar sem Postgres localmente:
echo 'ALLOW_MEMORY_STORE=true' >> .env

npm install
npm run dev
```

Com Postgres:

```bash
DATABASE_URL=postgresql://... npm run dev
```

## Railway

1. Serviço web + plugin Postgres
2. Variável `DATABASE_URL` apontando para o Postgres
3. `PUBLIC_BASE_URL` com a URL pública
4. Deploy via GitHub ou `railway up`

## API

| Método | Caminho | Função |
|---|---|---|
| `POST` | `/api/waitlist` | Pré-cadastro `{ email, nameSuggestion? }` |
| `GET` | `/api/waitlist/confirm-peek?token=` | Valida token sem consumir |
| `POST` | `/api/waitlist/confirm` | Confirma e-mail |
| `POST` | `/api/waitlist/resend` | Reenvia confirmação |
| `POST` | `/api/waitlist/unsubscribe` | Cancela inscrição |
| `GET` | `/api/health` | Saúde |

## Escopo

Somente lista de espera. Sem rede social nesta etapa.
