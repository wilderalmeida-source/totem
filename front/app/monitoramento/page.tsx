"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Database, RefreshCw, Radio, Timer } from "lucide-react";
import Link from "next/link";

type Pool = { usadas: number; limite: number; fila: number };
type Estado = {
  em: string; segundos: number; memoriaMB: number; livreGB: number | null;
  tcp: boolean; listen: boolean; ultimoTcp: string | null;
  clinicoMs: number | null; logsMs: number | null;
  telas: { historicos: number; paineis: number };
  auditoria: { pendentes: number | null; gravando: number; falhasSeguidas: number };
  cache: { acertos: number; calculos: number; compartilhadas: number; falhas: number; emCurso: number };
  pools: Record<"operacional" | "analitico" | "logs", Pool>;
  rotas: { rota: string; amostras: number; p50: number; p95: number; falhas: number; rejeitadas: number }[];
};
const ms = (n: number | null) => n === null ? "Sem resposta" : n.toLocaleString("pt-BR") + " ms";
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR");
const bancos = { operacional: "Totem e painéis", analitico: "Analíticos", logs: "Logs e configurações" } as const;

function Indicador({ nome, valor, detalhe, alerta }: { nome: string; valor: string; detalhe: string; alerta?: boolean }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <p className="text-sm font-semibold text-slate-500">{nome}</p>
    <strong className={`mt-2 block text-2xl tabular-nums ${alerta ? "text-amber-700" : "text-slate-950"}`}>{valor}</strong>
    <p className="mt-1 text-sm text-slate-500">{detalhe}</p>
  </div>;
}

export default function Monitoramento() {
  const [dados, setDados] = useState<Estado | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const atual = useRef<AbortController | null>(null);
  const carregar = useCallback(async () => {
    if (atual.current || document.hidden) return;
    const controle = new AbortController();
    atual.current = controle;
    setOcupado(true);
    try {
      const res = await fetch("/api/backend/clinux/audit/monitoramento", {
        cache: "no-store", signal: AbortSignal.any([controle.signal, AbortSignal.timeout(8000)]),
      });
      if (res.status === 401 || res.status === 403) {
        if (!controle.signal.aborted) setDados(null);
        throw Error("Sessão expirada ou sem permissão para consultar os logs.");
      }
      if (!res.ok) throw Error();
      const estado = await res.json();
      if (!controle.signal.aborted) { setDados(estado); setErro(""); }
    } catch (e) {
      if (!controle.signal.aborted) setErro(e instanceof Error && e.message.startsWith("Sessão") ? e.message : "Não foi possível atualizar. Os dados anteriores podem estar desatualizados.");
    } finally {
      if (atual.current === controle) { atual.current = null; setOcupado(false); }
    }
  }, []);
  useEffect(() => {
    void carregar();
    const id = setInterval(carregar, 30000);
    document.addEventListener("visibilitychange", carregar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", carregar);
      atual.current?.abort(); atual.current = null;
    };
  }, [carregar]);

  const leituras = dados ? dados.cache.acertos + dados.cache.calculos + dados.cache.compartilhadas : 0;
  return <main className="mx-auto max-w-7xl space-y-6 p-4 text-slate-900 md:p-8">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="flex items-center gap-3 text-3xl font-extrabold"><Activity className="text-blue-600" />Monitoramento</h1>
        <p className="mt-2 text-sm text-slate-500">Atualização a cada 30 segundos{dados && " · Última leitura às " + hora(dados.em)}</p>
      </div>
      <button onClick={carregar} disabled={ocupado} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white disabled:opacity-60">
        <RefreshCw size={16} className={ocupado ? "animate-spin" : ""} />Atualizar
      </button>
    </header>
    {erro && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">{erro}</p>}
    {!dados && ocupado && <p role="status">Consultando o backend…</p>}
    {dados && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador nome="Backend · memória" valor={dados.memoriaMB + " MB"} detalhe={"Em execução há " + Math.floor(dados.segundos / 3600) + " h " + Math.floor(dados.segundos % 3600 / 60) + " min"} />
        <Indicador nome="Clinux" valor={ms(dados.clinicoMs)} alerta={dados.clinicoMs === null} detalhe="Consulta de teste com espera por conexão" />
        <Indicador nome="Banco de logs" valor={ms(dados.logsMs)} alerta={dados.logsMs === null} detalhe="Consulta de teste com espera por conexão" />
        <Indicador nome="Espaço livre · volume de logs" valor={dados.livreGB === null ? "Indisponível" : dados.livreGB + " GB"} detalhe="Fila de auditoria do backend" />
      </div>
      <section className="rounded-2xl border bg-white p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Database size={18} />Conexões PostgreSQL</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {(Object.keys(bancos) as (keyof typeof bancos)[]).map(k => {
            const pool = dados.pools[k];
            return <div key={k}>
              <div className="flex justify-between gap-2 text-sm font-semibold"><span>{bancos[k]}</span><span>{pool.usadas} / {pool.limite} em uso</span></div>
              <div className="my-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className={pool.fila ? "h-full bg-amber-500" : "h-full bg-blue-600"} style={{ width: pool.usadas * 100 / pool.limite + "%" }} /></div>
              <p className={pool.fila ? "text-sm text-amber-700" : "text-sm text-slate-500"}>{pool.fila} aguardando conexão</p>
            </div>;
          })}
        </div>
      </section>
      <h2 className="flex items-center gap-2 text-lg font-bold"><Radio size={19} />Operação em tempo real</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Indicador nome="Chamadas · TCP 2345" valor={dados.tcp ? "Escutando" : "Indisponível"} alerta={!dados.tcp} detalhe={dados.ultimoTcp ? "Última mensagem em " + new Date(dados.ultimoTcp).toLocaleString("pt-BR") : "Sem mensagens desde a inicialização"} />
        <Indicador nome="Notificações · LISTEN" valor={dados.listen ? "Conectado" : "Desconectado"} alerta={!dados.listen} detalhe={dados.telas.historicos + " históricos e " + dados.telas.paineis + " painéis com SSE aberto"} />
        <Indicador nome="Cache dos analíticos" valor={leituras ? Math.round(dados.cache.acertos * 100 / leituras) + "% de acertos" : "Sem leituras"} detalhe={dados.cache.compartilhadas + " leituras simultâneas reaproveitadas · " + dados.cache.emCurso + " em curso · " + dados.cache.falhas + " falhas"} />
        <Indicador nome="Fila de logs · backend" valor={dados.auditoria.pendentes === null ? "Aguardando" : dados.auditoria.pendentes + " pendentes"} alerta={dados.auditoria.falhasSeguidas > 0} detalhe={dados.auditoria.gravando + " em gravação · " + dados.auditoria.falhasSeguidas + " falhas consecutivas"} />
      </div>
      <section className="rounded-2xl border bg-white p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Timer size={18} />Tempo de resposta · últimos 5 minutos</h2>
        <p className="my-2 text-sm text-slate-500">Até 500 respostas recentes por rota. P95 é o tempo em que 95% das respostas foram concluídas. A rota de voz inclui a geração do TTS.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-right text-sm tabular-nums">
            <thead className="bg-slate-50 text-slate-600"><tr><th className="p-3 text-left">Rota</th><th>Amostras</th><th>Mediana</th><th>P95</th><th>HTTP 4xx</th><th className="pr-3">HTTP 5xx</th></tr></thead>
            <tbody>{dados.rotas.map(r => <tr className="border-b border-slate-100" key={r.rota}>
              <td className="p-3 text-left font-mono text-xs">{r.rota}</td><td>{r.amostras}</td><td>{ms(r.p50)}</td><td className="font-semibold">{ms(r.p95)}</td><td>{r.rejeitadas}</td><td className={r.falhas ? "pr-3 font-semibold text-red-700" : "pr-3"}>{r.falhas}</td>
            </tr>)}</tbody>
          </table>
          {!dados.rotas.length && <p className="py-6 text-center text-slate-500">Ainda não há respostas nesta janela.</p>}
        </div>
      </section>
      <p className="text-sm text-slate-500">Métricas locais de cada processo desde a inicialização. As conexões SSE contam abas abertas, inclusive em um mesmo dispositivo. <Link className="font-semibold text-blue-700" href="/logs">Consultar logs</Link></p>
    </>}
  </main>;
}
