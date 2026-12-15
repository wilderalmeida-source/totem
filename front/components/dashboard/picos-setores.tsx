"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Users } from "lucide-react";
import { CaixaTooltip, COR, eixo, formatarMedia, Painel, Vazio, type Servico } from "@/components/dashboard/wait-charts";

type Picos = {
  dias: number;
  horas: Array<{ hora: string } & Record<Servico, number>>;
  setores: Array<{ servico: Servico; total: number; mediaDia: number; picos: Array<{ hora: string; mediaDia: number }> }>;
};

// Cores por setor (fixas, nunca pela posição). Validadas para daltonismo no tema claro e escuro.
const COR_SETOR: Record<Servico, string> = { atendimento: "#2563eb", agendamento: "#d97706", entrega: "#0d9488" };
const NOME_CURTO: Record<Servico, string> = { atendimento: "Recepção (atendimento)", agendamento: "Agendamento", entrega: "Entrega" };

const DIAS = [
  { valor: "", rotulo: "Todos os dias" },
  { valor: "1", rotulo: "Segunda" }, { valor: "2", rotulo: "Terça" }, { valor: "3", rotulo: "Quarta" },
  { valor: "4", rotulo: "Quinta" }, { valor: "5", rotulo: "Sexta" }, { valor: "6", rotulo: "Sábado" }, { valor: "0", rotulo: "Domingo" },
];

const ateHora = (h: string) => `${String(Number(h.slice(0, 2)) + 1).padStart(2, "0")}h`;

export function PicosSetores({ inicio, fim, modalidade }: { inicio: string; fim: string; modalidade: string }) {
  const [dia, setDia] = useState("");
  const [dados, setDados] = useState<Picos | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [tabela, setTabela] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setCarregando(true);
      try {
        const qs = new URLSearchParams({ inicio, fim });
        if (modalidade) qs.set("modalidade", modalidade);
        if (dia) qs.set("diaSemana", dia);
        const res = await fetch(`/api/backend/clinux/dashboard/espera/picos?${qs}`, { cache: "no-store", signal: ctrl.signal });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Não foi possível carregar os picos.");
        setDados(json);
        setErro("");
      } catch (e) {
        if (!ctrl.signal.aborted) setErro(e instanceof Error ? e.message : "Não foi possível carregar os picos.");
      } finally {
        if (!ctrl.signal.aborted) setCarregando(false);
      }
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [inicio, fim, modalidade, dia]);

  const nomeDia = DIAS.find(d => d.valor === dia)?.rotulo.toLowerCase();
  const subtitulo = dados
    ? `Média de pacientes por dia em cada horário · ${dados.dias} ${dados.dias === 1 ? "dia" : "dias"} com movimento${dia ? ` (${nomeDia})` : ""}`
    : "Média de pacientes por dia em cada horário";

  return (
    <Painel titulo="Picos por setor: recepção, agendamento e entrega" subtitulo={subtitulo} icone={Users}
      acao={
        <div className="flex flex-wrap items-center gap-2">
          <select value={dia} onChange={e => setDia(e.target.value)} aria-label="Dia da semana"
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">
            {DIAS.map(d => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
          </select>
          <button type="button" onClick={() => setTabela(v => !v)} aria-pressed={tabela}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
            {tabela ? "Ver gráfico" : "Ver tabela"}
          </button>
        </div>
      }>
      {erro ? <p className="text-sm text-red-600">{erro}</p> : !dados ? <Vazio /> : (
        <div className={`space-y-5 transition-opacity ${carregando ? "opacity-60" : ""}`}>
          {/* Resumo: as 3 horas de pico de cada setor */}
          <div className="grid gap-3 md:grid-cols-3">
            {dados.setores.map(s => (
              <div key={s.servico} className="rounded-2xl border border-slate-100 p-4">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ background: COR_SETOR[s.servico] }} />
                  <span className="text-sm font-bold text-slate-800">{NOME_CURTO[s.servico]}</span>
                  <span className="ml-auto text-xs text-slate-500">{formatarMedia(s.mediaDia)} pacientes/dia</span>
                </div>
                {s.picos.length ? (
                  <ol className="mt-3 space-y-1.5">
                    {s.picos.map((p, i) => (
                      <li key={p.hora} className="flex items-baseline justify-between text-sm">
                        <span className={i === 0 ? "font-extrabold text-slate-900" : "text-slate-600"}>
                          {i === 0 ? "Pico: " : ""}{p.hora} às {ateHora(p.hora)}
                        </span>
                        <span className="tabular-nums text-slate-700">{formatarMedia(p.mediaDia)} por dia</span>
                      </li>
                    ))}
                  </ol>
                ) : <p className="mt-3 text-sm text-slate-400">Sem pacientes no período.</p>}
              </div>
            ))}
          </div>

          {!dados.horas.length ? <Vazio /> : tabela ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                    <th className="px-3 py-2">Horário</th>
                    {dados.setores.map(s => <th key={s.servico} className="px-3 py-2 text-right">{NOME_CURTO[s.servico]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {dados.horas.map(h => (
                    <tr key={h.hora} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-2 tabular-nums">{h.hora} às {ateHora(h.hora)}</td>
                      {dados.setores.map(s => <td key={s.servico} className="px-3 py-2 text-right tabular-nums">{formatarMedia(h[s.servico])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                {dados.setores.map(s => (
                  <span key={s.servico} className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR_SETOR[s.servico] }} />{NOME_CURTO[s.servico]}
                  </span>
                ))}
              </div>
              <div className="h-[300px]">
                <ResponsiveContainer>
                  <BarChart data={dados.horas} margin={{ top: 10, right: 0, left: -10, bottom: 0 }} barGap={2} barCategoryGap="18%">
                    <CartesianGrid strokeDasharray="3 3" stroke={COR.grade} vertical={false} />
                    <XAxis dataKey="hora" tick={eixo} tickLine={false} axisLine={false} />
                    <YAxis tick={eixo} tickLine={false} axisLine={false} width={44} />
                    <Tooltip cursor={{ fill: "color-mix(in srgb, var(--system-blue, #2563eb) 8%, transparent)" }} content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const h = payload[0].payload as Picos["horas"][number];
                      return <CaixaTooltip titulo={`Das ${h.hora} às ${ateHora(h.hora)} · pacientes por dia`} linhas={
                        dados.setores.map(s => ({ cor: COR_SETOR[s.servico], rotulo: NOME_CURTO[s.servico], valor: formatarMedia(h[s.servico]) }))
                      } />;
                    }} />
                    {dados.setores.map(s => (
                      <Bar key={s.servico} dataKey={s.servico} name={NOME_CURTO[s.servico]} fill={COR_SETOR[s.servico]} radius={[4, 4, 0, 0]} maxBarSize={22} animationDuration={700} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
          <p className="text-xs text-slate-500">
            Conta cada paciente uma vez por dia em cada setor, pela hora em que retirou a senha. A média divide pelos dias em que a clínica teve movimento, então os três setores ficam na mesma base.
          </p>
        </div>
      )}
    </Painel>
  );
}
