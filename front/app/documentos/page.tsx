import { FolderArchive } from "lucide-react";
import { GerenciadorDocumentos } from "@/components/documentos/Documentos";

export const metadata = { title: "Documentos" };

export default function DocumentosPage() {
  return (
    <main className="p-4 md:p-8">
      <div className="mx-auto max-w-[1400px] space-y-6 pb-20">
        <header className="flex items-center gap-4">
          <span className="system-icon flex h-14 w-14 items-center justify-center rounded-2xl"><FolderArchive size={28} /></span>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">Documentos</p>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Gerenciador de documentos</h1>
            <p className="text-sm text-slate-500">Notas fiscais, contratos, OS, certificados, alvarás e outros arquivos. Ficam guardados na nuvem (Backblaze B2), com versões, validade e histórico de quem viu e baixou.</p>
          </div>
        </header>
        <GerenciadorDocumentos />
      </div>
    </main>
  );
}
