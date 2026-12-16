"use client";

import { useMemo, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { COR, Painel } from "@/components/dashboard/wait-charts";
import { Alternador } from "@/components/dashboard/laudos-charts";
import { formatarReais } from "@/lib/diretoria";
import { vencimentosPorDia, type DiaVencimentoFin, type LinhaDiaVencimento } from "@/lib/financeiro";

const R = (n: number) => formatarReais(n, true);
const N = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

type Base = "historico" | "aberto";
type Medida = "contas" | "valor";

/** Em que dia do mês vencem as contas a pagar: ajuda a escolher o vencimento de contas novas. */
export function VencimentosPorDia({ linhas }: { linhas: DiaVencimentoFin[] }) {
  const v = useMemo(() => vencimentosPorDia(linhas), [linhas]);
  const [base, setBase] = useState<Base>("historico");
  const [medida, setMedida] = useState<Medida>("contas");

  const valorDe = (d: LinhaDiaVencimento) =>
    base === "historico" ? (medida === "contas" ? d.historico.porMes : d.historico.valorPorMes) : (medida === "contas" ? d.aberto.parcelas : d.aberto.valor);
  const carregados = new Set(v.carregados.map(d => d.dia));
  const livres = new Set(v.livres.map(d => d.dia));
  const cor = (d: LinhaDiaVencimento) => (base === "historico" && carregados.has(d.dia) ? COR.critico : base === "historico" && livres.has(d.dia) ? COR.ok : COR.primaria);
  const dados = v.dias.map(d => ({ ...d, y: valorDe(d) }));
  const vazio = base === "historico" ? v.totalHistorico === 0 : v.totalAberto === 0;

  const subtitulo = base === "historico"
    ? "Contas a pagar que venceram nos últimos 12 meses, pagas ou não. Média por mês em que o dia existe."
    : "Contas em aberto que vencem de hoje em diante (o que já está agendado).";

  return (
    <Painel
      titulo="Dia do mês dos vencimentos"
      subtitulo={subtitulo}
      icone={CalendarDays}
      acao={
        <div className="flex flex-wrap justify-end gap-2">
          <Alternador valor={base} onChange={x => setBase(x as Base)} opcoes={[["historico", "Últimos 12 meses"], ["aberto", "A vencer"]]} />
          <Alternador valor={medida} onChange={x => setMedida(x as Medida)} opcoes={[["contas", "Quantidade"], ["valor", "Valor"]]} />
        </div>
      }
    >
      {vazio ? (
        <p className="py-8 text-center text-sm text-slate-400">Nenhuma conta a pagar {base === "historico" ? "venceu nos últimos 12 meses" : "em aberto a vencer"}.</p>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_260px]">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COR.grade} />
                <XAxis dataKey="dia" interval={0} tickLine={false} axisLine={false} tick={({ x, y, payload }: { x: number; y: number; payload: { value: number } }) => {
                  // Número do dia em vermelho (carregado) ou verde (livre): o dia livre costuma não ter barra.
                  const destaque = base === "historico" && (carregados.has(payload.value) || livres.has(payload.value));
                  return <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fontWeight={destaque ? 800 : 400}
                    fill={!destaque ? COR.texto : carregados.has(payload.value) ? COR.critico : COR.ok}>{payload.value}</text>;
                }} />
                <YAxis tick={{ fontSize: 11, fill: COR.texto }} tickLine={false} axisLine={false} width={medida === "valor" ? 72 : 36}
                  tickFormatter={(n: number) => (medida === "valor" ? R(n) : N(n))} allowDecimals={medida === "valor" || base === "historico"} />
                <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} content={({ active, payload }) => {
                  const d = active ? (payload?.[0]?.payload as LinhaDiaVencimento | undefined) : undefined;
                  if (!d) return null;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
                      <p className="mb-1 text-sm font-extrabold text-slate-900">Dia {d.dia}</p>
                      <p className="text-slate-600">Últimos 12 meses: <b>{N(d.historico.porMes)}</b> contas/mês · {R(d.historico.valorPorMes)}/mês</p>
                      <p className="text-slate-500">{d.historico.parcelas.toLocaleString("pt-BR")} contas no ano ({N(v.participacao(d))}% do total)</p>
                      <p className="mt-1 text-slate-600">A vencer: <b>{d.aberto.parcelas.toLocaleString("pt-BR")}</b> contas · {R(d.aberto.valor)}</p>
                      <p className="mt-1 text-emerald-700">Recebimentos neste dia: {R(d.entradasPorMes)}/mês em média</p>
                    </div>
                  );
                }} />
                <Bar dataKey="y" radius={[6, 6, 0, 0]} maxBarSize={28}>
                  {dados.map(d => <Cell key={d.dia} fill={cor(d)} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-4 text-sm">
            <Lista titulo="Dias mais carregados" cor="text-red-600" itens={v.carregados} participacao={v.participacao} />
            <Lista titulo="Dias mais livres (1 a 28)" cor="text-emerald-600" itens={v.livres} participacao={v.participacao} />
            <p className="text-xs text-slate-400">Os destaques usam os últimos 12 meses. Os dias 29, 30 e 31 ficam fora dos livres porque não existem em todo mês. Passe o mouse numa barra para ver também os recebimentos do dia.</p>
          </div>
        </div>
      )}
    </Painel>
  );
}

function Lista({ titulo, cor, itens, participacao }: { titulo: string; cor: string; itens: LinhaDiaVencimento[]; participacao: (d: LinhaDiaVencimento) => number }) {
  return (
    <div>
      <p className={`mb-2 text-xs font-bold uppercase tracking-wider ${cor}`}>{titulo}</p>
      <ul className="space-y-1.5">
        {itens.map(d => (
          <li key={d.dia} className="flex items-baseline justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2">
            <span className="font-extrabold text-slate-900">Dia {d.dia}</span>
            <span className="text-right text-xs text-slate-500">
              <b className="text-slate-800">{N(d.historico.porMes)}</b> contas/mês · {N(participacao(d))}%<br />{R(d.historico.valorPorMes)}/mês
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
