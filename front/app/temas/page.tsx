'use client'
import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import type { BrandMode, PublicBrand } from '@/lib/brand'
import { formatarNome } from '@/lib/nome-privacidade'
import LinkTelaCheia from '@/components/totem/LinkTelaCheia'

const LOGO_SLOTS: { mode: BrandMode; label: string; hint: string; preview: string }[] = [
  { mode: 'light', label: 'Logo para o modo claro', hint: 'Use uma versão escura ou colorida da logo.', preview: 'bg-white border-slate-200' },
  { mode: 'dark', label: 'Logo para o modo escuro', hint: 'Use uma versão clara (branca) da logo.', preview: 'bg-slate-900 border-slate-700' },
]

// Logo do estabelecimento: envio separado para claro e escuro (se só uma existir, vale para os dois)
// e a posição: canto superior OU no lugar do nome na saudação.
function BrandSettings() {
  const [brand, setBrand] = useState<PublicBrand | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const [testando, setTestando] = useState(false)
  useEffect(() => { fetch('/api/brand', { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject(Error('Não foi possível carregar a logo.'))).then((b: PublicBrand) => { setBrand(b); setLink(b.link ?? '') }).catch(e => setMessage(e.message)) }, [])
  async function call(input: RequestInfo, init: RequestInit, done: string) {
    setBusy(true); setMessage('')
    try {
      const response = await fetch(input, init)
      const data = await response.json().catch(() => null)
      if (!response.ok) throw Error(data?.error ?? 'Não foi possível salvar.')
      setBrand(data); setLink(data?.link ?? ''); setMessage(done)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Erro ao salvar.') }
    finally { setBusy(false) }
  }
  const upload = (mode: BrandMode, file: File | undefined) => {
    if (!file) return
    const form = new FormData(); form.append('mode', mode); form.append('file', file)
    return call('/api/brand', { method: 'POST', body: form }, 'Logo enviada. Os terminais mostrarão a nova logo ao recarregar a página.')
  }
  const remove = (mode: BrandMode) => call(`/api/brand?mode=${mode}`, { method: 'DELETE' }, 'Logo removida.')
  const place = (placement: 'header' | 'welcome') => call('/api/brand', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ placement }) }, 'Posição da logo salva.')
  const saveLink = (value: string | null) => call('/api/brand', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link: value }) }, value ? 'Link salvo. Os totens passam a usá-lo ao recarregar a tela inicial.' : 'Link removido.')
  const hasLogo = Boolean(brand?.lightUrl)
  return <section className="mt-12 border-t border-slate-200 pt-10">
    <h2 className="text-2xl font-bold">Logo do estabelecimento</h2>
    <p className="mt-2 text-slate-600">PNG, JPEG ou WebP de até 5 MB. A imagem é ajustada automaticamente (bordas vazias cortadas e tamanho reduzido), sem prejudicar o layout. Se enviar só uma, ela vale para os dois modos.</p>
    <div className="my-6 grid gap-5 sm:grid-cols-2">{LOGO_SLOTS.map(slot => {
      const url = slot.mode === 'light' ? brand?.lightUrl : brand?.darkUrl
      const own = brand?.uploaded[slot.mode]
      return <div key={slot.mode} className="rounded-2xl border-2 border-slate-200 bg-white p-5">
        <h3 className="font-bold">{slot.label}</h3><p className="mt-1 text-sm text-slate-600">{slot.hint}</p>
        <div className={`my-4 flex h-28 items-center justify-center rounded-xl border p-4 ${slot.preview}`}>
          {url ? <img src={url} alt={slot.label} className="max-h-20 max-w-full object-contain" /> : <span className="text-sm text-slate-400">Sem logo</span>}
        </div>
        {url && !own && <p className="mb-3 text-xs text-slate-500">Usando a logo do outro modo.</p>}
        <div className="flex flex-wrap gap-3">
          <label className={`cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white ${busy || !brand ? 'pointer-events-none opacity-50' : ''}`}>
            {own ? 'Trocar imagem' : 'Enviar imagem'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy || !brand} onChange={event => { void upload(slot.mode, event.target.files?.[0]); event.target.value = '' }} />
          </label>
          {own && <button type="button" disabled={busy} onClick={() => remove(slot.mode)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Remover</button>}
        </div>
      </div>
    })}</div>
    <fieldset disabled={busy || !hasLogo} className="disabled:opacity-60">
      <legend className="mb-3 font-bold">Onde mostrar a logo</legend>
      {[['header', 'No canto superior', 'A saudação continua com o nome da clínica em texto.'], ['welcome', 'No lugar do nome da clínica', 'Fica "Olá, seja bem-vindo ao [logo]" e o canto superior volta ao padrão.']].map(([value, label, hint]) =>
        <label key={value} className="mb-3 flex items-start gap-3"><input className="mt-1" type="radio" name="placement" value={value} checked={brand?.placement === value} onChange={() => place(value as 'header' | 'welcome')} /><span><strong>{label}</strong><span className="block text-sm text-slate-600">{hint}</span></span></label>)}
      {!hasLogo && <p className="text-sm text-slate-500">Envie uma logo para escolher a posição.</p>}
    </fieldset>
    <div className="mt-8 rounded-2xl border-2 border-slate-200 bg-white p-5">
      <h3 className="font-bold">Link ao tocar na marca</h3>
      <p className="mt-1 text-sm text-slate-600">Na tela inicial do totem, um toque no ícone e no nome da clínica (ou na logo, quando ela está no canto superior) abre este endereço em tela cheia, com um botão de fechar fixo no canto superior direito. Deixe vazio para o toque não fazer nada. Segurar 5 segundos continua abrindo o acesso administrativo.</p>
      <form className="mt-4 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); void saveLink(link.trim() || null) }}>
        <input type="url" inputMode="url" value={link} onChange={e => setLink(e.target.value)} placeholder="https://www.suaclinica.com.br" maxLength={2000} disabled={busy || !brand}
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-2" aria-label="Link ao tocar na marca" />
        <button type="submit" disabled={busy || !brand} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Salvar link</button>
        <button type="button" disabled={busy || !brand?.link} onClick={() => setTestando(true)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Testar</button>
        {brand?.link && <button type="button" disabled={busy} onClick={() => void saveLink(null)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Remover</button>}
      </form>
      <p className="mt-3 text-xs text-slate-500">Alguns sites (por exemplo Google, Instagram e bancos) não permitem ser exibidos dentro de outra página e aparecem em branco ou com aviso de recusa. Use &quot;Testar&quot; para conferir antes.</p>
    </div>
    {testando && brand?.link && <LinkTelaCheia url={brand.link} titulo="Teste do link da marca" onClose={() => setTestando(false)} />}
    {message && <p role="status" className="mt-4">{message}</p>}
  </section>
}


type Privacy = { painelNome: 'completo' | 'primeiro_ultimo' | 'abreviado' | 'iniciais'; historicoNome: 'primeiro_ultimo' | 'abreviado' | 'iniciais' | 'oculto'; logsRetencaoDias: number }
const EXEMPLO = 'MARIA APARECIDA DOS SANTOS'
const NOME_OPCOES: [Privacy['painelNome'], string][] = [['completo', 'Nome completo'], ['primeiro_ultimo', 'Primeiro e último nome'], ['abreviado', 'Primeiro nome e iniciais'], ['iniciais', 'Somente as iniciais']]
const RETENCAO: [Privacy['logsRetencaoDias'], string][] = [[0, 'Guardar sem prazo'], [15, '15 dias'], [30, '30 dias'], [90, '90 dias'], [180, '180 dias (6 meses)'], [365, '365 dias (1 ano)']]

// Privacidade (LGPD): como o nome do paciente aparece nas telas públicas e por quanto tempo os logs ficam guardados.
// O formato é aplicado no servidor: o nome completo nem chega ao navegador do painel ou do totem.
function PrivacySettings() {
  const [value, setValue] = useState<Privacy | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => { fetch('/api/privacy-settings', { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject(Error('Não foi possível carregar a privacidade. Confira a atualização do banco.'))).then(setValue).catch(e => setMessage(e.message)) }, [])
  async function save() {
    if (!value) return
    setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/privacy-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw Error(data.error || 'Não foi possível salvar a privacidade.')
      setMessage('Privacidade salva. Vale para as próximas chamadas e para o histórico em até 30 segundos.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Erro ao salvar.') }
    finally { setBusy(false) }
  }
  const set = (patch: Partial<Privacy>) => setValue(current => current ? { ...current, ...patch } : current)
  return <section className="mt-10 rounded-2xl border bg-white p-6">
    <h2 className="text-2xl font-bold">Privacidade</h2>
    <p className="mt-2 text-slate-600">Escolha como o nome do paciente aparece nas telas que qualquer pessoa pode ver. A voz do painel continua chamando o paciente pelo nome.</p>
    <fieldset disabled={!value || busy} className="mt-6">
      <legend className="mb-3 font-bold">Nome no painel de chamadas</legend>
      {NOME_OPCOES.map(([opcao, label]) => <label key={opcao} className="mb-2 flex items-center gap-3"><input type="radio" name="painelNome" checked={value?.painelNome === opcao} onChange={() => set({ painelNome: opcao })} /><span><strong>{label}</strong> <span className="text-sm text-slate-500">— {formatarNome(EXEMPLO, opcao)}</span></span></label>)}
    </fieldset>
    <fieldset disabled={!value || busy} className="mt-6">
      <legend className="mb-3 font-bold">Histórico do dia na tela inicial do totem</legend>
      {NOME_OPCOES.filter(([opcao]) => opcao !== 'completo').map(([opcao, label]) => <label key={opcao} className="mb-2 flex items-center gap-3"><input type="radio" name="historicoNome" checked={value?.historicoNome === opcao} onChange={() => set({ historicoNome: opcao as Privacy['historicoNome'] })} /><span><strong>{label}</strong> <span className="text-sm text-slate-500">— {formatarNome(EXEMPLO, opcao)}</span></span></label>)}
      <label className="mb-2 flex items-center gap-3"><input type="radio" name="historicoNome" checked={value?.historicoNome === 'oculto'} onChange={() => set({ historicoNome: 'oculto' })} /><span><strong>Não mostrar o histórico</strong> <span className="text-sm text-slate-500">— a tela inicial mostra só os serviços</span></span></label>
    </fieldset>
    <fieldset disabled={!value || busy} className="mt-6">
      <legend className="mb-2 font-bold">Prazo de guarda dos logs</legend>
      <p className="mb-3 text-sm text-slate-600">O prazo salvo aqui prevalece sobre o ambiente. Os logs têm nomes de pacientes. Depois do prazo, os registros mais antigos são apagados automaticamente, em lotes de até 1.000 por minuto. Essa limpeza não pode ser desfeita.</p>
      <select className="rounded-xl border p-3" value={value?.logsRetencaoDias ?? 0} onChange={e => set({ logsRetencaoDias: Number(e.target.value) as Privacy['logsRetencaoDias'] })}>
        {value && !RETENCAO.some(([dias]) => dias === value.logsRetencaoDias) && <option value={value.logsRetencaoDias}>{value.logsRetencaoDias} dias</option>}
        {RETENCAO.map(([dias, label]) => <option key={dias} value={dias}>{label}</option>)}</select>
    </fieldset>
    <button disabled={!value || busy} onClick={save} className="mt-6 rounded-xl bg-blue-600 px-6 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Salvando…' : 'Salvar privacidade'}</button>
    {message && <p role="status" className="mt-4">{message}</p>}
  </section>
}

export default function ThemesPage() {
  const [theme, setVisual] = useState('theme2')
  const [mode, setMode] = useState('light')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const { setTheme } = useTheme()
  useEffect(() => { fetch('/api/theme-settings', { cache: 'no-store' }).then(async r => {
    if (!r.ok) throw Error('Não foi possível carregar os temas. Confira a atualização do banco.')
    const data = await r.json(); setVisual(data.theme); setMode(data.mode); setReady(true)
  }).catch(e => setMessage(e.message)) }, [])
  async function save() {
    setBusy(true); setMessage('')
    try {
      const response = await fetch('/api/theme-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme, mode }) })
      if (!response.ok) throw Error('Não foi possível salvar o tema.')
      document.documentElement.dataset.visualTheme = theme
      setTheme(mode)
      try { localStorage.setItem('totem-visual-theme', theme) } catch { /* Saved in PostgreSQL even when browser storage is unavailable. */ }
      setMessage('Tema salvo. Os outros terminais aplicarão a seleção ao recarregar a página.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Erro ao salvar.') }
    finally { setBusy(false) }
  }
  return <main className="min-h-screen bg-slate-100 p-6 md:p-10"><div className="mx-auto max-w-4xl">
    <h1 className="text-3xl font-bold">Temas do sistema</h1><p className="mt-2 text-slate-600">Escolha o visual e a aparência dos terminais.</p>
    <div className="my-8 grid gap-5 sm:grid-cols-2">{[['theme1', 'Tema 1', 'Cartões de serviços e tons de azul'], ['theme2', 'Tema 2', 'Cartões de serviços e tons de dourado']].map(([value, title, description]) => <button key={value} disabled={!ready || busy} aria-pressed={theme === value} onClick={() => setVisual(value)} className={`rounded-2xl border-2 bg-white p-6 text-left ${theme === value ? 'border-blue-500 ring-2 ring-blue-200' : 'border-slate-200'}`}>
      <div aria-hidden="true" className={`mb-4 flex h-32 gap-2 rounded-xl p-4 ${value === 'theme1' ? 'bg-indigo-950' : 'bg-stone-900'}`}>{[0, 1, 2].map(i => <span key={i} className={`flex-1 rounded-lg ${value === 'theme1' ? 'bg-blue-700' : 'bg-amber-500'}`} />)}</div>
      <h2 className="text-xl font-bold">{title}</h2><p className="mt-2 text-slate-600">{description}</p>
    </button>)}</div>
    <fieldset disabled={!ready || busy} className="mb-6 flex gap-5"><legend className="mb-3 font-bold">Aparência</legend>{[['light', 'Claro'], ['dark', 'Escuro']].map(([value, label]) => <label key={value} className="flex items-center gap-2"><input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} />{label}</label>)}</fieldset>
    <button disabled={!ready || busy} onClick={save} className="rounded-xl bg-blue-600 px-6 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Salvando…' : 'Salvar tema'}</button>
    {message && <p role="status" className="mt-4">{message}</p>}
    <BrandSettings />
    <PrivacySettings />
  </div></main>
}
