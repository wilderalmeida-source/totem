import { ListChecks, FolderOpen, FolderArchive,
  ListTodo,
  Wrench,
  MonitorCog,
  Siren,
  ShieldCheck,
  Stethoscope,
  Handshake, Users,
  HandCoins,
  Target,
  CalendarDays,
  CalendarCheck,
  CalendarClock,
  AudioLines,
  Briefcase,
  Cpu,
  Wallet,
  FileSpreadsheet,
  FileWarning,
  FileStack,
  KeyRound,
  FileSearch,
  ScanSearch,
  Waves,
  Receipt,
  Layers,
  Banknote,
  TableProperties,
  BadgeCheck,
  BellRing,
  BookOpenText,
  ChartNoAxesCombined,
  Activity,
  ShieldAlert,
  FileText,
  SlidersHorizontal,
  Clock3,
  ConciergeBell,
  Gauge,
  History,
  IdCard,
  LayoutDashboard,
  MapPin,
  Megaphone,
  MonitorPlay,
  Palette,
  UserCog,
  MonitorSmartphone,
  MessageSquareHeart,
  Smile,
  type LucideIcon,
} from 'lucide-react'

// Lista única das telas de administração: o menu lateral, a Central e as páginas de cada área usam a mesma
// fonte, com um ícone diferente para cada seção. A cor dos ícones vem do tema (classe system-icon).
// Áreas: "totem" (configurações do totem, painéis e voz), "analiticos" (dashboards — nem todos ligados ao totem)
// e "sistema" (conta, usuários e licença, comuns às duas). "central" são as páginas de entrada.
export type AdminArea = 'central' | 'totem' | 'analiticos' | 'sistema'

export type AdminSection = {
  href: string
  label: string
  title: string
  description: string
  icon: LucideIcon
  permission: string | null
  area: AdminArea
  // Só nos Analíticos: categoria do dashboard (Recepção, Direção, Financeiro) ou "config" (configuração comum).
  categoria?: CategoriaAnalitico | 'config'
}

// Categorias dos Analíticos: cada uma tem uma página com os seus dashboards (um botão para cada).
export type CategoriaAnalitico = 'recepcao' | 'direcao' | 'financeiro' | 'faturamento' | 'experiencia' | 'comercial' | 'equipamentos'
export const CATEGORIAS_ANALITICOS: Record<CategoriaAnalitico, { href: string; label: string; title: string; description: string; icon: LucideIcon }> = {
  recepcao: { href: '/analiticos/recepcao', label: 'Recepção', title: 'Recepção e atendimento', description: 'Tempo de espera, desempenho da recepção e erros de atendimento.', icon: ConciergeBell },
  direcao: { href: '/analiticos/direcao', label: 'Direção', title: 'Direção', description: 'Painel executivo da diretoria, laudos, máquinas e agenda e a central de ações de todos os setores.', icon: Briefcase },
  comercial: { href: '/analiticos/comercial', label: 'Comercial', title: 'Comercial', description: 'Médicos solicitantes: quem encaminha, quanto pesa no faturamento e quem está deixando de encaminhar.', icon: Handshake },
  faturamento: { href: '/analiticos/faturamento', label: 'Faturamento', title: 'Faturamento', description: 'Produção, faturamento por convênio, produção pendente, lotes, glosas e auditoria.', icon: FileSpreadsheet },
  financeiro: { href: '/analiticos/financeiro', label: 'Financeiro', title: 'Financeiro', description: 'Visão geral, fluxo de caixa, contas a receber, contas a pagar e DRE.', icon: Wallet },
  equipamentos: { href: '/analiticos/equipamentos', label: 'Equipamentos', title: 'Equipamentos', description: 'Cadastro dos equipamentos com teste DICOM, falhas e chamados (com leitura da OS por IA) e disponibilidade.', icon: Wrench },
  experiencia: { href: '/analiticos/experiencia', label: 'Experiência do paciente', title: 'Experiência do paciente', description: 'NPS das pesquisas da clínica e avaliações do Google: promotores, neutros e detratores.', icon: Smile },
}
export const ORDEM_CATEGORIAS: CategoriaAnalitico[] = ['recepcao', 'direcao', 'equipamentos', 'comercial', 'faturamento', 'financeiro', 'experiencia']

// As duas áreas com página própria (botões da Central e seletor do menu lateral).
export const ADMIN_AREAS = {
  totem: { href: '/configuracoes/totem', label: 'Totem', title: 'Configurações do Totem', description: 'Painéis, voz, guichês, recepções, acesso ao totem e acompanhamento do funcionamento.', icon: MonitorSmartphone },
  analiticos: { href: '/analiticos', label: 'Analíticos', title: 'Analíticos', description: 'Dashboards da clínica por categoria: recepção, direção, equipamentos, faturamento, financeiro e experiência do paciente.', icon: ChartNoAxesCombined },
} as const
export type AreaComPagina = keyof typeof ADMIN_AREAS

export const ADMIN_SECTIONS: AdminSection[] = [
  { href: '/licenca', label: 'Licença do sistema', title: 'Licença do sistema', description: 'Envie o arquivo de licença e consulte a ativação desta instalação.', icon: BadgeCheck, permission: 'USUARIOS', area: 'sistema' },
  { href: '/configuracoes', label: 'Central', title: 'Central', description: 'Escolha entre as configurações do Totem e os Analíticos.', icon: LayoutDashboard, permission: null, area: 'central' },
  { href: ADMIN_AREAS.totem.href, label: 'Visão geral', title: ADMIN_AREAS.totem.title, description: ADMIN_AREAS.totem.description, icon: ADMIN_AREAS.totem.icon, permission: null, area: 'central' },
  { href: ADMIN_AREAS.analiticos.href, label: 'Visão geral', title: ADMIN_AREAS.analiticos.title, description: ADMIN_AREAS.analiticos.description, icon: ADMIN_AREAS.analiticos.icon, permission: null, area: 'central' },
  { href: '/analiticos/recepcao', label: 'Recepção', title: 'Recepção e atendimento', description: 'Dashboards da recepção.', icon: ConciergeBell, permission: null, area: 'central' },
  { href: '/analiticos/direcao', label: 'Direção', title: 'Direção', description: 'Dashboards da direção.', icon: Briefcase, permission: null, area: 'central' },
  { href: '/analiticos/equipamentos', label: 'Equipamentos', title: 'Equipamentos', description: 'Equipamentos, chamados e disponibilidade.', icon: Wrench, permission: null, area: 'central' },
  { href: '/analiticos/comercial', label: 'Comercial', title: 'Comercial', description: 'Dashboards comerciais.', icon: Handshake, permission: null, area: 'central' },
  { href: '/comercial/solicitantes', label: 'Médicos solicitantes', title: 'Médicos solicitantes', description: 'Ranking de quem encaminha, participação no faturamento, crescimento, último encaminhamento e alerta de quem parou ou está em queda.', icon: Stethoscope, permission: 'COMERCIAL', area: 'analiticos', categoria: 'comercial' },
  { href: '/comercial/metas', label: 'Metas de exames', title: 'Metas de exames', description: 'Exames por modalidade no mês em tempo real contra a meta: % atingido, ritmo esperado, quanto falta por dia útil e agendados.', icon: Target, permission: 'COMERCIAL', area: 'analiticos', categoria: 'comercial' },
  { href: '/comercial/visitas', label: 'Agenda de visitas', title: 'Agenda de visitas', description: 'Agendar e registrar as visitas do comercial aos médicos solicitantes.', icon: CalendarDays, permission: 'COMERCIAL', area: 'analiticos', categoria: 'comercial' },
  { href: '/comercial/visitas/efeito', label: 'Efeito das visitas', title: 'Efeito das visitas', description: 'Exames do médico 90 dias antes × depois da visita e desempenho de cada colaborador do comercial.', icon: CalendarCheck, permission: 'COMERCIAL', area: 'analiticos', categoria: 'comercial' },
  { href: '/analiticos/faturamento', label: 'Faturamento', title: 'Faturamento', description: 'Dashboards de faturamento.', icon: FileSpreadsheet, permission: null, area: 'central' },
  { href: '/analiticos/financeiro', label: 'Financeiro', title: 'Financeiro', description: 'Dashboards financeiros.', icon: Wallet, permission: null, area: 'central' },
  { href: '/analiticos/experiencia', label: 'Experiência do paciente', title: 'Experiência do paciente', description: 'Dashboards de satisfação dos pacientes.', icon: Smile, permission: null, area: 'central' },
  { href: '/documentos', label: 'Documentos', title: 'Gerenciador de documentos', description: 'Notas fiscais, contratos, OS, certificados, alvarás e outros arquivos guardados na nuvem, com versões, validade e histórico de acesso.', icon: FolderArchive, permission: 'DOCUMENTOS', area: 'central' },
  { href: '/dashboard/atendimento', label: 'Atendimento e agenda', title: 'Atendimento e agenda', description: 'Vagas, agendados, comparecimento, faltas, cancelamentos e encaixes por dia, hora, modalidade, sala, médico e convênio.', icon: CalendarClock, permission: 'DASHBOARD', area: 'analiticos', categoria: 'recepcao' },
  { href: '/dashboard', label: 'Tempo de espera', title: 'Tempo de espera', description: 'Espera dos pacientes no atendimento, agendamento e entrega de exames: picos e metas.', icon: ChartNoAxesCombined, permission: 'DASHBOARD', area: 'analiticos', categoria: 'recepcao' },
  { href: '/desempenho', label: 'Desempenho', title: 'Desempenho da recepção', description: 'Tempo de ficha por convênio, funcionário e médico, com filtros por clique.', icon: Activity, permission: 'DASHBOARD', area: 'analiticos', categoria: 'recepcao' },
  { href: '/erros', label: 'Erros de atendimento', title: 'Erros de atendimento', description: 'Campos corrigidos depois da ficha: por funcionário, modalidade, convênio e campo.', icon: ShieldAlert, permission: 'DASHBOARD', area: 'analiticos', categoria: 'recepcao' },
  { href: '/dashboard/perfil', label: 'Perfil epidemiológico', title: 'Perfil epidemiológico', description: 'Exames mais realizados, sexo e idade dos pacientes atendidos (pirâmide etária), com filtro por modalidade e convênio.', icon: Users, permission: 'DASHBOARD', area: 'analiticos', categoria: 'recepcao' },
  { href: '/plano-acao/recepcao', label: 'Plano de ação', title: 'Plano de ação', description: 'Ações da recepção e o efeito de cada uma no indicador escolhido: espera, tempo de ficha e faltas, antes × depois.', icon: ListChecks, permission: 'DASHBOARD', area: 'analiticos', categoria: 'recepcao' },
  { href: '/faturamento', label: 'Visão geral do faturamento', title: 'Visão geral do faturamento', description: 'Produção, faturável, faturado, pendente, faturas enviadas, glosas, convênios, modalidades e evolução.', icon: FileSpreadsheet, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/producao', label: 'Produção de exames', title: 'Produção de exames', description: 'Exames e valor por dia, semana, mês e ano, por modalidade, convênio e procedimento, dia da semana e turno.', icon: Activity, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/pendencias', label: 'Produção pendente', title: 'Produção pendente de faturamento', description: 'Exames realizados e não faturados: valor, antiguidade, motivo da pendência, convênio e lista para exportar.', icon: FileWarning, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/convenios', label: 'Faturamento por convênio', title: 'Faturamento por convênio', description: 'Faturado, ticket, glosa, recebimento e demora de cada operadora, concentração e quedas anormais.', icon: Receipt, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/modalidades', label: 'Modalidades e procedimentos', title: 'Modalidades e procedimentos', description: 'Produzido e faturado por modalidade e procedimento, contraste, glosa, crescimento e comparativos com convênios.', icon: Layers, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/lotes', label: 'Lotes (faturas)', title: 'Lotes de faturamento', description: 'Faturas enviadas aos convênios: situação, valores, recebimento, competência e guias de cada lote.', icon: FileStack, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/glosas', label: 'Glosas e recursos', title: 'Glosas e recursos', description: 'Glosas por convênio, procedimento, motivo e categoria TISS, recorrências, recursos e valores revertidos.', icon: ShieldAlert, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/guias', label: 'Guias e autorizações', title: 'Guias e autorizações', description: 'Guias autorizadas, pendentes, negadas, vencidas e canceladas, tempo de autorização e vencimentos próximos.', icon: KeyRound, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/demonstrativos', label: 'Demonstrativos de retorno', title: 'Demonstrativos de retorno', description: 'Apresentado × processado × liberado × glosado nos retornos TISS importados, divergências e guias sem retorno.', icon: FileSearch, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/produtividade', label: 'Produtividade do faturamento', title: 'Produtividade do faturamento', description: 'Faturas e guias por dia, prazo exame → fatura, rejeições, retrabalho e faturamento por colaborador.', icon: Gauge, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/faturamento/auditoria', label: 'Auditoria do faturamento', title: 'Auditoria automática do faturamento', description: 'Possíveis inconsistências: sem faturamento, duplicidades, datas, valores, convênio, lotes e demonstrativos.', icon: ScanSearch, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/plano-acao/faturamento', label: 'Plano de ação', title: 'Plano de ação', description: 'Ações do faturamento e o efeito no prazo até a fatura, glosa e valor faturado, antes × depois.', icon: ListChecks, permission: 'FATURAMENTO', area: 'analiticos', categoria: 'faturamento' },
  { href: '/financeiro', label: 'Visão geral financeira', title: 'Visão geral financeira', description: 'Saldos inicial e final, saldo por conta e banco, fluxo de caixa, resultado do período, projeção e capital de giro.', icon: Wallet, permission: 'FINANCEIRO', area: 'analiticos', categoria: 'financeiro' },
  { href: '/financeiro/fluxo', label: 'Fluxo de caixa', title: 'Fluxo de caixa', description: 'Diário a anual, operacional × investimentos × financiamentos, projeção de 7 dias a 12 meses, cenários, simulações e alerta de caixa.', icon: Waves, permission: 'FINANCEIRO', area: 'analiticos', categoria: 'financeiro' },
  { href: '/financeiro/receber', label: 'Contas a receber', title: 'Contas a receber', description: 'Recebíveis por convênio e particular, envelhecimento, inadimplência, DSO e prazo de recebimento.', icon: Banknote, permission: 'FINANCEIRO', area: 'analiticos', categoria: 'financeiro' },
  { href: '/financeiro/pagar', label: 'Contas a pagar', title: 'Contas a pagar', description: 'Obrigações dos próximos dias, fornecedores, categorias, centros de custo, juros, descontos e prazos.', icon: Receipt, permission: 'FINANCEIRO', area: 'analiticos', categoria: 'financeiro' },
  { href: '/financeiro/exames', label: 'Exames e auditoria', title: 'Exames e auditoria', description: 'Ticket médio por modalidade e exames com valor muito acima ou abaixo do normal, com paciente e atendimento para auditoria.', icon: ShieldAlert, permission: 'FINANCEIRO', area: 'analiticos', categoria: 'financeiro' },
  { href: '/dre', label: 'DRE', title: 'DRE — Demonstração do Resultado', description: 'DRE por competência no padrão CPC: mensal, trimestral, anual, acumulada, análise vertical e horizontal, até o lançamento.', icon: TableProperties, permission: 'DRE', area: 'analiticos', categoria: 'financeiro' },
  { href: '/repasse', label: 'Produtividade e repasse médico', title: 'Produtividade e repasse médico', description: 'Exames de cada médico executor por modalidade e por convênio, repasse já calculado pelo Clinux e previsão do que ainda falta calcular.', icon: HandCoins, permission: 'REPASSE', area: 'analiticos', categoria: 'financeiro' },
  { href: '/plano-acao/financeiro', label: 'Plano de ação', title: 'Plano de ação', description: 'Ações do financeiro e o efeito no recebimento no prazo, prazo de recebimento, pagamentos em atraso e perdas.', icon: ListChecks, permission: 'FINANCEIRO', area: 'analiticos', categoria: 'financeiro' },
  { href: '/diretoria', label: 'Diretoria', title: 'Dashboard da Diretoria', description: 'Receita, EBITDA, lucro, caixa, contas a receber e a pagar, faturamento, glosas e rankings executivos.', icon: Briefcase, permission: 'DIRETORIA', area: 'analiticos', categoria: 'direcao' },
  { href: '/laudos', label: 'Laudos', title: 'Laudos', description: 'Médicos que mais laudam, tempo de laudo, atrasos, revisões e retificações.', icon: FileText, permission: 'DIRECAO', area: 'analiticos', categoria: 'direcao' },
  { href: '/maquinas', label: 'Máquinas e agenda', title: 'Máquinas e agenda', description: 'Atraso da agenda por modalidade e sala, pacientes atendidos fora de ordem, máquina parada e ocupação.', icon: Cpu, permission: 'DIRECAO', area: 'analiticos', categoria: 'direcao' },
  { href: '/plano-acao/direcao', label: 'Plano de ação', title: 'Plano de ação', description: 'Ações da direção e o efeito nos laudos: tempo de laudo, % no prazo, revisões e reconvocações, antes × depois.', icon: ListChecks, permission: 'DIRECAO', area: 'analiticos', categoria: 'direcao' },
  { href: '/central-acoes', label: 'Central de ações', title: 'Central de ações', description: 'Todos os planos de ação do sistema, de todos os setores: situação, prazos vencidos, responsáveis e andamento.', icon: ListTodo, permission: 'CENTRAL_ACOES', area: 'analiticos', categoria: 'direcao' },
  { href: '/equipamentos', label: 'Equipamentos', title: 'Equipamentos', description: 'Cadastro com pictograma e situação (OK, manutenção ou falha), dados do aparelho e teste DICOM (ping e C-ECHO).', icon: MonitorCog, permission: 'EQUIPAMENTOS', area: 'analiticos', categoria: 'equipamentos' },
  { href: '/equipamentos/chamados', label: 'Falhas e chamados', title: 'Falhas e chamados', description: 'Registro de falhas e manutenções com OS, empresa e tempo parado; a IA lê o documento da OS e preenche os campos.', icon: Siren, permission: 'EQUIPAMENTOS', area: 'analiticos', categoria: 'equipamentos' },
  { href: '/equipamentos/disponibilidade', label: 'Disponibilidade', title: 'Disponibilidade dos equipamentos', description: 'Disponibilidade medida pelos chamados (sem chamado = 100%), tempo parado, MTBF, MTTR e custo por equipamento.', icon: ShieldCheck, permission: 'EQUIPAMENTOS', area: 'analiticos', categoria: 'equipamentos' },
  { href: '/equipamentos/documentos', label: 'Documentos', title: 'Documentos dos equipamentos', description: 'Notas fiscais, contratos de manutenção, OS, manuais e certificados ligados aos equipamentos e chamados, com aviso de vencimento.', icon: FolderOpen, permission: 'EQUIPAMENTOS', area: 'analiticos', categoria: 'equipamentos' },
  { href: '/nps', label: 'NPS e avaliações', title: 'NPS e avaliações', description: 'NPS das pesquisas da clínica, avaliações do Google e Forms: detratores, setores, comentários, tratativas e resposta às avaliações do Google.', icon: MessageSquareHeart, permission: 'NPS', area: 'analiticos', categoria: 'experiencia' },
  { href: '/configuracao-analises', label: 'Configurar analíticos', title: 'Configurar analíticos', description: 'Modalidades, médicos e convênios que entram em cada tela de análise.', icon: SlidersHorizontal, permission: 'DASHBOARD', area: 'analiticos', categoria: 'config' },
  { href: '/temas', label: 'Temas', title: 'Temas', description: 'Escolha o visual do sistema e a aparência clara ou escura.', icon: Palette, permission: 'PAINEIS', area: 'totem' },
  { href: '/informativos', label: 'Informativos', title: 'Informativos', description: 'Cadastre, ordene e programe os avisos de texto dos painéis dos Temas 1 e 2.', icon: Megaphone, permission: 'PAINEIS', area: 'totem' },
  { href: '/acesso-totem', label: 'Acesso ao totem', title: 'Acesso ao totem', description: 'Cadastre colaboradores, cartões e PINs para liberar os terminais.', icon: IdCard, permission: 'USUARIOS', area: 'totem' },
  { href: '/configuracao-atrasos', label: 'Atrasos', title: 'Atrasos', description: 'Defina a tolerância e o horário usado para destacar exames atrasados.', icon: Clock3, permission: 'PAINEIS', area: 'totem' },
  { href: '/atencao', label: 'Aviso de atenção', title: 'Aviso de atenção', description: 'Configure e reproduza o aviso sonoro da recepção.', icon: BellRing, permission: 'ATENCAO', area: 'totem' },
  { href: '/configuracao', label: 'Voz e áudio', title: 'Voz e áudio', description: 'Escolha vozes, velocidade, volume e regras automáticas.', icon: AudioLines, permission: 'VOZ', area: 'totem' },
  { href: '/dic', label: 'Dicionário', title: 'Dicionário', description: 'Ajuste a pronúncia de nomes e termos usados nas chamadas.', icon: BookOpenText, permission: 'DICIONARIO', area: 'totem' },
  { href: '/guiche', label: 'Guichês', title: 'Guichês', description: 'Cadastre e organize os pontos de atendimento.', icon: ConciergeBell, permission: 'GUICHES', area: 'totem' },
  { href: '/recepcao', label: 'Recepções', title: 'Recepções', description: 'Associe modalidades às recepções e localizações.', icon: MapPin, permission: 'RECEPCOES', area: 'totem' },
  { href: '/setup-painel', label: 'Painéis', title: 'Painéis', description: 'Distribua serviços e modalidades entre os painéis.', icon: MonitorPlay, permission: 'PAINEIS', area: 'totem' },
  { href: '/status', label: 'Status', title: 'Status e consumo', description: 'Acompanhe a voz ativa, uso diário e histórico.', icon: Gauge, permission: 'STATUS', area: 'totem' },
  { href: '/monitoramento', label: 'Monitoramento', title: 'Monitoramento', description: 'Acompanhe o tempo de resposta, as conexões e as filas do sistema.', icon: Activity, permission: 'LOGS', area: 'totem' },
  { href: '/logs', label: 'Logs', title: 'Logs do sistema', description: 'Consulte a jornada do totem e ações administrativas.', icon: History, permission: 'LOGS', area: 'totem' },
  { href: '/usuarios', label: 'Usuários', title: 'Usuários', description: 'Cadastre e gerencie o acesso administrativo.', icon: UserCog, permission: 'USUARIOS', area: 'sistema' },
  { href: '/alterar-senha', label: 'Minha senha', title: 'Minha senha', description: 'Troque com segurança a senha da sua conta.', icon: KeyRound, permission: null, area: 'sistema' },
]

export function allowedSections(permissions: string[]) {
  return ADMIN_SECTIONS.filter(section => !section.permission || permissions.includes('*') || permissions.includes(section.permission))
}

export const sectionsOfArea = (permissions: string[], area: AdminArea) => allowedSections(permissions).filter(section => section.area === area)

export const sectionsOfCategoria = (permissions: string[], categoria: CategoriaAnalitico | 'config') =>
  sectionsOfArea(permissions, 'analiticos').filter(section => section.categoria === categoria)

/** Categoria dos Analíticos da página atual (a página da categoria ou um dos seus dashboards). */
export function categoriaOfPath(pathname: string): CategoriaAnalitico | null {
  for (const id of ORDEM_CATEGORIAS) if (CATEGORIAS_ANALITICOS[id].href === pathname) return id
  const c = ADMIN_SECTIONS.find(item => item.href === pathname)?.categoria
  return c && c !== 'config' ? c : null
}

/** Área da página atual (as páginas de "sistema" e a Central não têm área própria). */
export function areaOfPath(pathname: string): AreaComPagina | null {
  if (pathname.startsWith('/analiticos/')) return 'analiticos'
  for (const [id, area] of Object.entries(ADMIN_AREAS) as Array<[AreaComPagina, (typeof ADMIN_AREAS)[AreaComPagina]]>) if (area.href === pathname) return id
  const section = ADMIN_SECTIONS.find(item => item.href === pathname)
  return section?.area === 'totem' || section?.area === 'analiticos' ? section.area : null
}
