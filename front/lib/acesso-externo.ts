// Acesso pelo endereço externo (Cloudflare Tunnel -> portão nginx -> front).
// O portão sempre grava "X-Acesso-Externo: 1" (sobrescreve o que vier do cliente). Na rede interna o
// cabeçalho não existe; se alguém o enviar de dentro, só fica mais restrito.
//   - Só entra de fora quem tem a permissão COMERCIAL (administrador total não entra: senha vazada não serve de fora).
//   - A sessão de fora só carrega as permissões do Comercial e dura SESSAO_EXTERNA_HORAS (padrão 8 h).
//   - Sessão criada na rede interna não vale de fora (e vice-versa não importa: de dentro vale tudo).

type ComHeaders = { headers: { get(nome: string): string | null } };

export const acessoExterno = (request: ComHeaders) => request.headers.get("x-acesso-externo") === "1";

/** IP real de quem acessa de fora (o portão repassa o CF-Connecting-IP do Cloudflare). */
export const ipExterno = (request: ComHeaders) =>
  (request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "").trim().slice(0, 64) || "desconhecido";

// Pode entrar de fora: precisa ter COMERCIAL explicitamente (o "*" de administrador total não basta).
// As regras ficam em admin-session.ts (podeAcessoExterno / permissoesExternas).

export function sessaoExternaSegundos() {
  const horas = Number(process.env.SESSAO_EXTERNA_HORAS);
  return Math.round((Number.isFinite(horas) && horas >= 1 && horas <= 24 ? horas : 8) * 3600);
}

/** Sessão aceita nesta requisição: de fora, só sessão criada de fora. */
export function sessaoValidaNaOrigem<T extends { externo?: boolean }>(sessao: T | null, request: ComHeaders): T | null {
  if (!sessao) return null;
  return acessoExterno(request) && !sessao.externo ? null : sessao;
}
