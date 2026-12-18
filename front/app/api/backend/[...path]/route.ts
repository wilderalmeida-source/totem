import { conexoesSse } from '@/lib/conexoes-sse';
import { recordAudit } from '@/lib/persistent-audit'
import { auditServer } from '@/lib/flow-audit-server';
import { requireTotemOperator } from '@/lib/require-totem-operator';
import { NextRequest, NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, readAdminSession } from "@/lib/admin-session";
import { sessaoValidaNaOrigem } from '@/lib/acesso-externo';
import { PATIENT_SESSION_COOKIE } from '@/lib/patient-session-config';
import { readPatientSession } from '@/lib/patient-session-store';

export const runtime = 'nodejs';

const ALLOWED_PREFIXES = [
  "/clinux/totem/atendimentos", "/clinux/totem/pacientes-com-exames", "/clinux/agenda", "/clinux/atencao",
  "/clinux/guiches", "/clinux/medicos",
  "/clinux/modalidades", "/clinux/pacientes", "/clinux/paineis-config",
  "/clinux/atrasos-config",
  "/clinux/procedimentos", "/clinux/recepcoes-modalidades",
  "/clinux/salas", "/clinux/senhas", "/clinux/voice", "/clinux/admin", "/clinux/audit",
  "/clinux/dashboard", "/clinux/nps", "/clinux/diretoria", "/clinux/financeiro", "/clinux/dre", "/clinux/faturamento", "/clinux/comercial", "/clinux/repasse", "/clinux/plano-acao", "/clinux/central-acoes", "/clinux/documentos", "/clinux/equipamentos",
  "/clinux/ajuda",
] as const;

function pathAllowed(pathname: string) {
  return ALLOWED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function requiresAdmin(pathname: string, method: string) {
  if (pathname === "/clinux/agenda" || pathname.startsWith("/clinux/agenda/")) return true;
  if (pathname === "/clinux/voice" || pathname.startsWith("/clinux/voice/")) return true;
  if (pathname === "/clinux/atencao" && method !== "GET") return true;
  if (pathname === "/clinux/atencao/text") return true;
  if (pathname.startsWith("/clinux/guiches")) return true;
  if (pathname.startsWith("/clinux/paineis-config") && method !== "GET") return true;
  if (pathname.startsWith("/clinux/atrasos-config") && method !== "GET") return true;
  if (pathname.startsWith("/clinux/recepcoes-modalidades") && method !== "GET") return true;
  if (pathname.startsWith("/clinux/admin")) return true;
  if (pathname.startsWith("/clinux/dashboard")) return true;
  if (pathname.startsWith("/clinux/nps")) return true;
  if (pathname.startsWith("/clinux/plano-acao/")) return true;
  if (pathname.startsWith("/clinux/central-acoes") || pathname.startsWith("/clinux/equipamentos") || pathname.startsWith("/clinux/documentos")) return true;
  if (pathname.startsWith("/clinux/diretoria") || pathname.startsWith("/clinux/financeiro") || pathname.startsWith("/clinux/dre") || pathname.startsWith("/clinux/faturamento") || pathname.startsWith("/clinux/comercial") || pathname.startsWith("/clinux/repasse")) return true;
  // Ajudante: qualquer usuario logado no painel (so textos de ajuda, sem dados do Clinux).
  if (pathname.startsWith("/clinux/ajuda")) return true;
  if (pathname.startsWith("/clinux/audit") && method === "GET") return true;
  return false;
}

function requiredPermission(pathname: string, method = 'GET') {
  if (pathname.startsWith('/clinux/voice/dictionary')) return 'DICIONARIO'
  if (pathname.startsWith('/clinux/voice')) return 'VOZ'
  if (pathname.startsWith('/clinux/atencao')) return 'ATENCAO'
  if (pathname.startsWith('/clinux/guiches')) return 'GUICHES'
  if (pathname.startsWith('/clinux/paineis-config')) return 'PAINEIS'
  if (pathname.startsWith('/clinux/atrasos-config')) return 'PAINEIS'
  if (pathname.startsWith('/clinux/recepcoes-modalidades')) return 'RECEPCOES'
  if (pathname.startsWith('/clinux/admin/users')) return 'USUARIOS'
  if (pathname.startsWith('/clinux/audit')) return 'LOGS'
  // Telas da Direção (laudos e máquinas) ficam fora de quem só tem Dashboard.
  if (/^\/clinux\/dashboard\/(laudos|maquinas)(\/|$)/.test(pathname)) return 'DIRECAO'
  if (pathname.startsWith('/clinux/dashboard')) return 'DASHBOARD'
  if (pathname.startsWith('/clinux/central-acoes')) return 'CENTRAL_ACOES'
  // Equipamentos: ver e testar a comunicação com EQUIPAMENTOS; cadastrar, alterar, excluir e ler arquivos com EQUIPAMENTOS_GERIR.
  if (pathname.startsWith('/clinux/equipamentos')) return method === 'GET' || /\/testar$/.test(pathname) ? 'EQUIPAMENTOS' : 'EQUIPAMENTOS_GERIR'
  // NPS: registrar tratativa exige NPS_TRATAR; responder no Google (e o rascunho da IA) exige NPS_RESPONDER.
  if (pathname.startsWith('/clinux/nps/tratativas') && method !== 'GET') return 'NPS_TRATAR'
  if (pathname.startsWith('/clinux/nps/google') && method !== 'GET') return 'NPS_RESPONDER'
  if (pathname.startsWith('/clinux/nps')) return 'NPS'
  // Plano de ação: a permissão da categoria (2º trecho do caminho). Categoria desconhecida: nega (USUARIOS só para não abrir).
  if (pathname.startsWith('/clinux/plano-acao/')) return ({ recepcao: 'DASHBOARD', direcao: 'DIRECAO', faturamento: 'FATURAMENTO', financeiro: 'FINANCEIRO' } as Record<string, string>)[pathname.split('/')[3] ?? ''] ?? 'USUARIOS'
  if (pathname.startsWith('/clinux/diretoria')) return 'DIRETORIA'
  if (pathname.startsWith('/clinux/financeiro')) return 'FINANCEIRO'
  if (pathname.startsWith('/clinux/faturamento')) return 'FATURAMENTO'
  if (pathname.startsWith('/clinux/comercial')) return 'COMERCIAL'
  if (pathname.startsWith('/clinux/repasse')) return 'REPASSE'
  // DRE: ver exige DRE; alterar a estrutura (associação das contas) exige DRE_CONFIG.
  if (pathname.startsWith('/clinux/dre/estrutura') && method !== 'GET') return 'DRE_CONFIG'
  if (pathname.startsWith('/clinux/dre/orcamento') && method !== 'GET') return 'DRE_CONFIG'
  // Fechamento: aprovar, rejeitar e reabrir exigem DRE_APROVAR; fechar, ajustar e conciliar exigem DRE_FECHAR.
  if (/^\/clinux\/dre\/fechamentos\/[^/]+\/(aprovar|rejeitar|reabrir)$/.test(pathname) && method !== 'GET') return 'DRE_APROVAR'
  if (pathname.startsWith('/clinux/dre/fechamentos') && method !== 'GET') return 'DRE_FECHAR'
  if (pathname.startsWith('/clinux/dre')) return 'DRE'
  return null
}

async function getAdminSession(request: NextRequest) {
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const secret = process.env.SESSION_SECRET;
  return sessaoValidaNaOrigem(token && secret ? await readAdminSession(token, secret) : null, request);
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(request: NextRequest, context: RouteContext) {
  const requestStarted = Date.now();
  let accessMs = 0;
  const apiBase = process.env.LINK_API_INTERNA;
  const apiToken = process.env.TOKEN_API_INT;
  if (!apiBase || !apiToken) {
    return NextResponse.json({ error: "Backend interno não configurado." }, { status: 503 });
  }

  const { path: segments } = await context.params;
  if (segments.some(segment => segment === '.' || segment === '..' || /[\\/%?#\u0000-\u001f\u007f]/.test(segment))) {
    return NextResponse.json({ error: 'Rota não permitida.' }, { status: 404 });
  }
  const pathname = `/${segments.join("/")}`;
  if (/^\/clinux\/(pacientes|totem)(\/|$)/.test(pathname) || (pathname === '/clinux/senhas' && request.method !== 'GET')) {
    const accessStarted = Date.now();
    const denied = await requireTotemOperator(request);
    accessMs = Date.now() - accessStarted;
    if (denied) return denied;
  }
  if (!pathAllowed(pathname)) {
    return NextResponse.json({ error: "Rota não permitida." }, { status: 404 });
  }
  // Auditoria é gravada apenas pelo servidor do front; o navegador só consulta.
  if ((pathname === '/clinux/audit' || pathname.startsWith('/clinux/audit/')) && request.method !== 'GET') {
    return NextResponse.json({ error: "Rota não permitida." }, { status: 404 });
  }

  const patientSearch = pathname === '/clinux/pacientes' && request.method === 'GET';
  const adminSession = patientSearch ? null : await getAdminSession(request);
  // Botão "Silêncio": totem liberado com cartão/PIN ou administrador com permissão ATENCAO.
  if (pathname === '/clinux/atencao' && request.method === 'GET') {
    const adminAllowed = adminSession && (adminSession.permissions.includes('*') || adminSession.permissions.includes('ATENCAO'));
    if (!adminAllowed) {
      const denied = await requireTotemOperator(request);
      if (denied) return denied;
    }
  }
  if (requiresAdmin(pathname, request.method) && !adminSession) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const permission = requiredPermission(pathname, request.method)
  if (requiresAdmin(pathname, request.method) && permission && !adminSession?.permissions.includes('*') && !adminSession?.permissions.includes(permission)) {
    return NextResponse.json({ error: 'Acesso não permitido.' }, { status: 403 })
  }
  // Documentos: o back decide o escopo pela lista de permissões (documentos ou só os de equipamentos); aqui só barra quem não tem nenhuma.
  if (pathname.startsWith('/clinux/documentos') && !['*', 'DOCUMENTOS', 'DOCUMENTOS_GERIR', 'EQUIPAMENTOS', 'EQUIPAMENTOS_GERIR'].some(p => adminSession?.permissions.includes(p))) {
    return NextResponse.json({ error: 'Acesso não permitido.' }, { status: 403 })
  }

  const target = new URL(pathname, apiBase.endsWith("/") ? apiBase : `${apiBase}/`);
  target.search = request.nextUrl.search;

  // Identificação e emissão passam pelas rotas que gerenciam a sessão do paciente.
  if ((pathname === '/clinux/pacientes' || pathname === '/clinux/senhas') && request.method !== 'GET') {
    return NextResponse.json({ error: 'Utilize o fluxo de identificação do paciente.' }, { status: 403 });
  }
  if (pathname === '/clinux/pacientes' && ['ID', 'NOMEDATA', 'PROTOCOLOID'].includes(target.searchParams.get('tipo') ?? '')) {
    return NextResponse.json({ error: 'Utilize o fluxo de identificação do paciente.' }, { status: 403 });
  }
  if (pathname === '/clinux/totem/atendimentos' || (pathname === '/clinux/pacientes' && target.searchParams.has('cd_paciente'))) {
    if (request.method !== 'GET') return NextResponse.json({ error: 'Método não permitido.' }, { status: 405 });
    const session = readPatientSession(request.cookies.get(PATIENT_SESSION_COOKIE)?.value);
    if (!session) return NextResponse.json({ error: 'Identifique o paciente novamente.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const ids = target.searchParams.getAll('cd_paciente');
    if (ids.some(id => id !== String(session.patientId))) {
      return NextResponse.json({ error: 'O paciente não corresponde à identificação.' }, { status: 403 });
    }
    target.searchParams.set('cd_paciente', String(session.patientId));
  }

  const headers = new Headers({ Authorization: `Bearer ${apiToken}` });
  if (adminSession) headers.set('x-admin-actor', adminSession.sub);
  // NPS: nome e telefone dos detratores só para quem tem NPS_CONTATOS (o back só os envia com este cabeçalho).
  if (pathname.startsWith('/clinux/nps') && adminSession && (adminSession.permissions.includes('*') || adminSession.permissions.includes('NPS_CONTATOS'))) headers.set('x-nps-contatos', '1');
  if (pathname.startsWith('/clinux/nps') && adminSession && (adminSession.permissions.includes('*') || adminSession.permissions.includes('NPS_TRATAR'))) headers.set('x-nps-tratar', '1');
  if (pathname.startsWith('/clinux/nps') && adminSession && (adminSession.permissions.includes('*') || adminSession.permissions.includes('NPS_RESPONDER'))) headers.set('x-nps-responder', '1');
  // Comercial: gestão altera metas e as visitas de toda a equipe; os demais só as próprias visitas.
  if (pathname.startsWith('/clinux/comercial') && adminSession && (adminSession.permissions.includes('*') || adminSession.permissions.includes('COMERCIAL_GESTAO'))) headers.set('x-comercial-gestao', '1');
  // Ajudante: as respostas com numeros dependem das permissoes de quem pergunta (o back confere cada pergunta).
  if ((pathname.startsWith('/clinux/ajuda') || pathname.startsWith('/clinux/documentos')) && adminSession) headers.set('x-admin-permissoes', adminSession.permissions.filter(p => /^[A-Z_*]{1,40}$/.test(p)).join(','));
  for (const name of ['x-flow-id', 'x-device-id']) { const value = request.headers.get(name); if (value && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value)) headers.set(name, value) }
  const contentType = request.headers.get("content-type");
  const accept = request.headers.get("accept");
  if (contentType) headers.set("Content-Type", contentType);
  if (accept) headers.set("Accept", accept);

  try {
    const started = Date.now();
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD"
        ? undefined
        : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual",
    });

    const backendMs = Date.now() - started;
    const auditStarted = Date.now();
    auditServer(request, 'proxy_resposta', target.pathname, { status: upstream.status, durationMs: backendMs, accessMs });
    const auditMs = Date.now() - auditStarted;
    const responseHeaders = new Headers();
    if (patientSearch) responseHeaders.set('Server-Timing', 'access;dur=' + accessMs + ', backend;dur=' + backendMs + ', audit;dur=' + auditMs + ', proxy;dur=' + (Date.now() - requestStarted));
    for (const name of ["content-type", "content-disposition", "cache-control", "x-result-truncated"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    if (pathname === '/clinux/totem/atendimentos' || pathname === '/clinux/pacientes') responseHeaders.set('Cache-Control', 'no-store');
    if (pathname === '/clinux/audit/monitoramento' && upstream.ok && request.method === 'GET') {
      return NextResponse.json({ ...await upstream.json(), telas: { ...conexoesSse } }, {
        headers: { 'Cache-Control': 'private, no-store' }
      });
    }
    if (pathname === '/clinux/audit') {
      responseHeaders.set('Cache-Control', 'private, no-store');
      if (adminSession && request.method === 'GET') recordAudit({ category: 'ADMIN', actor: adminSession.sub,
        action: 'logs_consultados', step: 'administracao', metadata: { status: upstream.status,
          outcome: upstream.ok ? 'CONCLUIDO' : 'FALHOU' } });
    }
    if (adminSession && request.method !== "GET" && upstream.ok) {
      recordAudit({ category: 'ADMIN', actor: adminSession.sub, action: `${request.method} ${pathname}`, step: 'administracao' });
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    console.error("Falha no proxy interno:", error);
    return NextResponse.json({ error: "Backend indisponível." }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
