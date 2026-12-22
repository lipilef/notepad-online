# aNote — Bloco de Notas Online

Bloco de notas online completo inspirado no **aNotepad.com**, hospedado no **GitHub Pages** e arquitetado com camada desacoplada para migração rápida para qualquer provedor no futuro.

## Funcionalidades

- **Separação por Sessão + Login opcional**:
  - Crie, renomeie, alterne e exclua **sessões independentes** sem precisar criar conta.
  - Crie uma conta / faça login quando quiser e importe automaticamente as notas e anexos da sessão atual para a conta.
- **Anexos de Arquivos liberados (com ou sem conta)**:
  - Arraste e solte arquivos em qualquer lugar da nota, clique em **Anexar arquivo** ou cole imagens (`Ctrl+V`).
  - **Gravação de áudio** direto do navegador anexada à nota.
  - Pré-visualização embutida para imagens, PDFs, áudios, vídeos e textos, além de inserção direta de imagens no editor Rich Text / Markdown.
  - Armazenamento em **IndexedDB** (suporta arquivos grandes sem o limite de 5 MB do `localStorage`).
- **6 Modos de Nota**:
  - **Texto Simples** (com opção de fonte monoespaçada)
  - **Texto Rico** (formatação completa, tabelas, links, imagens, citações e código)
  - **Markdown** com visualização dividida ao vivo
  - **Lista de Tarefas** (checklists com barra de progresso e reordenação)
  - **Planilha** com suporte a fórmulas (`=SUM(A1:A5)`, `=AVG(...)`, `=A1+B1`) e CSV
  - **Quadro Branco** interativo (caneta, marca-texto, formas, borracha, exportar ou anexar PNG)
- **Organização e Produtividade**:
  - Coleções coloridas, fixar notas, busca instantânea (inclusive pelo nome dos anexos), ordenação e auto-save.
  - **Histórico de Versões** (até 50 revisões por nota com restauração em 1 clique).
- **Compartilhamento e Permissões**:
  - **Privada**, **Pública** ou **Protegida por Senha** (criptografia **AES-GCM 256-bit** + compressão direto na URL `#share=...` — funciona 100% estático no GitHub Pages!).
  - Exportação para `.txt`, `.md`, `.html`, `.doc` (Word), `.csv`, **PDF/Impressão** e pacote `.anote.json`.
  - Importação de documentos `.txt`, `.md`, `.html`, `.csv`, `.docx` e `.anote.json`.
- **Temas e Idioma**:
  - Temas **Claro**, **Quente (Papel)** e **Escuro**, com alternância entre **Português (BR)** e **Inglês**.

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Para gerar o build de produção:

```bash
npm run build
```

## Migração para Outro Provedor

Veja o passo a passo completo em [`MIGRATION.md`](MIGRATION.md) (inclui backend REST em `server/`, `schema.sql`, `Dockerfile` e `docker-compose.yml`).
