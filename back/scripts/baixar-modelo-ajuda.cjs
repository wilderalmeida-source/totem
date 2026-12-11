#!/usr/bin/env node
// Baixa o modelo do Ajudante (Xenova/multilingual-e5-small, versão quantizada, ~135 MB) para a pasta de modelos,
// no formato que a @huggingface/transformers procura (<pasta>/<modelo>/<arquivo>). Usado no build da imagem Docker,
// para o servidor não depender de internet ao subir. Arquivo já baixado não é baixado de novo.
//   node scripts/baixar-modelo-ajuda.cjs [pasta]      (padrão: ./models)
const fs = require('node:fs')
const path = require('node:path')

const MODELO = 'Xenova/multilingual-e5-small'
const ARQUIVOS = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx']
const pasta = path.resolve(process.argv[2] || 'models')

;(async () => {
  fs.mkdirSync(path.join(pasta, MODELO), { recursive: true })
  for (const arq of ARQUIVOS) {
    const destino = path.join(pasta, MODELO, arq)
    if (fs.existsSync(destino) && fs.statSync(destino).size > 0) { console.log(`ok (já existe) ${arq}`); continue }
    const r = await fetch(`https://huggingface.co/${MODELO}/resolve/main/${arq}`)
    if (!r.ok) throw new Error(`${arq}: HTTP ${r.status}`)
    fs.mkdirSync(path.dirname(destino), { recursive: true })
    const tmp = `${destino}.parcial`
    fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()))
    fs.renameSync(tmp, destino)
    console.log(`baixado ${arq} (${Math.round(fs.statSync(destino).size / 1e6)} MB)`)
  }
})().catch(err => { console.error(`Não foi possível baixar o modelo do Ajudante: ${err.message}`); process.exit(1) })
