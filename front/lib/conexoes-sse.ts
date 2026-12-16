// As rotas SSE e o proxy podem estar em módulos separados do mesmo processo Next.
const estado = globalThis as typeof globalThis & { conexoesTotem?: { historicos: number; paineis: number } }
export const conexoesSse = estado.conexoesTotem ??= { historicos: 0, paineis: 0 }
