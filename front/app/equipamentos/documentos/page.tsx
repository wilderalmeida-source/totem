import { FolderOpen } from "lucide-react";
import { GerenciadorDocumentos } from "@/components/documentos/Documentos";

export const metadata = { title: "Documentos dos equipamentos" };

export default function DocumentosEquipamentosPage() {
  return (
    <main className="p-4 md:p-8">
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex items-center gap-4">
          <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><FolderOpen size={28} /></span>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Equipamentos</p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Documentos dos equipamentos</h1>
            <p className="text-sm text-slate-500">Notas fiscais, contratos de manutenção, OS, manuais e certificados ligados aos equipamentos e aos chamados. Também aparecem dentro de cada equipamento e chamado.</p>
          </div>
        </header>
        <GerenciadorDocumentos escopoEquipamentos />
      </div>
    </main>
  );
}
