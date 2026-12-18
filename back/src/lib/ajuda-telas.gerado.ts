// ARQUIVO GERADO por scripts/gerar-ajuda.cjs a partir do front. Não editar à mão: rode o script de novo.
// Textos complementares (sinônimos, conceitos, "como fazer") ficam em ajuda-base.ts.

export type TelaGerada = {
  href: string; menu: string; titulo: string; descricao: string; permissao: string | null; area: string; caminho: string
  paineis: Array<{ titulo: string; subtitulo: string | null }>; kpis: string[]
}

export const TELAS: TelaGerada[] = [
  {
    "href": "/licenca",
    "menu": "Licença do sistema",
    "titulo": "Licença do sistema",
    "descricao": "Envie o arquivo de licença e consulte a ativação desta instalação.",
    "permissao": "USUARIOS",
    "area": "sistema",
    "caminho": "Menu lateral › Licença do sistema",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/configuracoes",
    "menu": "Central",
    "titulo": "Central",
    "descricao": "Escolha entre as configurações do Totem e os Analíticos.",
    "permissao": null,
    "area": "central",
    "caminho": "Central (página inicial)",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/analiticos/recepcao",
    "menu": "Recepção",
    "titulo": "Recepção e atendimento",
    "descricao": "Dashboards da recepção.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Recepção",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/analiticos/direcao",
    "menu": "Direção",
    "titulo": "Direção",
    "descricao": "Dashboards da direção.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Direção",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/analiticos/equipamentos",
    "menu": "Equipamentos",
    "titulo": "Equipamentos",
    "descricao": "Equipamentos, chamados e disponibilidade.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Equipamentos",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/analiticos/comercial",
    "menu": "Comercial",
    "titulo": "Comercial",
    "descricao": "Dashboards comerciais.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Comercial",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/comercial/solicitantes",
    "menu": "Médicos solicitantes",
    "titulo": "Médicos solicitantes",
    "descricao": "Ranking de quem encaminha, participação no faturamento, crescimento, último encaminhamento e alerta de quem parou ou está em queda.",
    "permissao": "COMERCIAL",
    "area": "analiticos",
    "caminho": "Analíticos › Comercial › Médicos solicitantes",
    "paineis": [
      {
        "titulo": "Ranking de solicitantes",
        "subtitulo": "Quem mais influencia a produção da clínica no período."
      },
      {
        "titulo": "Todos os solicitantes",
        "subtitulo": "Clique num médico para ver a evolução, as modalidades, os convênios e o contato."
      },
      {
        "titulo": "Novos, crescendo e em queda",
        "subtitulo": "Compara a média de exames dos últimos 3 meses completos com a dos 9 meses anteriores. Clique num grupo para ver os médicos."
      },
      {
        "titulo": "Visitas do comercial",
        "subtitulo": "Últimos 12 meses e próximas agendadas."
      }
    ],
    "kpis": [
      "Médicos que encaminharam",
      "Exames por paciente",
      "Valor encaminhado"
    ]
  },
  {
    "href": "/comercial/metas",
    "menu": "Metas de exames",
    "titulo": "Metas de exames",
    "descricao": "Exames por modalidade no mês em tempo real contra a meta: % atingido, ritmo esperado, quanto falta por dia útil e agendados.",
    "permissao": "COMERCIAL",
    "area": "analiticos",
    "caminho": "Analíticos › Comercial › Metas de exames",
    "paineis": [],
    "kpis": [
      "Ocupação da agenda"
    ]
  },
  {
    "href": "/comercial/visitas",
    "menu": "Agenda de visitas",
    "titulo": "Agenda de visitas",
    "descricao": "Agendar e registrar as visitas do comercial aos médicos solicitantes.",
    "permissao": "COMERCIAL",
    "area": "analiticos",
    "caminho": "Analíticos › Comercial › Agenda de visitas",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/comercial/visitas/efeito",
    "menu": "Efeito das visitas",
    "titulo": "Efeito das visitas",
    "descricao": "Exames do médico 90 dias antes × depois da visita e desempenho de cada colaborador do comercial.",
    "permissao": "COMERCIAL",
    "area": "analiticos",
    "caminho": "Analíticos › Comercial › Efeito das visitas",
    "paineis": [
      {
        "titulo": "Desempenho do comercial",
        "subtitulo": "Por responsável pelas visitas."
      },
      {
        "titulo": "Visitas: antes × depois",
        "subtitulo": null
      }
    ],
    "kpis": []
  },
  {
    "href": "/analiticos/faturamento",
    "menu": "Faturamento",
    "titulo": "Faturamento",
    "descricao": "Dashboards de faturamento.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Faturamento",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/analiticos/financeiro",
    "menu": "Financeiro",
    "titulo": "Financeiro",
    "descricao": "Dashboards financeiros.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Financeiro",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/analiticos/experiencia",
    "menu": "Experiência do paciente",
    "titulo": "Experiência do paciente",
    "descricao": "Dashboards de satisfação dos pacientes.",
    "permissao": null,
    "area": "central",
    "caminho": "Central › Experiência do paciente",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/documentos",
    "menu": "Documentos",
    "titulo": "Gerenciador de documentos",
    "descricao": "Notas fiscais, contratos, OS, certificados, alvarás e outros arquivos guardados na nuvem, com versões, validade e histórico de acesso.",
    "permissao": "DOCUMENTOS",
    "area": "central",
    "caminho": "Central › Documentos",
    "paineis": [],
    "kpis": [
      "Documentos",
      "Espaço usado",
      "Vencem em 30 dias",
      "Vencidos"
    ]
  },
  {
    "href": "/dashboard/atendimento",
    "menu": "Atendimento e agenda",
    "titulo": "Atendimento e agenda",
    "descricao": "Vagas, agendados, comparecimento, faltas, cancelamentos e encaixes por dia, hora, modalidade, sala, médico e convênio.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Recepção › Atendimento e agenda",
    "paineis": [
      {
        "titulo": "Agenda por dia",
        "subtitulo": "Barras: o que aconteceu com cada agendamento. Linha: vagas da grade de horários."
      },
      {
        "titulo": "Por horário agendado",
        "subtitulo": "Em que horas a agenda concentra pacientes e faltas."
      },
      {
        "titulo": "Por dia da semana",
        "subtitulo": "Compareceram e faltas em cada dia da semana do período."
      },
      {
        "titulo": "Detalhamento",
        "subtitulo": "Clique numa linha para filtrar a tela por ela."
      },
      {
        "titulo": "Próximos 14 dias",
        "subtitulo": "Vagas ainda livres na agenda (com os filtros de modalidade, sala e médico)."
      },
      {
        "titulo": "Antecedência do agendamento",
        "subtitulo": "Quantos dias antes o exame foi marcado e o comparecimento em cada faixa."
      },
      {
        "titulo": "Reagendamentos",
        "subtitulo": "Transferências de dia ou horário feitas no Clinux, pela data em que o atendimento foi transferido."
      },
      {
        "titulo": "Motivos de reagendamento",
        "subtitulo": "Motivo da transferência informado no Clinux (o da última transferência do atendimento)."
      },
      {
        "titulo": "Quem reagendou",
        "subtitulo": "Funcionário que fez a transferência no Clinux."
      },
      {
        "titulo": "Motivos de cancelamento",
        "subtitulo": "Motivo informado no Clinux ao cancelar o atendimento."
      },
      {
        "titulo": "Faltas e cancelamentos para contato",
        "subtitulo": "Quem faltou ou cancelou no período, com telefone e se já tem novo agendamento. Usa os mesmos filtros da tela."
      }
    ],
    "kpis": [
      "Vagas na agenda",
      "Agendados",
      "Taxa de ocupação",
      "Taxa de comparecimento",
      "Compareceram",
      "Faltas",
      "Cancelados",
      "Reagendamentos"
    ]
  },
  {
    "href": "/dashboard",
    "menu": "Tempo de espera",
    "titulo": "Tempo de espera",
    "descricao": "Espera dos pacientes no atendimento, agendamento e entrega de exames: picos e metas.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Recepção › Tempo de espera",
    "paineis": [
      {
        "titulo": "Destaques do período",
        "subtitulo": null
      },
      {
        "titulo": "Movimento e espera por horário",
        "subtitulo": null
      },
      {
        "titulo": "Distribuição das esperas",
        "subtitulo": null
      },
      {
        "titulo": "Espera média por modalidade",
        "subtitulo": "Linha tracejada indica a meta"
      },
      {
        "titulo": "Normal x Preferencial",
        "subtitulo": "Volume e espera média por tipo de senha"
      },
      {
        "titulo": "Mapa de calor: dia da semana x horário",
        "subtitulo": null
      },
      {
        "titulo": "Maiores esperas do período",
        "subtitulo": "Os 10 pacientes que ficaram mais tempo como “Aguardando”"
      },
      {
        "titulo": "Picos por setor: recepção, agendamento e entrega",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Espera média",
      "Espera típica (mediana)",
      "9 em cada 10 esperam até",
      "Viram o resultado on-line"
    ]
  },
  {
    "href": "/desempenho",
    "menu": "Desempenho",
    "titulo": "Desempenho da recepção",
    "descricao": "Tempo de ficha por convênio, funcionário e médico, com filtros por clique.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Recepção › Desempenho",
    "paineis": [
      {
        "titulo": "Para onde vai o tempo do paciente",
        "subtitulo": "Por dia: espera até ser chamado (laranja) + tempo de ficha (azul). Clique em um dia para filtrar."
      },
      {
        "titulo": "Pódio: quem faz a ficha mais rápido",
        "subtitulo": null
      },
      {
        "titulo": "Funcionários",
        "subtitulo": null
      },
      {
        "titulo": "Médicos prejudicados",
        "subtitulo": null
      },
      {
        "titulo": "Convênios",
        "subtitulo": "Quais convênios demoram mais para concluir a ficha"
      },
      {
        "titulo": "Modalidades",
        "subtitulo": "Tempo médio de ficha por modalidade do exame"
      },
      {
        "titulo": "Ficha por horário da chamada",
        "subtitulo": "Barras: volume · Linha: tempo médio de ficha. Clique para filtrar o horário."
      },
      {
        "titulo": "Fichas em detalhe",
        "subtitulo": null
      },
      {
        "titulo": "Como os pacientes chegam",
        "subtitulo": "Entrada em relação à chegada prevista. Clique em uma faixa para filtrar."
      },
      {
        "titulo": "Atrasos por dia",
        "subtitulo": "Barras: pacientes atrasados · Linha: % de atrasados. Clique para filtrar o dia."
      },
      {
        "titulo": "Horário do exame",
        "subtitulo": "% de atrasados conforme o horário marcado. Clique para filtrar."
      },
      {
        "titulo": "Médicos",
        "subtitulo": "De quais médicos os pacientes mais chegam atrasados"
      },
      {
        "titulo": "Pacientes atrasados",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Tempo médio de ficha",
      "9 em cada 10 fichas em até",
      "Espera até ser chamado",
      "Entraram atrasados na sala",
      "Exames por agendamento",
      "Pacientes analisados",
      "Chegaram atrasados",
      "Atraso médio",
      "Chegaram depois do exame"
    ]
  },
  {
    "href": "/erros",
    "menu": "Erros de atendimento",
    "titulo": "Erros de atendimento",
    "descricao": "Campos corrigidos depois da ficha: por funcionário, modalidade, convênio e campo.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Recepção › Erros de atendimento",
    "paineis": [
      {
        "titulo": "Erros por dia",
        "subtitulo": "Barra cinza: fichas analisadas · Barra vermelha: campos corrigidos · Linha: % de fichas com erro. Clique em um dia para filtrar."
      },
      {
        "titulo": "Mapa de calor: dia da semana × horário",
        "subtitulo": "Quando acontecem mais erros, pela hora em que a ficha foi concluída."
      },
      {
        "titulo": "Pódio: quem menos erra",
        "subtitulo": null
      },
      {
        "titulo": "Pódio: quem mais atende",
        "subtitulo": null
      },
      {
        "titulo": "Pódio: melhor desempenho",
        "subtitulo": null
      },
      {
        "titulo": "Funcionários",
        "subtitulo": null
      },
      {
        "titulo": "Campos que mais erram",
        "subtitulo": "Quantas vezes cada campo foi corrigido depois da ficha"
      },
      {
        "titulo": "Modalidades",
        "subtitulo": "% de fichas corrigidas por modalidade do exame"
      },
      {
        "titulo": "Convênios",
        "subtitulo": "Em quais convênios a ficha mais precisa de correção"
      },
      {
        "titulo": "Erros em detalhe",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Fichas analisadas",
      "Fichas com erro",
      "Campos corrigidos"
    ]
  },
  {
    "href": "/dashboard/perfil",
    "menu": "Perfil epidemiológico",
    "titulo": "Perfil epidemiológico",
    "descricao": "Exames mais realizados, sexo e idade dos pacientes atendidos (pirâmide etária), com filtro por modalidade e convênio.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Recepção › Perfil epidemiológico",
    "paineis": [
      {
        "titulo": "Sexo dos pacientes",
        "subtitulo": "Cada paciente conta uma vez no período. Clique para ver os exames de cada sexo."
      },
      {
        "titulo": "Idade dos pacientes",
        "subtitulo": "Pirâmide por faixa: feminino à esquerda, masculino à direita (idade no primeiro exame do período). Clique numa faixa para filtrar."
      },
      {
        "titulo": "Exames mais realizados",
        "subtitulo": null
      },
      {
        "titulo": "Por modalidade",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Pacientes atendidos",
      "Sexo que mais atendemos",
      "Faixa de idade que mais vem",
      "Idade típica"
    ]
  },
  {
    "href": "/plano-acao/recepcao",
    "menu": "Plano de ação",
    "titulo": "Plano de ação",
    "descricao": "Ações da recepção e o efeito de cada uma no indicador escolhido: espera, tempo de ficha e faltas, antes × depois.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Recepção › Plano de ação",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/faturamento",
    "menu": "Visão geral do faturamento",
    "titulo": "Visão geral do faturamento",
    "descricao": "Produção, faturável, faturado, pendente, faturas enviadas, glosas, convênios, modalidades e evolução.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Visão geral do faturamento",
    "paineis": [
      {
        "titulo": "Evolução diária",
        "subtitulo": "Produção, faturado, pendente e glosa por dia (pela data escolhida no filtro)."
      },
      {
        "titulo": "Evolução mensal — 24 meses",
        "subtitulo": "Pela data de realização, com os filtros de convênio, modalidade e procedimento."
      },
      {
        "titulo": "Distribuição por situação",
        "subtitulo": "Valor da produção do período."
      },
      {
        "titulo": "Comparativo com o período anterior",
        "subtitulo": null
      },
      {
        "titulo": "Maiores convênios",
        "subtitulo": null
      },
      {
        "titulo": "Faturamento por modalidade",
        "subtitulo": null
      },
      {
        "titulo": "Procedimentos mais faturados",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Produção total",
      "Produção faturável",
      "Total faturado",
      "Pendente de faturamento",
      "Enviado aos convênios",
      "Valor glosado",
      "Ticket médio dos exames",
      "Tempo até faturar",
      "Exames realizados",
      "Exames faturados",
      "Exames não faturados",
      "Guias e faturas"
    ]
  },
  {
    "href": "/faturamento/producao",
    "menu": "Produção de exames",
    "titulo": "Produção de exames",
    "descricao": "Exames e valor por dia, semana, mês e ano, por modalidade, convênio e procedimento, dia da semana e turno.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Produção de exames",
    "paineis": [
      {
        "titulo": "Produção por período",
        "subtitulo": "Quantidade de exames (barras) e valor produzido (linha)."
      },
      {
        "titulo": "Evolução do ticket médio",
        "subtitulo": "Últimos 24 meses."
      },
      {
        "titulo": "Picos e quedas",
        "subtitulo": null
      },
      {
        "titulo": "Por modalidade",
        "subtitulo": null
      },
      {
        "titulo": "Por convênio",
        "subtitulo": null
      },
      {
        "titulo": "Por procedimento",
        "subtitulo": "Participação de cada procedimento."
      },
      {
        "titulo": "Dia da semana × turno",
        "subtitulo": "Turno pela hora da ficha: manhã até 12h, tarde até 18h, noite depois."
      }
    ],
    "kpis": [
      "Exames realizados",
      "Exames particulares",
      "Valor produzido",
      "Faturada × não faturada",
      "Crescimento mensal",
      "Crescimento anual",
      "Tempo até o faturamento",
      "Variação da produção"
    ]
  },
  {
    "href": "/faturamento/pendencias",
    "menu": "Produção pendente",
    "titulo": "Produção pendente de faturamento",
    "descricao": "Exames realizados e não faturados: valor, antiguidade, motivo da pendência, convênio e lista para exportar.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Produção pendente",
    "paineis": [
      {
        "titulo": "Por antiguidade",
        "subtitulo": "Quantidade e valor por tempo desde a realização."
      },
      {
        "titulo": "Pendências por",
        "subtitulo": null
      },
      {
        "titulo": "Evolução das pendências",
        "subtitulo": "Toda a clínica, independentemente dos filtros. Exames de até um ano ainda sem fatura no fim de cada mês."
      },
      {
        "titulo": "Pendências por data de realização",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Exames realizados e não faturados",
      "Valor faturável pendente",
      "Pendentes há quanto tempo",
      "Tempo médio até faturar",
      "Sem guia",
      "Com motivo informado"
    ]
  },
  {
    "href": "/faturamento/convenios",
    "menu": "Faturamento por convênio",
    "titulo": "Faturamento por convênio",
    "descricao": "Faturado, ticket, glosa, recebimento e demora de cada operadora, concentração e quedas anormais.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Faturamento por convênio",
    "paineis": [
      {
        "titulo": "Convênios",
        "subtitulo": "Clique numa linha da tabela abaixo para ver o detalhe do convênio."
      },
      {
        "titulo": "Indicadores por convênio",
        "subtitulo": "Período filtrado; faturas, liberado e demora consideram as faturas emitidas nos 12 meses até o fim do período."
      },
      {
        "titulo": "Faturamento mensal da operadora",
        "subtitulo": "Últimos 13 meses, pela data de realização."
      },
      {
        "titulo": "Por modalidade",
        "subtitulo": "Faturado no período."
      },
      {
        "titulo": "Valor médio do procedimento por convênio",
        "subtitulo": "Compare quanto cada operadora paga pelo mesmo procedimento (faturável ÷ exames)."
      }
    ],
    "kpis": [
      "Ticket médio faturado",
      "Taxa de glosa"
    ]
  },
  {
    "href": "/faturamento/modalidades",
    "menu": "Modalidades e procedimentos",
    "titulo": "Modalidades e procedimentos",
    "descricao": "Produzido e faturado por modalidade e procedimento, contraste, glosa, crescimento e comparativos com convênios.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Modalidades e procedimentos",
    "paineis": [
      {
        "titulo": "Indicadores por modalidade",
        "subtitulo": "Crescimento: último mês contra o anterior (produção, 13 meses)."
      },
      {
        "titulo": "Ranking de procedimentos",
        "subtitulo": null
      },
      {
        "titulo": "Modalidade × convênio",
        "subtitulo": "Os 8 maiores convênios do período."
      },
      {
        "titulo": "Evolução mensal dos procedimentos",
        "subtitulo": "13 meses. Escolha os procedimentos (até 8) entre os 40 de maior produção."
      },
      {
        "titulo": "Participação no faturamento",
        "subtitulo": "Modalidades."
      },
      {
        "titulo": "Produção não faturada",
        "subtitulo": "Por modalidade."
      }
    ],
    "kpis": [
      "Exames com contraste",
      "Exames sem contraste"
    ]
  },
  {
    "href": "/faturamento/lotes",
    "menu": "Lotes (faturas)",
    "titulo": "Lotes de faturamento",
    "descricao": "Faturas enviadas aos convênios: situação, valores, recebimento, competência e guias de cada lote.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Lotes (faturas)",
    "paineis": [
      {
        "titulo": "Evolução mensal de envio",
        "subtitulo": "Valor dos lotes por mês de emissão."
      },
      {
        "titulo": "Lotes sem retorno no prazo",
        "subtitulo": "Valor dos lotes atrasados por mês de emissão."
      },
      {
        "titulo": "Lotes por convênio",
        "subtitulo": null
      },
      {
        "titulo": "Lotes por competência",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Lotes enviados",
      "Processados (recebidos)",
      "Pendentes",
      "Sem retorno no prazo",
      "Guias por lote",
      "Envio → recebimento",
      "Criação → envio",
      "Recebido"
    ]
  },
  {
    "href": "/faturamento/glosas",
    "menu": "Glosas e recursos",
    "titulo": "Glosas e recursos",
    "descricao": "Glosas por convênio, procedimento, motivo e categoria TISS, recorrências, recursos e valores revertidos.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Glosas e recursos",
    "paineis": [
      {
        "titulo": "Glosas por",
        "subtitulo": null
      },
      {
        "titulo": "Taxa de glosa por",
        "subtitulo": "Glosado ÷ faturado do grupo."
      },
      {
        "titulo": "Glosas por competência",
        "subtitulo": "Mês do exame."
      },
      {
        "titulo": "Glosas por data de retorno",
        "subtitulo": "Mês em que a glosa foi registrada."
      },
      {
        "titulo": "Motivos recorrentes",
        "subtitulo": "Códigos que aparecem em 3 ou mais dos últimos 12 meses."
      },
      {
        "titulo": "Evolução mensal e aumento anormal",
        "subtitulo": "12 meses. Meses acima de 1,5× a média dos 3 anteriores ficam destacados abaixo."
      },
      {
        "titulo": "Retornos TISS importados: apresentado × glosado",
        "subtitulo": "Dados parciais: o retorno só foi importado no Clinux em alguns meses."
      }
    ],
    "kpis": [
      "Valor inicialmente glosado",
      "Percentual de glosa inicial",
      "Guias glosadas",
      "Glosas definitivas",
      "Glosas com recurso",
      "Valor recorrido",
      "Valor revertido (recebido)",
      "Em análise"
    ]
  },
  {
    "href": "/faturamento/guias",
    "menu": "Guias e autorizações",
    "titulo": "Guias e autorizações",
    "descricao": "Guias autorizadas, pendentes, negadas, vencidas e canceladas, tempo de autorização e vencimentos próximos.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Guias e autorizações",
    "paineis": [
      {
        "titulo": "Evolução mensal dos status",
        "subtitulo": "Guias por mês do exame (12 meses)."
      },
      {
        "titulo": "Guias por",
        "subtitulo": null
      },
      {
        "titulo": "Principais motivos de negativa",
        "subtitulo": "Motivo da glosa de autorização ou da pendência."
      },
      {
        "titulo": "Guias próximas do vencimento",
        "subtitulo": "Exames dos próximos 30 dias com a autorização vencendo antes ou até 7 dias depois."
      }
    ],
    "kpis": [
      "Total de guias",
      "Autorizadas",
      "Pendentes",
      "Negadas",
      "Vencidas",
      "Canceladas",
      "Com divergência",
      "Tempo médio de autorização"
    ]
  },
  {
    "href": "/faturamento/demonstrativos",
    "menu": "Demonstrativos de retorno",
    "titulo": "Demonstrativos de retorno",
    "descricao": "Apresentado × processado × liberado × glosado nos retornos TISS importados, divergências e guias sem retorno.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Demonstrativos de retorno",
    "paineis": [
      {
        "titulo": "Evolução dos valores liberados",
        "subtitulo": "Por mês do retorno."
      },
      {
        "titulo": "Evolução das diferenças",
        "subtitulo": "Apresentado − liberado por mês do retorno."
      },
      {
        "titulo": "Demonstrativos por convênio",
        "subtitulo": null
      },
      {
        "titulo": "Consulta de demonstrativos",
        "subtitulo": "Clique num demonstrativo para ver os itens."
      }
    ],
    "kpis": [
      "Demonstrativos",
      "Valor apresentado",
      "Valor liberado",
      "Valor glosado",
      "Apresentado − liberado",
      "Com divergências",
      "Guias sem retorno identificado",
      "Envio → retorno"
    ]
  },
  {
    "href": "/faturamento/produtividade",
    "menu": "Produtividade do faturamento",
    "titulo": "Produtividade do faturamento",
    "descricao": "Faturas e guias por dia, prazo exame → fatura, rejeições, retrabalho e faturamento por colaborador.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Produtividade do faturamento",
    "paineis": [
      {
        "titulo": "Faturamento por dia",
        "subtitulo": "Pela emissão das faturas."
      },
      {
        "titulo": "Faturamento por mês",
        "subtitulo": null
      },
      {
        "titulo": "Valor faturado por competência",
        "subtitulo": null
      },
      {
        "titulo": "Dias entre o exame e a fatura",
        "subtitulo": "Quantidade de exames por número de dias (120 = 120 ou mais)."
      },
      {
        "titulo": "Rejeições por mês",
        "subtitulo": "Glosas registradas (data da glosa)."
      },
      {
        "titulo": "Por colaborador",
        "subtitulo": "Quem emitiu as faturas (campo responsável do título)."
      }
    ],
    "kpis": [
      "Faturas (lotes) enviadas",
      "Guias faturadas",
      "Valor faturado",
      "Tempo exame → fatura",
      "Rejeições (glosas)",
      "Retrabalho"
    ]
  },
  {
    "href": "/faturamento/auditoria",
    "menu": "Auditoria do faturamento",
    "titulo": "Auditoria automática do faturamento",
    "descricao": "Possíveis inconsistências: sem faturamento, duplicidades, datas, valores, convênio, lotes e demonstrativos.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Auditoria do faturamento",
    "paineis": [
      {
        "titulo": "Evolução das inconsistências",
        "subtitulo": "Ocorrências por mês do exame (6 meses) nas verificações de exame."
      },
      {
        "titulo": "Verificações",
        "subtitulo": "Ordenadas por gravidade e impacto. Clique para ver as ocorrências (até 200 por verificação)."
      }
    ],
    "kpis": [
      "Impacto financeiro estimado"
    ]
  },
  {
    "href": "/plano-acao/faturamento",
    "menu": "Plano de ação",
    "titulo": "Plano de ação",
    "descricao": "Ações do faturamento e o efeito no prazo até a fatura, glosa e valor faturado, antes × depois.",
    "permissao": "FATURAMENTO",
    "area": "analiticos",
    "caminho": "Analíticos › Faturamento › Plano de ação",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/financeiro",
    "menu": "Visão geral financeira",
    "titulo": "Visão geral financeira",
    "descricao": "Saldos inicial e final, saldo por conta e banco, fluxo de caixa, resultado do período, projeção e capital de giro.",
    "permissao": "FINANCEIRO",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Visão geral financeira",
    "paineis": [
      {
        "titulo": "Fluxo de caixa",
        "subtitulo": "Entradas e saídas realizadas (cheias) e previstas pelo vencimento (claras), com o saldo acumulado das contas. Sem transferências entre contas."
      },
      {
        "titulo": "Saldo por conta e por banco",
        "subtitulo": "Saldo inicial e final do período, entradas, saídas e transferências entre contas."
      },
      {
        "titulo": "Dia do mês dos vencimentos",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Saldo inicial",
      "Aplicações financeiras",
      "Entradas realizadas",
      "Saídas realizadas",
      "Obrigações vencidas",
      "Valores a receber vencidos",
      "Produção realizada",
      "Receita líquida",
      "Total de custos",
      "Total de despesas",
      "Resultado financeiro",
      "Necessidade de capital de giro",
      "Saldo disponível hoje"
    ]
  },
  {
    "href": "/financeiro/fluxo",
    "menu": "Fluxo de caixa",
    "titulo": "Fluxo de caixa",
    "descricao": "Diário a anual, operacional × investimentos × financiamentos, projeção de 7 dias a 12 meses, cenários, simulações e alerta de caixa.",
    "permissao": "FINANCEIRO",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Fluxo de caixa",
    "paineis": [
      {
        "titulo": "Saldo por conta bancária",
        "subtitulo": "Saldo no início e no fim do período, entradas, saídas e transferências."
      },
      {
        "titulo": "Saldo projetado por cenário",
        "subtitulo": "Títulos já lançados + estimativa do que ainda não foi lançado (média mensal operacional). Linha tracejada: saldo mínimo."
      },
      {
        "titulo": "Comparação dos cenários",
        "subtitulo": "Saldo projetado no fim de cada horizonte. Realista: premissas atuais · otimista: entradas +5%, despesas −3%, 80% dos vencidos recuperados · pessimista: entradas −10%, despesas +5%, convênios 30 dias atrasados, 20% recuperados."
      },
      {
        "titulo": "Previsto no início do mês × realizado",
        "subtitulo": "Últimos 12 meses completos."
      },
      {
        "titulo": "Simulação",
        "subtitulo": "Ajuste as premissas e veja o efeito no saldo projetado e no alerta de caixa."
      }
    ],
    "kpis": [
      "Saldo inicial",
      "Entradas realizadas",
      "Saídas realizadas",
      "Confiabilidade da previsão de saídas",
      "Confiabilidade da previsão de entradas",
      "Base da estimativa"
    ]
  },
  {
    "href": "/financeiro/receber",
    "menu": "Contas a receber",
    "titulo": "Contas a receber",
    "descricao": "Recebíveis por convênio e particular, envelhecimento, inadimplência, DSO e prazo de recebimento.",
    "permissao": "FINANCEIRO",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Contas a receber",
    "paineis": [
      {
        "titulo": "Envelhecimento dos recebíveis",
        "subtitulo": "Valores em aberto por faixa de vencimento, hoje."
      },
      {
        "titulo": "Envelhecimento por convênio",
        "subtitulo": "Faturas e lançamentos em aberto por cliente (particulares ficam fora)."
      },
      {
        "titulo": "Evolução mensal dos atrasos",
        "subtitulo": "Valor vencido e não recebido no fim de cada mês (vencidos há até 1 ano)."
      },
      {
        "titulo": "Atraso médio por convênio",
        "subtitulo": "Dias depois do vencimento, ponderados pelo valor recebido no período."
      },
      {
        "titulo": "Dia do mês dos vencimentos",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Total de títulos a receber",
      "A receber de convênios",
      "A receber de particulares",
      "Outros a receber",
      "DSO (prazo médio de recebíveis)",
      "Previsão de recebimentos",
      "Em conciliação",
      "Recebido no período",
      "Recebido dentro do prazo",
      "Prazo médio de recebimento",
      "Recuperação de inadimplência",
      "Recebimentos antecipados",
      "Parcialmente recebidos",
      "Baixados por perda",
      "Negociação e cobrança"
    ]
  },
  {
    "href": "/financeiro/pagar",
    "menu": "Contas a pagar",
    "titulo": "Contas a pagar",
    "descricao": "Obrigações dos próximos dias, fornecedores, categorias, centros de custo, juros, descontos e prazos.",
    "permissao": "FINANCEIRO",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Contas a pagar",
    "paineis": [
      {
        "titulo": "Obrigações dos próximos dias",
        "subtitulo": null
      },
      {
        "titulo": "Por fornecedor",
        "subtitulo": "Porcentagem sobre o total."
      },
      {
        "titulo": "Por categoria",
        "subtitulo": "Grupo do plano de contas."
      },
      {
        "titulo": "Por conta",
        "subtitulo": "Conta do plano de contas."
      },
      {
        "titulo": "Por centro de custo",
        "subtitulo": "Com o rateio do título, quando houver."
      },
      {
        "titulo": "Por forma de pagamento",
        "subtitulo": "Forma registrada na baixa da parcela."
      },
      {
        "titulo": "Dia do mês dos vencimentos",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Total a pagar",
      "Total vencido",
      "Total a vencer",
      "Total pago no período",
      "Pagamentos antecipados",
      "Pagamentos com atraso",
      "Juros e multas pagos",
      "Descontos obtidos",
      "Prazo médio de pagamento",
      "Despesas recorrentes",
      "Despesas extraordinárias",
      "Concentração em fornecedores"
    ]
  },
  {
    "href": "/financeiro/exames",
    "menu": "Exames e auditoria",
    "titulo": "Exames e auditoria",
    "descricao": "Ticket médio por modalidade e exames com valor muito acima ou abaixo do normal, com paciente e atendimento para auditoria.",
    "permissao": "FINANCEIRO",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Exames e auditoria",
    "paineis": [
      {
        "titulo": "Dia do mês dos vencimentos",
        "subtitulo": null
      },
      {
        "titulo": "Ticket médio por modalidade",
        "subtitulo": null
      },
      {
        "titulo": "Exames com valor fora do padrão",
        "subtitulo": "Cada exame é comparado com os exames do mesmo procedimento no mesmo convênio no período. Abra a auditoria pelo atendimento."
      }
    ],
    "kpis": [
      "Valor dos exames",
      "Valor médio por exame",
      "Exames fora do padrão",
      "Diferença para o normal"
    ]
  },
  {
    "href": "/dre",
    "menu": "DRE",
    "titulo": "DRE — Demonstração do Resultado",
    "descricao": "DRE por competência no padrão CPC: mensal, trimestral, anual, acumulada, análise vertical e horizontal, até o lançamento.",
    "permissao": "DRE",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › DRE",
    "paineis": [
      {
        "titulo": "Demonstração do Resultado do Exercício",
        "subtitulo": "Clique num grupo para ver as linhas e as contas; clique numa conta para ver os lançamentos de origem."
      },
      {
        "titulo": "Evolução em 12 meses",
        "subtitulo": "Receitas, lucro bruto, EBITDA e lucro líquido (linhas); custos e despesas (barras)."
      },
      {
        "titulo": "Contas que mais impactaram o resultado",
        "subtitulo": null
      },
      {
        "titulo": "Histórico de alterações",
        "subtitulo": "Associações e rateios usados ao longo do tempo."
      },
      {
        "titulo": "Associação das contas à DRE",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Receita operacional líquida",
      "Margem bruta",
      "Margem operacional",
      "Margem EBITDA",
      "Custos e despesas sobre a receita"
    ]
  },
  {
    "href": "/repasse",
    "menu": "Produtividade e repasse médico",
    "titulo": "Produtividade e repasse médico",
    "descricao": "Exames de cada médico executor por modalidade e por convênio, repasse já calculado pelo Clinux e previsão do que ainda falta calcular.",
    "permissao": "REPASSE",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Produtividade e repasse médico",
    "paineis": [
      {
        "titulo": "Repasse calculado por mês",
        "subtitulo": "12 meses até o fim do período, com os filtros aplicados. O mês corrente ainda não está todo calculado."
      },
      {
        "titulo": "Exames por convênio",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Exames realizados",
      "Repasse calculado",
      "Previsão (a calcular)",
      "Total estimado a receber",
      "Vales (Débitos do Médico)",
      "Líquido estimado"
    ]
  },
  {
    "href": "/plano-acao/financeiro",
    "menu": "Plano de ação",
    "titulo": "Plano de ação",
    "descricao": "Ações do financeiro e o efeito no recebimento no prazo, prazo de recebimento, pagamentos em atraso e perdas.",
    "permissao": "FINANCEIRO",
    "area": "analiticos",
    "caminho": "Analíticos › Financeiro › Plano de ação",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/diretoria",
    "menu": "Diretoria",
    "titulo": "Dashboard da Diretoria",
    "descricao": "Receita, EBITDA, lucro, caixa, contas a receber e a pagar, faturamento, glosas e rankings executivos.",
    "permissao": "DIRETORIA",
    "area": "analiticos",
    "caminho": "Analíticos › Direção › Diretoria",
    "paineis": [
      {
        "titulo": "DRE comparativo",
        "subtitulo": null
      },
      {
        "titulo": "Receita, despesas, EBITDA e lucro",
        "subtitulo": "Últimos 13 meses."
      },
      {
        "titulo": "Produção × faturamento × recebimento",
        "subtitulo": "Produção pela data do exame, faturamento pela data de envio, recebimento pelo caixa."
      },
      {
        "titulo": "Evolução do endividamento",
        "subtitulo": null
      },
      {
        "titulo": "Convênios com maior faturamento",
        "subtitulo": "Produção dos exames."
      },
      {
        "titulo": "Convênios mais rentáveis",
        "subtitulo": "Produção − repasse médico − glosas."
      },
      {
        "titulo": "Convênios com maior inadimplência",
        "subtitulo": "Títulos a receber vencidos (até 1 ano), hoje."
      },
      {
        "titulo": "Convênios com mais glosas",
        "subtitulo": "Valor glosado dos exames."
      },
      {
        "titulo": "Modalidades mais rentáveis",
        "subtitulo": "Produção − repasse − despesas do centro de custo da modalidade."
      },
      {
        "titulo": "Procedimentos mais rentáveis",
        "subtitulo": "Produção − repasse médico."
      },
      {
        "titulo": "Maiores despesas",
        "subtitulo": "Por conta do plano de contas (sem empréstimos e investimentos)."
      },
      {
        "titulo": "Maiores fornecedores",
        "subtitulo": "Despesas pagas por fornecedor."
      },
      {
        "titulo": "Principais causas de perdas",
        "subtitulo": "Exames perdidos, glosas, títulos baixados com perda e cancelamentos."
      }
    ],
    "kpis": [
      "Crescimento da receita",
      "Crescimento das despesas",
      "Meta e orçamento",
      "Saldo disponível",
      "Saldo consolidado dos bancos",
      "A receber",
      "A pagar",
      "Endividamento",
      "Exames realizados",
      "Ticket médio por exame",
      "Custo médio por exame",
      "Produção ainda não faturada",
      "Glosas",
      "Glosas recuperadas"
    ]
  },
  {
    "href": "/laudos",
    "menu": "Laudos",
    "titulo": "Laudos",
    "descricao": "Médicos que mais laudam, tempo de laudo, atrasos, revisões e retificações.",
    "permissao": "DIRECAO",
    "area": "analiticos",
    "caminho": "Analíticos › Direção › Laudos",
    "paineis": [
      {
        "titulo": "Pódio: quem mais lauda",
        "subtitulo": "Mais laudos finalizados no período."
      },
      {
        "titulo": "Pódio: quem lauda mais rápido",
        "subtitulo": null
      },
      {
        "titulo": "Pódio: melhor desempenho",
        "subtitulo": "Muitos laudos no prazo e sem revisão ou retificação: a nota é o acerto “garantido” pelo volume."
      },
      {
        "titulo": "Laudos por dia do exame",
        "subtitulo": "Barras: finalizados e ainda não finalizados · Linha: % depois do prazo. Clique em um dia para filtrar."
      },
      {
        "titulo": "Médicos",
        "subtitulo": "Laudos do médico (exame) — revisões, retificações e reconvocações vão para o médico do exame original."
      },
      {
        "titulo": "Revisões de laudo por médico",
        "subtitulo": "Pedidos de revisão do laudo."
      },
      {
        "titulo": "Retificações de laudo por médico",
        "subtitulo": "Laudos que precisaram ser corrigidos."
      },
      {
        "titulo": "Reconvocações por médico",
        "subtitulo": "Pacientes chamados de volta (exame lançado no convênio de reconvocação), contados para o médico do exame original."
      },
      {
        "titulo": "Reconvocações por modalidade",
        "subtitulo": "Em quais modalidades os pacientes mais voltam."
      },
      {
        "titulo": "Modalidades",
        "subtitulo": null
      },
      {
        "titulo": "Convênios",
        "subtitulo": null
      },
      {
        "titulo": "Exames em detalhe",
        "subtitulo": "Respeita os filtros ativos. Clique nos cards do topo para abrir a lista de cada um."
      }
    ],
    "kpis": [
      "Laudos finalizados",
      "Ainda não finalizados",
      "Tempo típico de laudo",
      "Entregues no prazo",
      "Revisões de laudo",
      "Retificações de laudo",
      "Reconvocações"
    ]
  },
  {
    "href": "/maquinas",
    "menu": "Máquinas e agenda",
    "titulo": "Máquinas e agenda",
    "descricao": "Atraso da agenda por modalidade e sala, pacientes atendidos fora de ordem, máquina parada e ocupação.",
    "permissao": "DIRECAO",
    "area": "analiticos",
    "caminho": "Analíticos › Direção › Máquinas e agenda",
    "paineis": [
      {
        "titulo": "Por sala (máquina)",
        "subtitulo": "Clique numa sala para filtrar a tela. Aparelhos = exames que costumam acontecer ao mesmo tempo na sala (detectado pelos horários)."
      },
      {
        "titulo": "Atraso ao longo do dia",
        "subtitulo": "Pela hora agendada. Mostra se o atraso acumula durante o dia."
      },
      {
        "titulo": "Onde o paciente passa o tempo",
        "subtitulo": "Tempo típico (mediana) de cada etapa."
      },
      {
        "titulo": "Pacientes atendidos fora de ordem",
        "subtitulo": "Paciente agendado depois entrou na sala antes. Sem justificativa = quem foi passado para trás já estava pronto (com ficha). Em sala com vários aparelhos, compara dentro do mesmo médico."
      },
      {
        "titulo": "Máquina parada",
        "subtitulo": null
      },
      {
        "titulo": "Maiores paradas",
        "subtitulo": "As mais longas do período."
      },
      {
        "titulo": "Duração do exame × vaga da agenda",
        "subtitulo": "Por procedimento (os 15 mais feitos). Se o exame costuma durar mais que a vaga, a agenda atrasa sozinha."
      }
    ],
    "kpis": [
      "Exames realizados",
      "Atraso típico da agenda",
      "Fora de ordem sem justificativa",
      "Ocupação das máquinas",
      "Parada com paciente esperando"
    ]
  },
  {
    "href": "/plano-acao/direcao",
    "menu": "Plano de ação",
    "titulo": "Plano de ação",
    "descricao": "Ações da direção e o efeito nos laudos: tempo de laudo, % no prazo, revisões e reconvocações, antes × depois.",
    "permissao": "DIRECAO",
    "area": "analiticos",
    "caminho": "Analíticos › Direção › Plano de ação",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/central-acoes",
    "menu": "Central de ações",
    "titulo": "Central de ações",
    "descricao": "Todos os planos de ação do sistema, de todos os setores: situação, prazos vencidos, responsáveis e andamento.",
    "permissao": "CENTRAL_ACOES",
    "area": "analiticos",
    "caminho": "Analíticos › Direção › Central de ações",
    "paineis": [
      {
        "titulo": "Ações",
        "subtitulo": "Prazo vencido primeiro, depois as abertas pelo prazo mais próximo. Clique numa ação para ver os detalhes e o andamento."
      }
    ],
    "kpis": [
      "Ações",
      "Em aberto",
      "Prazo vencido",
      "Concluídas",
      "Sem movimentação"
    ]
  },
  {
    "href": "/equipamentos",
    "menu": "Equipamentos",
    "titulo": "Equipamentos",
    "descricao": "Cadastro com pictograma e situação (OK, manutenção ou falha), dados do aparelho e teste DICOM (ping e C-ECHO).",
    "permissao": "EQUIPAMENTOS",
    "area": "analiticos",
    "caminho": "Analíticos › Equipamentos › Equipamentos",
    "paineis": [],
    "kpis": [
      "Documentos",
      "Espaço usado",
      "Vencem em 30 dias",
      "Vencidos"
    ]
  },
  {
    "href": "/equipamentos/chamados",
    "menu": "Falhas e chamados",
    "titulo": "Falhas e chamados",
    "descricao": "Registro de falhas e manutenções com OS, empresa e tempo parado; a IA lê o documento da OS e preenche os campos.",
    "permissao": "EQUIPAMENTOS",
    "area": "analiticos",
    "caminho": "Analíticos › Equipamentos › Falhas e chamados",
    "paineis": [],
    "kpis": [
      "Chamados no período",
      "Abertos agora",
      "Tempo parado",
      "Custo dos chamados",
      "Documentos",
      "Espaço usado",
      "Vencem em 30 dias",
      "Vencidos"
    ]
  },
  {
    "href": "/equipamentos/disponibilidade",
    "menu": "Disponibilidade",
    "titulo": "Disponibilidade dos equipamentos",
    "descricao": "Disponibilidade medida pelos chamados (sem chamado = 100%), tempo parado, MTBF, MTTR e custo por equipamento.",
    "permissao": "EQUIPAMENTOS",
    "area": "analiticos",
    "caminho": "Analíticos › Equipamentos › Disponibilidade",
    "paineis": [
      {
        "titulo": "Evolução diária",
        "subtitulo": "Disponibilidade média por dia (área) e quantos equipamentos tiveram parada no dia (barras)."
      },
      {
        "titulo": "Por equipamento",
        "subtitulo": "Do menos ao mais disponível. MTBF = tempo médio entre falhas; MTTR = tempo médio de reparo."
      }
    ],
    "kpis": [
      "Disponibilidade geral",
      "Equipamentos a 100%",
      "Tempo parado",
      "Chamados",
      "MTTR",
      "Custo"
    ]
  },
  {
    "href": "/equipamentos/documentos",
    "menu": "Documentos",
    "titulo": "Documentos dos equipamentos",
    "descricao": "Notas fiscais, contratos de manutenção, OS, manuais e certificados ligados aos equipamentos e chamados, com aviso de vencimento.",
    "permissao": "EQUIPAMENTOS",
    "area": "analiticos",
    "caminho": "Analíticos › Equipamentos › Documentos",
    "paineis": [],
    "kpis": [
      "Documentos",
      "Espaço usado",
      "Vencem em 30 dias",
      "Vencidos"
    ]
  },
  {
    "href": "/nps",
    "menu": "NPS e avaliações",
    "titulo": "NPS e avaliações",
    "descricao": "NPS das pesquisas da clínica, avaliações do Google e Forms: detratores, setores, comentários, tratativas e resposta às avaliações do Google.",
    "permissao": "NPS",
    "area": "analiticos",
    "caminho": "Analíticos › Experiência do paciente › NPS e avaliações",
    "paineis": [
      {
        "titulo": "Composição",
        "subtitulo": "Promotores, neutros e detratores de cada fonte no período."
      },
      {
        "titulo": "Evolução do NPS",
        "subtitulo": "Linhas: NPS (−100 a +100). Barras: quantidade de respostas e avaliações. Clique num período para ver os comentários."
      },
      {
        "titulo": "Ranking geral",
        "subtitulo": null
      },
      {
        "titulo": "NPS por setor",
        "subtitulo": "Pesquisa da clínica. Clique num setor para filtrar a tela; no ícone, para ler os comentários."
      },
      {
        "titulo": "Distribuição das notas",
        "subtitulo": null
      },
      {
        "titulo": "Estrelas no Google",
        "subtitulo": null
      },
      {
        "titulo": "Comentários dos pacientes",
        "subtitulo": null
      }
    ],
    "kpis": [
      "Promotores (nota 9–10)",
      "Detratores (nota 0–6)"
    ]
  },
  {
    "href": "/configuracao-analises",
    "menu": "Configurar analíticos",
    "titulo": "Configurar analíticos",
    "descricao": "Modalidades, médicos e convênios que entram em cada tela de análise.",
    "permissao": "DASHBOARD",
    "area": "analiticos",
    "caminho": "Analíticos › Configurar analíticos",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/temas",
    "menu": "Temas",
    "titulo": "Temas",
    "descricao": "Escolha o visual do sistema e a aparência clara ou escura.",
    "permissao": "PAINEIS",
    "area": "totem",
    "caminho": "Totem › Temas",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/informativos",
    "menu": "Informativos",
    "titulo": "Informativos",
    "descricao": "Cadastre, ordene e programe os avisos de texto dos painéis dos Temas 1 e 2.",
    "permissao": "PAINEIS",
    "area": "totem",
    "caminho": "Totem › Informativos",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/acesso-totem",
    "menu": "Acesso ao totem",
    "titulo": "Acesso ao totem",
    "descricao": "Cadastre colaboradores, cartões e PINs para liberar os terminais.",
    "permissao": "USUARIOS",
    "area": "totem",
    "caminho": "Totem › Acesso ao totem",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/configuracao-atrasos",
    "menu": "Atrasos",
    "titulo": "Atrasos",
    "descricao": "Defina a tolerância e o horário usado para destacar exames atrasados.",
    "permissao": "PAINEIS",
    "area": "totem",
    "caminho": "Totem › Atrasos",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/atencao",
    "menu": "Aviso de atenção",
    "titulo": "Aviso de atenção",
    "descricao": "Configure e reproduza o aviso sonoro da recepção.",
    "permissao": "ATENCAO",
    "area": "totem",
    "caminho": "Totem › Aviso de atenção",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/configuracao",
    "menu": "Voz e áudio",
    "titulo": "Voz e áudio",
    "descricao": "Escolha vozes, velocidade, volume e regras automáticas.",
    "permissao": "VOZ",
    "area": "totem",
    "caminho": "Totem › Voz e áudio",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/dic",
    "menu": "Dicionário",
    "titulo": "Dicionário",
    "descricao": "Ajuste a pronúncia de nomes e termos usados nas chamadas.",
    "permissao": "DICIONARIO",
    "area": "totem",
    "caminho": "Totem › Dicionário",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/guiche",
    "menu": "Guichês",
    "titulo": "Guichês",
    "descricao": "Cadastre e organize os pontos de atendimento.",
    "permissao": "GUICHES",
    "area": "totem",
    "caminho": "Totem › Guichês",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/recepcao",
    "menu": "Recepções",
    "titulo": "Recepções",
    "descricao": "Associe modalidades às recepções e localizações.",
    "permissao": "RECEPCOES",
    "area": "totem",
    "caminho": "Totem › Recepções",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/setup-painel",
    "menu": "Painéis",
    "titulo": "Painéis",
    "descricao": "Distribua serviços e modalidades entre os painéis.",
    "permissao": "PAINEIS",
    "area": "totem",
    "caminho": "Totem › Painéis",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/status",
    "menu": "Status",
    "titulo": "Status e consumo",
    "descricao": "Acompanhe a voz ativa, uso diário e histórico.",
    "permissao": "STATUS",
    "area": "totem",
    "caminho": "Totem › Status",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/monitoramento",
    "menu": "Monitoramento",
    "titulo": "Monitoramento",
    "descricao": "Acompanhe o tempo de resposta, as conexões e as filas do sistema.",
    "permissao": "LOGS",
    "area": "totem",
    "caminho": "Totem › Monitoramento",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/logs",
    "menu": "Logs",
    "titulo": "Logs do sistema",
    "descricao": "Consulte a jornada do totem e ações administrativas.",
    "permissao": "LOGS",
    "area": "totem",
    "caminho": "Totem › Logs",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/usuarios",
    "menu": "Usuários",
    "titulo": "Usuários",
    "descricao": "Cadastre e gerencie o acesso administrativo.",
    "permissao": "USUARIOS",
    "area": "sistema",
    "caminho": "Menu lateral › Usuários",
    "paineis": [],
    "kpis": []
  },
  {
    "href": "/alterar-senha",
    "menu": "Minha senha",
    "titulo": "Minha senha",
    "descricao": "Troque com segurança a senha da sua conta.",
    "permissao": null,
    "area": "sistema",
    "caminho": "Menu lateral › Minha senha",
    "paineis": [],
    "kpis": []
  }
]
