import { NextRequest, NextResponse } from "next/server";
import { checkTotemAccess } from '@/lib/totem-access';
import {
  ADMIN_SESSION_COOKIE,
  readAdminSession,
} from "@/lib/admin-session";
import { sessaoValidaNaOrigem } from '@/lib/acesso-externo';

const routePermissions: Array<[string, string]> = [
  ['/informativos', 'PAINEIS'],
  ['/temas', 'PAINEIS'],
  ['/licenca', 'USUARIOS'],
  ['/atencao', 'ATENCAO'], ['/configuracao', 'VOZ'], ['/dic', 'DICIONARIO'],
  ['/guiche', 'GUICHES'], ['/recepcao', 'RECEPCOES'], ['/setup-painel', 'PAINEIS'],
  ['/configuracao-atrasos', 'PAINEIS'], ['/parcerias', 'PAINEIS'],
  ['/status', 'STATUS'], ['/monitoramento', 'LOGS'], ['/logs', 'LOGS'], ['/usuarios', 'USUARIOS'],
  ['/dashboard', 'DASHBOARD'], ['/desempenho', 'DASHBOARD'], ['/erros', 'DASHBOARD'], ['/laudos', 'DIRECAO'], ['/maquinas', 'DIRECAO'], ['/central-acoes', 'CENTRAL_ACOES'], ['/equipamentos', 'EQUIPAMENTOS'], ['/documentos', 'DOCUMENTOS'], ['/nps', 'NPS'], ['/diretoria', 'DIRETORIA'], ['/financeiro', 'FINANCEIRO'], ['/dre', 'DRE'], ['/faturamento', 'FATURAMENTO'], ['/comercial', 'COMERCIAL'], ['/repasse', 'REPASSE'], ['/configuracao-analises', 'DASHBOARD'],
  ['/plano-acao/recepcao', 'DASHBOARD'], ['/plano-acao/direcao', 'DIRECAO'], ['/plano-acao/faturamento', 'FATURAMENTO'], ['/plano-acao/financeiro', 'FINANCEIRO'],
  ['/api/guiches', 'GUICHES'], ['/api/paineis-config', 'PAINEIS'],
  ['/acesso-totem', 'USUARIOS'],
];

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === '/api/patient-session' && request.method === 'DELETE') return NextResponse.next();
  // Patient GETs are authenticated in the proxy; avoid duplicate checks.
  if (pathname === '/api/backend/clinux/pacientes' && request.method === 'GET') return NextResponse.next();
  const pages = ['/', '/totem', '/date', '/preferencial', '/modalidades'];
  const operatorApi = pathname.startsWith('/api/patient-session') ||
    /^\/api\/backend\/clinux\/(pacientes|totem)(\/|$)/.test(pathname) ||
    (pathname === '/api/backend/clinux/senhas' && request.method !== 'GET');
  if (pages.some(path => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`))) || operatorApi) {
    try {
      const access = await checkTotemAccess(request);
      if (access.allowed) return NextResponse.next();
      if (operatorApi) return NextResponse.json({ error: 'Libere o totem com cartão e PIN.' }, { status: 401 });
      return NextResponse.redirect(new URL('/login-totem', request.url));
    } catch {
      if (operatorApi) return NextResponse.json({ error: 'Acesso ao totem indisponível.' }, { status: 503 });
      return NextResponse.redirect(new URL('/login-totem', request.url));
    }
  }
  if (pathname.startsWith('/api/backend/')) return NextResponse.next();
  const secret = process.env.SESSION_SECRET;
  const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const session = sessaoValidaNaOrigem(secret && token ? await readAdminSession(token, secret) : null, request);
  const authenticated = Boolean(session);

  if (!authenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set(
      "next",
      `${request.nextUrl.pathname}${request.nextUrl.search}`
    );
    const response = NextResponse.redirect(loginUrl);
    if (token) response.cookies.delete(ADMIN_SESSION_COOKIE);
    return response;
  }

  if (session?.mustChangePassword && request.nextUrl.pathname !== "/alterar-senha") {
    return NextResponse.redirect(new URL("/alterar-senha", request.url));
  }

  const requiredPermission = routePermissions.find(([path]) => request.nextUrl.pathname === path || request.nextUrl.pathname.startsWith(`${path}/`))?.[1];
  if (requiredPermission && !session?.permissions.includes('*') && !session?.permissions.includes(requiredPermission)) {
    return NextResponse.redirect(new URL('/configuracoes?denied=1', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/informativos/:path*',
    '/temas/:path*',
    '/licenca/:path*',
    '/', '/totem/:path*', '/date/:path*', '/preferencial/:path*', '/modalidades/:path*',
    '/api/patient-session/:path*', '/api/backend/clinux/pacientes/:path*',
    '/api/backend/clinux/totem/:path*', '/api/backend/clinux/senhas', '/acesso-totem/:path*',
    "/agenda/:path*",
    "/configuracoes/:path*",
    "/atencao/:path*",
    "/configuracao/:path*",
    "/dic/:path*",
    "/guiche/:path*",
    "/recepcao/:path*",
    "/setup-painel/:path*",
    "/configuracao-atrasos/:path*",
    "/parcerias/:path*",
    "/analiticos/:path*",
    "/dashboard/:path*",
    "/desempenho/:path*",
    "/erros/:path*",
    "/laudos/:path*",
    "/maquinas/:path*",
    "/central-acoes/:path*",
    "/equipamentos/:path*",
    "/documentos/:path*",
    "/plano-acao/:path*",
    "/nps/:path*",
    "/diretoria/:path*",
    "/financeiro/:path*",
    "/dre/:path*",
    "/faturamento/:path*",
    "/comercial/:path*",
    "/repasse/:path*",
    "/configuracao-analises/:path*",
    "/status/:path*",
    "/monitoramento/:path*",
    "/logs/:path*",
    "/usuarios/:path*",
    "/alterar-senha/:path*",
    "/api/guiches/:path*",
    "/api/paineis-config/:path*",
  ],
};
