// Reduz no navegador, antes do envio, imagens com resolução maior que a usada no painel.
// O servidor já converte tudo para no máximo 1920x1080; reduzir antes evita recusar fotos de
// celular ou artes exportadas em resolução muito alta (muitos megapixels) e encurta o envio.

export const MAX_LARGURA = 1920
export const MAX_ALTURA = 1080
const MAX_BYTES = 5 * 1024 * 1024

/** Cabe dentro de maxL x maxA mantendo a proporção; nunca amplia. */
export function dimensoesReduzidas(largura: number, altura: number, maxL = MAX_LARGURA, maxA = MAX_ALTURA) {
  const escala = Math.min(1, maxL / largura, maxA / altura)
  return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)), reduzir: escala < 1 }
}

/** Devolve a própria imagem quando já está boa; senão, uma versão reduzida em WebP (ou PNG, se o navegador não gerar WebP). */
export async function reduzirImagem(arquivo: File): Promise<File> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) return arquivo
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }) } catch { return arquivo }
  try {
    const alvo = dimensoesReduzidas(bitmap.width, bitmap.height)
    if (!alvo.reduzir && arquivo.size <= MAX_BYTES) return arquivo
    const canvas = document.createElement('canvas')
    canvas.width = alvo.largura; canvas.height = alvo.altura
    const ctx = canvas.getContext('2d')
    if (!ctx) return arquivo
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, alvo.largura, alvo.altura)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.92))
    if (!blob) return arquivo
    const extensao = blob.type === 'image/webp' ? 'webp' : 'png'
    const nome = `${arquivo.name.replace(/\.[^.]+$/, '') || 'imagem'}.${extensao}`
    return new File([blob], nome, { type: blob.type })
  } finally { bitmap.close() }
}
