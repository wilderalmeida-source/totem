import type { ReactNode } from "react";
import { SITUACAO, TIPOS, type Situacao, type TipoEquipamento } from "@/lib/equipamentos";

// Pictogramas dos equipamentos (um desenho por tipo, traço único, 64×64) com o selo da situação no canto:
// verde com ✓ (OK), âmbar com chave (manutenção), vermelho com ✕ (falha), cinza (inativo).

const COR_TIPO: Record<TipoEquipamento, string> = {
  rm: "#6366f1", tc: "#0ea5e9", rx: "#14b8a6", us: "#8b5cf6", mg: "#ec4899", do: "#f59e0b", cr: "#64748b",
  pet: "#f97316", ecg: "#ef4444", injetora: "#06b6d4", impressora: "#475569", estacao: "#3b82f6", outro: "#64748b",
};

// Mesa do paciente (comum a RM, TC, PET e densitômetro).
const mesa = (x1: number, x2: number, y: number) => (
  <>
    <rect x={x1} y={y} width={x2 - x1} height="4" rx="2" />
    <path d={`M${x2 - 10} ${y + 4}v7M${x2 - 18} ${y + 11}h16`} />
  </>
);

const DESENHOS: Record<TipoEquipamento, ReactNode> = {
  // Ressonância: magneto retangular com túnel e mesa entrando.
  rm: (
    <>
      <rect x="6" y="12" width="36" height="34" rx="9" className="fill-claro" />
      <circle cx="24" cy="29" r="10" className="fill-fundo" />
      <path d="M11 18c2-2 4-3 6-3M37 40c-2 2-4 3-6 3" />
      {mesa(16, 58, 30)}
    </>
  ),
  // Tomografia: gantry em anel (rosca), sem caixa.
  tc: (
    <>
      <circle cx="24" cy="29" r="18" className="fill-claro" />
      <circle cx="24" cy="29" r="9" className="fill-fundo" />
      <circle cx="24" cy="14.5" r="1.6" className="fill-traco" />
      {mesa(16, 58, 30)}
    </>
  ),
  // PET/CT: dois anéis lado a lado.
  pet: (
    <>
      <rect x="4" y="13" width="17" height="32" rx="8" className="fill-claro" />
      <rect x="17" y="13" width="17" height="32" rx="8" className="fill-claro" />
      <circle cx="19" cy="29" r="7" className="fill-fundo" />
      {mesa(12, 58, 30)}
    </>
  ),
  // Raio-X: coluna, braço com ampola e colimador, feixe e mesa/bucky.
  rx: (
    <>
      <path d="M10 56V8h22" />
      <rect x="26" y="8" width="14" height="9" rx="2.5" className="fill-claro" />
      <path d="M29 17h8l-2 5h-4z" className="fill-claro" />
      <path d="M31 25l-4 15M35 25l4 15M33 25v15" strokeDasharray="2 3" />
      <rect x="18" y="42" width="34" height="5" rx="2" className="fill-claro" />
      <path d="M22 47v9M48 47v9" />
    </>
  ),
  // Ultrassom: carrinho com monitor, console, transdutor no cabo e rodas.
  us: (
    <>
      <rect x="16" y="6" width="26" height="17" rx="3" className="fill-claro" />
      <path d="M21 17l4-5 3 3 4-6 5 8" />
      <rect x="12" y="27" width="34" height="9" rx="3" className="fill-claro" />
      <path d="M29 36v12M18 48h22" />
      <circle cx="19" cy="54" r="2.5" /><circle cx="39" cy="54" r="2.5" />
      <path d="M46 31c8 0 10 6 8 13" />
      <path d="M51 44h6l-1 6h-4z" className="fill-claro" />
    </>
  ),
  // Mamógrafo: coluna, braço em C com ampola em cima, bandeja de compressão e bucky.
  mg: (
    <>
      <path d="M14 58V10M8 58h14" />
      <path d="M14 14h18a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H14" />
      <rect x="26" y="9" width="16" height="9" rx="3" className="fill-claro" />
      <path d="M24 27h20" strokeWidth="3" />
      <rect x="22" y="38" width="24" height="5" rx="2" className="fill-claro" />
      <path d="M32 31c3 0 5 2 5 4" />
    </>
  ),
  // Densitômetro: mesa longa com braço em C passando por cima.
  do: (
    <>
      <rect x="4" y="36" width="56" height="6" rx="3" className="fill-claro" />
      <path d="M10 42v14M54 42v14" />
      <path d="M30 36V16a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v20" />
      <rect x="31" y="20" width="14" height="6" rx="2" className="fill-claro" />
      <path d="M38 26v8" strokeDasharray="2 2.5" />
    </>
  ),
  // Digitalizador CR: gabinete com fenda e cassete entrando.
  cr: (
    <>
      <rect x="10" y="18" width="40" height="38" rx="5" className="fill-claro" />
      <path d="M17 28h26" strokeWidth="3" />
      <rect x="20" y="6" width="20" height="20" rx="2" className="fill-fundo" />
      <path d="M24 12h12M24 17h8" />
      <circle cx="42" cy="47" r="2.5" className="fill-traco" />
    </>
  ),
  // Eletrocardiógrafo: aparelho com traçado de ECG e cabos.
  ecg: (
    <>
      <rect x="6" y="12" width="52" height="34" rx="5" className="fill-claro" />
      <path d="M10 30h10l3-8 4 16 4-12 2 4h21" />
      <path d="M16 46v6M48 46v6M12 52h40" />
    </>
  ),
  // Bomba injetora: suporte com cabeça injetora e seringa.
  injetora: (
    <>
      <path d="M32 30v24M20 56h24M24 56l-3 3M40 56l3 3" />
      <rect x="18" y="16" width="28" height="14" rx="4" className="fill-claro" />
      <rect x="22" y="6" width="8" height="12" rx="2" className="fill-fundo" />
      <rect x="34" y="6" width="8" height="12" rx="2" className="fill-fundo" />
      <path d="M26 6V3M38 6V3" />
      <circle cx="40" cy="23" r="2" className="fill-traco" />
    </>
  ),
  // Impressora de filme: gabinete e filme saindo.
  impressora: (
    <>
      <rect x="8" y="22" width="48" height="22" rx="5" className="fill-claro" />
      <rect x="18" y="8" width="28" height="14" rx="2" className="fill-fundo" />
      <rect x="18" y="38" width="28" height="18" rx="2" className="fill-fundo" />
      <path d="M24 45h16M24 50h10" />
      <circle cx="48" cy="30" r="2" className="fill-traco" />
    </>
  ),
  // Estação de trabalho / servidor PACS: monitor e torre.
  estacao: (
    <>
      <rect x="4" y="10" width="36" height="26" rx="3" className="fill-claro" />
      <path d="M22 36v8M14 44h16" />
      <rect x="44" y="12" width="16" height="40" rx="3" className="fill-claro" />
      <path d="M48 20h8M48 26h8" />
      <circle cx="52" cy="44" r="2" className="fill-traco" />
      <path d="M10 28l6-8 5 5 5-7 8 10" />
    </>
  ),
  outro: (
    <>
      <rect x="10" y="14" width="44" height="34" rx="6" className="fill-claro" />
      <circle cx="32" cy="31" r="8" className="fill-fundo" />
      <path d="M32 19v4M32 39v4M20 31h4M40 31h4" />
      <path d="M22 48v6M42 48v6" />
    </>
  ),
};

function Selo({ situacao }: { situacao: Situacao }) {
  const s = SITUACAO[situacao];
  const cor = situacao === "ok" ? "#10b981" : situacao === "manutencao" ? "#f59e0b" : situacao === "falha" ? "#ef4444" : "#94a3b8";
  return (
    <g>
      <circle cx="54" cy="54" r="10" fill={cor} stroke="#fff" strokeWidth="3" />
      {situacao === "ok" && <path d="M49.5 54.5l3 3 6-6.5" stroke="#fff" strokeWidth="2.6" fill="none" />}
      {situacao === "falha" && <path d="M50.5 50.5l7 7M57.5 50.5l-7 7" stroke="#fff" strokeWidth="2.6" fill="none" />}
      {situacao === "manutencao" && <path d="M56.8 49.6a3.2 3.2 0 0 0-4.1 4.1l-3.6 3.6 1.6 1.6 3.6-3.6a3.2 3.2 0 0 0 4.1-4.1l-1.9 1.9-1.6-.1-.1-1.6z" fill="#fff" stroke="#fff" strokeWidth="0.8" />}
      {situacao === "inativo" && <path d="M50 54h8" stroke="#fff" strokeWidth="2.6" />}
      <title>{s.nome}</title>
    </g>
  );
}

/** Pictograma do tipo de equipamento, com o selo da situação (opcional). */
export default function Pictograma({ tipo, situacao, tamanho = 72, className = "" }: { tipo: TipoEquipamento; situacao?: Situacao; tamanho?: number; className?: string }) {
  const cor = COR_TIPO[tipo] ?? COR_TIPO.outro;
  return (
    <svg viewBox="0 0 66 66" width={tamanho} height={tamanho} role="img" aria-label={`${TIPOS[tipo]?.nome ?? "Equipamento"}${situacao ? ` — ${SITUACAO[situacao].nome}` : ""}`} className={className}
      style={{ ["--cor" as string]: cor, opacity: situacao === "inativo" ? 0.6 : 1 }}>
      <rect x="0" y="0" width="64" height="64" rx="16" fill={cor} fillOpacity="0.1" />
      <style>{".picto-eq .fill-claro{fill:#fff}.picto-eq .fill-fundo{fill:color-mix(in srgb,var(--cor) 18%,#fff)}.picto-eq .fill-traco{fill:var(--cor)}"}</style>
      <g fill="none" stroke={cor} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="picto-eq">
        {DESENHOS[tipo] ?? DESENHOS.outro}
      </g>
      {situacao && <Selo situacao={situacao} />}
    </svg>
  );
}
