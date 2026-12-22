# Guia de Migração de Provedor — aNote

Este projeto foi construído desde o início com a camada desacoplada [`StorageProvider`](src/services/providers/types.ts), permitindo rodar **100% estático no GitHub Pages** hoje e migrar para qualquer outro provedor sem reescrever a interface.

---

## Cenário 1 — Migrar a hospedagem estática (Vercel, Netlify, Cloudflare Pages, etc.)

Se você quiser apenas sair do GitHub Pages mantendo o modo local (IndexedDB):

1. Conecte este repositório no provedor escolhido (Vercel, Netlify ou Cloudflare Pages).
2. Configure o build:
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
   - **Variáveis de ambiente:** `VITE_STORAGE_DRIVER=local` (padrão) e `VITE_BASE_PATH=/`
3. Pronto! Como os dados ficam no navegador do usuário, cada usuário pode levar suas notas clicando em **Backup e Migração → Exportar Backup Completo (.json)** no endereço antigo e **Importar Backup (.json)** no novo domínio.

---

## Cenário 2 — Migrar para servidor completo com banco e sincronização entre dispositivos (VPS, Railway, Render, Fly.io, Coolify, Cloud Run)

O repositório já inclui o backend de referência em [`server/index.mjs`](server/index.mjs) e o [`Dockerfile`](Dockerfile) multi-stage pronto para produção.

### Passo 1: Subir com Docker (mais rápido)

```bash
docker compose up -d --build
```

O container já compila o front-end com `VITE_STORAGE_DRIVER=api` e `VITE_API_BASE_URL=/api`, servindo o site + API + upload de anexos na porta `4000` com volume persistente em `/data`.

### Passo 2: Variáveis de ambiente em produção

- `PORT`: porta HTTP (padrão `4000`)
- `AUTH_SECRET`: chave secreta longa para assinar tokens de autenticação
- `DATA_DIR`: diretório persistente para banco e arquivos anexados (padrão `/data`)
- `MAX_UPLOAD_BYTES`: limite máximo por arquivo anexado (padrão `52428800` = 50 MB)

### Passo 3: Evoluir para PostgreSQL + S3 / Cloudflare R2 / Cloud Storage

- O arquivo [`server/schema.sql`](server/schema.sql) contém todas as tabelas relacionais prontas (`sessions`, `users`, `collections`, `notes`, `note_versions`, `attachments`).
- O front-end (`RemoteApiProvider`) não precisa de nenhuma alteração ao trocar o armazenamento interno do servidor para PostgreSQL + S3/R2!

### Passo 4: Migrar suas notas do GitHub Pages para o novo servidor

1. No site do GitHub Pages, clique em **Backup e Migração** (rodapé da barra lateral).
2. Clique em **Exportar Backup Completo (.json)** — isso exporta notas, coleções, histórico de versões e todos os anexos.
3. No novo servidor, faça login na sua conta, abra **Backup e Migração** e clique em **Importar Backup (.json)**.
