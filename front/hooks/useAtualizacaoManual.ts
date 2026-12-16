import { useCallback, useRef, useState } from "react";

// O clique vale uma vez. Mudar o filtro ou disparar um timer depois volta a usar o cache.
export function useAtualizacaoManual() {
  const [versao, setVersao] = useState(0);
  const usada = useRef(0);
  const atualizar = useCallback(() => setVersao(n => n + 1), []);
  const consumir = useCallback(() => {
    if (usada.current === versao) return false;
    usada.current = versao;
    return true;
  }, [versao]);
  return [consumir, atualizar] as const;
}
