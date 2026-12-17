require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const STAFF_PIN = process.env.STAFF_PIN || '1234';

if (!process.env.DATABASE_URL) {
  console.error('ERRO: defina a variável de ambiente DATABASE_URL (veja .env.example).');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('sslmode=require') ? { rejectUnauthorized: false } : false
});

// Protocolo da resposta: NPS-AAMMDD-0042 (data de São Paulo + id com no mínimo 4 dígitos).
const SQL_PROTOCOLO = (id, data) =>
  `'NPS-' || to_char((${data}) AT TIME ZONE 'America/Sao_Paulo', 'YYMMDD') || '-' || lpad((${id})::text, greatest(4, length((${id})::text)), '0')`;

// Atualização do banco sem perder dados, a cada início: cria a tabela se não existir, ACRESCENTA a coluna
// "protocol" se ainda não existir e preenche o protocolo das respostas antigas. Nunca apaga nada.
async function atualizarBanco() {
  for (let tentativa = 1; ; tentativa++) {
    try {
      // Banco novo (ou externo, sem o schema.sql): cria a tabela. Se já existe, não mexe.
      await pool.query(`CREATE TABLE IF NOT EXISTS responses (
        id SERIAL PRIMARY KEY,
        score SMALLINT NOT NULL CHECK (score BETWEEN 0 AND 10),
        sector TEXT NOT NULL,
        comment TEXT DEFAULT '',
        contact_name TEXT DEFAULT '',
        contact_phone TEXT DEFAULT '',
        resolved BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query('CREATE INDEX IF NOT EXISTS idx_responses_created_at ON responses (created_at)');
      await pool.query('CREATE INDEX IF NOT EXISTS idx_responses_sector ON responses (sector)');
      await pool.query('ALTER TABLE responses ADD COLUMN IF NOT EXISTS protocol TEXT');
      const r = await pool.query(`UPDATE responses SET protocol = ${SQL_PROTOCOLO('id', 'created_at')} WHERE protocol IS NULL`);
      await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_responses_protocol ON responses (protocol)');
      if (r.rowCount) console.log(`Protocolo gerado para ${r.rowCount} resposta(s) antiga(s).`);
      return;
    } catch (err) {
      if (tentativa >= 10) throw err;
      console.error(`Banco ainda indisponível (tentativa ${tentativa}/10):`, err.message);
      await new Promise(ok => setTimeout(ok, 3000));
    }
  }
}

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Middleware simples para proteger as rotas da equipe (painel) com o PIN.
// O paciente NUNCA precisa desse PIN para enviar uma resposta.
function requireStaffPin(req, res, next) {
  const pin = req.header('x-staff-pin');
  if (pin !== STAFF_PIN) {
    return res.status(401).json({ error: 'PIN inválido ou ausente.' });
  }
  next();
}

// ---- Rota pública: paciente envia uma resposta ----
app.post('/api/responses', async (req, res) => {
  try {
    const { score, sector, comment, contactName, contactPhone } = req.body;

    if (typeof score !== 'number' || score < 0 || score > 10) {
      return res.status(400).json({ error: 'Nota inválida.' });
    }
    if (!sector || typeof sector !== 'string') {
      return res.status(400).json({ error: 'Setor é obrigatório.' });
    }

    // O protocolo usa o próprio id (único): NPS-AAMMDD-0042, com a data de São Paulo.
    const result = await pool.query(
      `WITH novo AS (SELECT nextval(pg_get_serial_sequence('responses', 'id')) AS id)
       INSERT INTO responses (id, protocol, score, sector, comment, contact_name, contact_phone)
       SELECT id, ${SQL_PROTOCOLO('id', 'now()')}, $1, $2, $3, $4, $5 FROM novo
       RETURNING id, protocol, created_at`,
      [score, sector, comment || '', contactName || '', contactPhone || '']
    );

    res.status(201).json({ ok: true, id: result.rows[0].id, protocol: result.rows[0].protocol });
  } catch (err) {
    console.error('Erro ao salvar resposta:', err);
    res.status(500).json({ error: 'Erro interno ao salvar a resposta.' });
  }
});

// ---- Rota protegida: equipe consulta as respostas para o painel ----
app.get('/api/responses', requireStaffPin, async (req, res) => {
  try {
    const { periodDays, sector } = req.query;
    const conditions = [];
    const params = [];

    if (periodDays && periodDays !== 'all') {
      params.push(parseInt(periodDays, 10));
      conditions.push(`created_at >= now() - ($${params.length} || ' days')::interval`);
    }
    if (sector && sector !== 'Todos') {
      params.push(sector);
      conditions.push(`sector = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT id, protocol, score, sector, comment, contact_name AS "contactName",
              contact_phone AS "contactPhone", resolved, created_at AS "createdAt"
       FROM responses
       ${where}
       ORDER BY created_at DESC`,
      params
    );

    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar respostas:', err);
    res.status(500).json({ error: 'Erro interno ao buscar respostas.' });
  }
});

// ---- Rota protegida: marcar/desmarcar um detrator como resolvido ----
app.patch('/api/responses/:id/resolve', requireStaffPin, async (req, res) => {
  try {
    const { id } = req.params;
    const { resolved } = req.body;

    const result = await pool.query(
      `UPDATE responses SET resolved = $1 WHERE id = $2 RETURNING id`,
      [!!resolved, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Resposta não encontrada.' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Erro ao atualizar status:', err);
    res.status(500).json({ error: 'Erro interno ao atualizar status.' });
  }
});

// ---- Rota protegida: valida o PIN sem retornar dados (usada só pra login do painel) ----
app.post('/api/staff/login', (req, res) => {
  const { pin } = req.body;
  if (pin === STAFF_PIN) {
    return res.json({ ok: true });
  }
  res.status(401).json({ ok: false });
});

// ---- Integração com o sistema Totem (dashboard de NPS nos Analíticos) ----
// Só leitura, protegida por um token próprio (NPS_API_TOKEN, 32+ caracteres), diferente do PIN da equipe.
// Sem o token configurado, a rota fica desligada. Período máximo de 400 dias por consulta.
const crypto = require('crypto');
const NPS_API_TOKEN = process.env.NPS_API_TOKEN || '';
function tokenConfere(recebido) {
  if (NPS_API_TOKEN.length < 32 || typeof recebido !== 'string') return false;
  const a = crypto.createHash('sha256').update(recebido).digest();
  const b = crypto.createHash('sha256').update(NPS_API_TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
app.get('/api/integracao/respostas', async (req, res) => {
  if (NPS_API_TOKEN.length < 32) return res.status(503).json({ error: 'Integração desligada: defina NPS_API_TOKEN (32+ caracteres).' });
  const auth = req.header('authorization') || '';
  if (!tokenConfere(auth.startsWith('Bearer ') ? auth.slice(7) : '')) return res.status(401).json({ error: 'Token inválido.' });
  const { inicio, fim } = req.query;
  if (!DATA_ISO.test(String(inicio)) || !DATA_ISO.test(String(fim)) || inicio > fim) return res.status(400).json({ error: 'Período inválido (inicio e fim em AAAA-MM-DD).' });
  if ((Date.parse(fim) - Date.parse(inicio)) / 86400000 > 400) return res.status(400).json({ error: 'Período máximo de 400 dias.' });
  try {
    // Datas no fuso de São Paulo: a resposta das 23h do dia 10 conta no dia 10.
    const result = await pool.query(
      `SELECT id, protocol, score, sector, comment, contact_name AS "contactName", contact_phone AS "contactPhone", resolved,
              created_at AS "createdAt"
       FROM responses
       WHERE created_at >= ($1::date)::timestamp AT TIME ZONE 'America/Sao_Paulo'
         AND created_at < (($2::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
       ORDER BY created_at DESC
       LIMIT 50000`,
      [inicio, fim]
    );
    res.set('Cache-Control', 'no-store').json({ respostas: result.rows });
  } catch (err) {
    console.error('Erro na integração (respostas):', err);
    res.status(500).json({ error: 'Erro interno ao buscar respostas.' });
  }
});

// Tratativa feita no Totem: marca/desmarca o detrator como resolvido (mesmo token da integração).
app.patch('/api/integracao/respostas/:id/resolvido', async (req, res) => {
  if (NPS_API_TOKEN.length < 32) return res.status(503).json({ error: 'Integração desligada: defina NPS_API_TOKEN (32+ caracteres).' });
  const auth = req.header('authorization') || '';
  if (!tokenConfere(auth.startsWith('Bearer ') ? auth.slice(7) : '')) return res.status(401).json({ error: 'Token inválido.' });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || typeof (req.body || {}).resolved !== 'boolean') return res.status(400).json({ error: 'Pedido inválido.' });
  try {
    const result = await pool.query('UPDATE responses SET resolved = $1 WHERE id = $2 RETURNING id', [req.body.resolved, id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Resposta não encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Erro na integração (resolvido):', err);
    res.status(500).json({ error: 'Erro interno ao atualizar status.' });
  }
});

app.get('/api/health', (req, res) => res.json({ ok: true }));

atualizarBanco().then(() => {
  app.listen(PORT, () => {
    console.log(`Servidor NPS rodando na porta ${PORT}`);
  });
}).catch(err => {
  console.error('ERRO ao atualizar o banco (nenhum dado foi apagado):', err);
  process.exit(1);
});
