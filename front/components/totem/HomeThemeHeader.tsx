'use client'
import { useCallback, useState } from 'react'
import { Building2, Volume2 } from 'lucide-react'
import { tocaAtencao } from '@/services/api/atencao'
import AdminAccessTrigger from '@/components/AdminAccessTrigger'
import GoldMark from '@/components/GoldMark'
import BrandLogo from '@/components/brand/BrandLogo'
import type { PublicBrand } from '@/lib/brand'
import TotemClock from '@/components/totem/TotemClock'
import LinkTelaCheia from '@/components/totem/LinkTelaCheia'

// logo: só quando a logo está configurada para o canto superior; aí ela substitui ícone e nome da marca.
// link: configurado em Temas; um toque no ícone, no nome ou na logo abre o site em tela cheia.
// Segurar 5 s no nome/logo continua abrindo o login administrativo.
export default function HomeThemeHeader({ company, description, logo, link }: { company: string; description?: string; logo?: PublicBrand | null; link?: string | null }) {
  const [aberto, setAberto] = useState(false)
  const abrir = useCallback(() => setAberto(true), [])
  const fechar = useCallback(() => setAberto(false), [])
  const onTap = link ? abrir : undefined
  return <header className="home-modern-header">
    {logo
      ? <div className="home-brand home-brand-with-logo"><AdminAccessTrigger companyName={company} onTap={onTap}><BrandLogo brand={logo} className="brand-logo-header" alt={company} /></AdminAccessTrigger></div>
      : <div className="home-brand">{link
          ? <><button type="button" onClick={abrir} aria-label={`Abrir ${company}`} className="home-brand-icon"><Building2 size={26} /></button><button type="button" onClick={abrir} aria-label={`Abrir ${company}`} className="contents"><GoldMark className="theme2-brand-mark" /></button></>
          : <><span className="home-brand-icon"><Building2 size={26} /></span><GoldMark className="theme2-brand-mark" /></>}<div><strong><AdminAccessTrigger companyName={company} onTap={onTap} /></strong>{description && <small className="theme2-brand-description">{description}</small>}</div></div>}
    {aberto && link && <LinkTelaCheia url={link} titulo={company} onClose={fechar} />}
    <div className="home-header-actions"><TotemClock />
      <button aria-label="Reproduzir aviso de silêncio" title="Silêncio" onClick={() => tocaAtencao('play')}><Volume2 size={24} /></button>
    </div>
  </header>
}
