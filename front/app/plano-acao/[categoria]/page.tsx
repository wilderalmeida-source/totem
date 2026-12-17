import { notFound } from "next/navigation";
import PlanoAcao from "@/components/plano-acao/PlanoAcao";
import { ehCategoriaPlano } from "@/lib/plano-acao";

export default async function Pagina({ params }: { params: Promise<{ categoria: string }> }) {
  const { categoria } = await params;
  if (!ehCategoriaPlano(categoria)) notFound();
  return <PlanoAcao categoria={categoria} />;
}
