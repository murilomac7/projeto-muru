# Projeto Muru — pré-lançamento

Landing de pré-cadastro para a futura rede social. Nesta fase **não há** login, feed, comunidades nem convites reais.

**Muru** é nome de trabalho. A página aceita sugestões abertas para o nome definitivo.

## Stack

- Frontend estático (`public/`)
- API Node/Express (`server/`)
- PostgreSQL para persistência da waitlist
- SMTP Hostinger (`convites@macode.tech`) com fila, retries, limite diário (1000 / safe 900) e templates HTML
- Fontes Fraunces/Manrope hospedadas localmente (sem Google Fonts)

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
3. `PUBLIC_BASE_URL=https://muru.macode.tech`
4. SMTP Hostinger com `SMTP_USER=convites@macode.tech`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_FROM_NAME`
5. `PRIVACY_EMAIL=privacidade@macode.tech`
6. Deploy via GitHub ou `railway up`

### DNS do subdomínio `muru.macode.tech`

Na Hostinger (DNS de `macode.tech`), criar:

| Tipo | Nome | Valor |
|---|---|---|
| CNAME | `muru` | `cjvcpfkq.up.railway.app` |
| TXT | `_railway-verify.muru` | `railway-verify=10b32d7aae3bb02fc045a32fdb981844e422b05e4e127474540f6402f30f5d3d` |

Aguarde a propagação e a emissão do certificado SSL no Railway.

## API

| Método | Caminho | Função |
|---|---|---|
| `POST` | `/api/waitlist` | Pré-cadastro com consentimentos |
| `GET` | `/api/waitlist/confirm-peek?token=` | Valida token sem consumir |
| `POST` | `/api/waitlist/confirm` | Confirma e-mail |
| `POST` | `/api/waitlist/resend` | Reenvia confirmação |
| `GET` | `/api/waitlist/cancel-peek?token=` | Valida token de cancelamento |
| `POST` | `/api/waitlist/unsubscribe` | Cancela inscrição |
| `POST` | `/api/waitlist/updates/opt-out` | Revoga só novidades |
| `GET` | `/api/privacy-meta` | Metadados da política |
| `GET` | `/api/health` | Saúde |
| `POST` | `/api/internal/cleanup` | Limpeza de retenção (requer segredo) |
| `POST` | `/api/internal/mail/process` | Processa fila de e-mails (requer segredo) |
| `POST` | `/api/internal/invites` | Enfileira convites futuros `{ inviteUrl, entryIds?\|emails? }` |

## Privacidade

- Controladora: MACODE (CNPJ 60.305.641/0001-86)
- Canal: `privacidade@macode.tech`
- Página: `/privacidade`
- Double opt-in, cancelamento e opt-out de novidades
- Retenção automática de pendentes/cancelados/expirados

## Escopo

Somente lista de espera. Sem rede social nesta etapa.
