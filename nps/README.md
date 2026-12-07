# Sistema de NPS da Clínica — versão com Postgres

Este projeto tem estas partes:

- `schema.sql` → o esquema do banco de dados (rodado automaticamente pelo Docker)
- `server.js` (+ `package.json`) → o backend em Node.js que fala com o Postgres
- `public/index.html` → a tela que o paciente e a equipe usam (front-end)
- `Dockerfile` + `docker-compose.yml` → sobem tudo isso (app + banco) de uma vez no seu servidor

O front-end não fala mais direto com nenhum banco — ele chama a API do `server.js`, que é quem conversa com o Postgres. Isso é necessário porque nenhum navegador tem permissão de se conectar direto a um banco de dados, por segurança.

**Se você já tem um servidor próprio com Docker**, pule direto para a seção **"4. Suba no seu servidor com Docker"** — ela já cuida de criar o banco, não precisa das seções 1 a 3. As seções abaixo são para quem prefere um banco gerenciado (Neon/Supabase) e rodar o Node.js separadamente, sem Docker.

## 1. Crie o banco Postgres (pule se for usar Docker)

Você precisa de um Postgres em algum lugar. Duas opções fáceis e com plano gratuito:

- **[Neon](https://neon.tech)** — Postgres serverless, plano grátis generoso
- **[Supabase](https://supabase.com)** — Postgres com painel visual, plano grátis

Depois de criar o banco, pegue a **connection string** (algo como `postgresql://usuario:senha@host/banco?sslmode=require`) e rode o conteúdo de `schema.sql` nele (o próprio painel do Neon/Supabase tem um "SQL Editor" onde você cola e executa).

## 2. Configure as variáveis de ambiente (pule se for usar Docker)

Copie `.env.example` para `.env` e preencha:

```
DATABASE_URL=postgresql://usuario:senha@host/banco?sslmode=require
STAFF_PIN=1234
PORT=3000
```

Troque `STAFF_PIN` pelo PIN que a equipe vai usar para abrir o painel (o mesmo gesto de "pressionar e segurar o título" que já existia continua funcionando).

## 3. Rode localmente sem Docker (pule se for usar Docker)

Você precisa do [Node.js](https://nodejs.org) instalado (versão 18 ou mais recente).

```bash
npm install
npm start
```

Abra `http://localhost:3000` no navegador — a mesma tela de sempre deve aparecer, agora salvando no Postgres.

## 4. Suba no seu servidor com Docker (recomendado, se você já tem servidor próprio)

Este projeto já vem com `Dockerfile` e `docker-compose.yml` prontos — eles sobem o app **e** o Postgres juntos, isolados, sem você precisar instalar nada além do Docker no servidor.

### Passo a passo

1. Copie a pasta inteira do projeto para o seu servidor (via `scp`, `git clone`, ou como preferir).
2. Copie o arquivo de variáveis:
   ```bash
   cp .env.docker.example .env
   ```
3. Edite o `.env` e troque **pelo menos** `POSTGRES_PASSWORD` e `STAFF_PIN` pelos valores reais que vocês vão usar.
4. Suba tudo:
   ```bash
   docker compose up -d --build
   ```
5. Pronto. O sistema estará disponível em `http://IP_DO_SEU_SERVIDOR:3000` (ou a porta que você definiu em `APP_PORT`).

O que acontece por trás:
- O container do Postgres roda o `schema.sql` automaticamente **na primeira vez** que sobe (o banco fica salvo num volume Docker chamado `nps_pgdata`, então os dados sobrevivem a reinicializações e updates).
- O container do app espera o Postgres estar pronto (healthcheck) antes de iniciar.
- Os dois containers conversam entre si pela rede interna do Docker — o Postgres não fica exposto pra fora do servidor, só o app.

### Comandos úteis do dia a dia

```bash
docker compose logs -f app        # ver os logs do servidor em tempo real
docker compose down               # parar tudo (os dados continuam salvos)
docker compose up -d --build      # subir de novo depois de alguma mudança no código
docker compose exec db psql -U nps -d nps_clinica   # entrar direto no banco, se precisar
```

### Deixando acessível de fora (opcional)

Se quiser um endereço com HTTPS (ex: `https://nps.suaclinica.com.br`) em vez de `IP:3000`, o caminho mais comum é colocar um proxy reverso na frente (Nginx, Caddy ou Traefik) apontando pra porta 3000 do container `app`. Se quiser, posso montar essa configuração também — só me diga se você já tem algum proxy reverso rodando no servidor ou se seria do zero.

## 5. Alternativa sem Docker (rodar Node.js direto)

Se preferir não usar Docker, ainda dá pra rodar manualmente:

## Segurança

- O paciente **nunca** precisa de senha para enviar uma resposta.
- O painel da equipe (listar respostas, marcar como resolvido) exige o PIN, verificado no servidor — não dá para burlar só editando o HTML.
- **Troque o `STAFF_PIN` do valor padrão (`1234`)** antes de colocar em produção.
- O `.env` com a senha real do banco nunca deve ir para um repositório público. Use as variáveis de ambiente do próprio serviço de hospedagem.

## Estrutura de dados salva

Cada resposta salva no Postgres tem: nota (0–10), setor avaliado, comentário, nome/telefone de contato (se o paciente informou), se já foi resolvida (para detratores) e data/hora.

## Integração com o sistema Totem (dashboard de NPS)

O dashboard **NPS e avaliações** (Analíticos → Experiência do paciente) lê as respostas por uma rota só de leitura:

`GET /api/integracao/respostas?inicio=AAAA-MM-DD&fim=AAAA-MM-DD` com o cabeçalho `Authorization: Bearer <NPS_API_TOKEN>`.

1. Gere um token: `openssl rand -hex 32`.
2. Coloque em `NPS_API_TOKEN` no `.env` deste projeto e suba de novo (`docker compose up -d --build`).
3. No backend do Totem, configure `NPS_URL` (ex.: `http://IP_DO_SERVIDOR:3000`) e o mesmo `NPS_API_TOKEN`.

Sem `NPS_API_TOKEN` a rota responde 503 (desligada). O PIN da equipe não dá acesso a ela.

## Atualizar no servidor sem perder as respostas

As respostas ficam no volume do Docker `nps_pgdata`. Atualizar o app **não** apaga esse volume, desde que:

- o comando seja rodado **na mesma pasta** de sempre (o Docker usa o nome da pasta no nome do volume);
- **nunca** se use `docker compose down -v` (o `-v` apaga os volumes).

Passos:

1. Backup antes (recomendado):
   `docker compose exec -T db pg_dump -U nps nps_clinica > backup-nps-$(date +%F).sql`
   (troque `nps` / `nps_clinica` se mudou `POSTGRES_USER` / `POSTGRES_DB` no `.env`).
2. Copie por cima os arquivos novos: `server.js`, `public/`, `schema.sql`, `docker-compose.yml`, `README.md`.
   Não substitua o seu `.env`.
3. Recrie só o app: `docker compose up -d --build app`
4. Confira: `docker compose logs app --tail 20` deve mostrar "Servidor NPS rodando". Na primeira subida da
   versão com protocolo aparece também "Protocolo gerado para N resposta(s) antiga(s)".

Ao iniciar, o servidor só ACRESCENTA a coluna `protocol` (se ainda não existir) e preenche o protocolo das
respostas antigas. Nada é apagado. Se o banco não responder, o app tenta 10 vezes e encerra sem mexer em nada.

## Protocolo

Cada resposta recebe um protocolo `NPS-AAMMDD-0042` (data de São Paulo + número da resposta). Ele aparece na tela
de agradecimento (que agora fica 12 s para o paciente anotar), no painel da equipe (com busca por protocolo),
no CSV e no dashboard do Totem.
