# InvestSimples (100% local)

App simples para controle de entradas/saídas e visualização de evolução financeira, com:
- Login e cadastro
- Carteira (tabela + gráfico ao longo do tempo)
- Perfil (editar **nome** e **foto** – **e-mail nunca altera**)
- Tutorial básico de investimentos
- Contato (dados fictícios)

Sem dependências externas de internet (gráfico é renderizado com Canvas puro). Persistência em arquivos JSON locais.

## Requisitos
- Linux (Ubuntu/Debian ou similar)
- Node.js 18+ e npm

### Instalar Node.js (Ubuntu 24.04+)
Você pode usar os pacotes da distro:
```bash
sudo apt update
sudo apt install -y nodejs npm
node -v
npm -v
```

## Como rodar
1. Baixe e extraia este projeto.
2. No diretório do projeto, copie o arquivo `.env.example` para `.env` e ajuste o `JWT_SECRET`:
   ```bash
   cp .env.example .env
   nano .env
   ```
3. Instale dependências e inicie:
   ```bash
   npm install
   npm start
   ```
4. Acesse: http://localhost:3000
5. Cadastre um usuário e entre. Pronto.

## Estrutura
```
investsimples/
  data/
    users.json
    transactions.json
  public/
    index.html
    app.js
    styles.css
    uploads/
      default-avatar.png
  .env.example
  package.json
  server.js
```

## Observações
- Este projeto usa **arquivos JSON** para persistir dados (sem banco). Para uso pessoal/local, é suficiente.
- Se quiser migrar para um banco (SQLite/MySQL/Postgres), posso te passar uma versão com banco e migrations.
- As rotas de API são:
  - `POST /api/auth/register` {name,email,password}
  - `POST /api/auth/login` {email,password}
  - `GET /api/me` (autenticado)
  - `PUT /api/me` {name} (autenticado)
  - `POST /api/me/avatar` (multipart "avatar") (autenticado)
  - `GET /api/transactions` (autenticado)
  - `POST /api/transactions` {type:'in'|'out', amount, date, note} (autenticado)
  - `PUT /api/transactions/:id` (autenticado)
  - `DELETE /api/transactions/:id` (autenticado)
```

## Reset rápido
Para limpar os dados (reset total), pare o servidor e apague os arquivos da pasta `data/`:
```bash
rm -f data/*.json
```

## Segurança
- As senhas são armazenadas com `bcryptjs` (hash).
- O token JWT expira em 7 dias.
- E-mail não é alterável via API de perfil (conforme requisito).
