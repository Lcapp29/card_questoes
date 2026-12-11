export interface MatrizDisciplinaConfig {
  disciplina: string;
  /** Quantidade oficial de questões na prova completa da PRF (120 itens) */
  questoesProva: number;
  /** Peso percentual oficial sobre os 120 itens */
  pesoPercentual: number;
  /** Estrutura preparada para ponderação granular por tópicos no futuro */
  pesosTopicos?: Record<string, number>;
}

export const TOTAL_QUESTOES_PROVA_PRF = 120;

export const SIMULADO_SIZES = [
  { value: 20, label: '20 questões', subtitle: 'Sprint rápido' },
  { value: 40, label: '40 questões', subtitle: 'Padrão recomendado' },
  { value: 60, label: '60 questões', subtitle: 'Meia prova' },
  { value: 120, label: '120 questões - Prova Completa', subtitle: 'Simulado integral PRF' },
] as const;

export const DEFAULT_SIMULADO_SIZE = 40;

/**
 * Matriz oficial de pesos do Concurso PRF (total: 120 questões = 100%).
 * Os nomes das disciplinas correspondem exatamente aos cadastrados no banco JSON.
 */
export const MATRIZ_SIMULADO_PRF: MatrizDisciplinaConfig[] = [
  {
    disciplina: 'LEGISLAÇÃO DE TRÂNSITO',
    questoesProva: 30,
    pesoPercentual: 25.0,
  },
  {
    disciplina: 'LÍNGUA PORTUGUESA',
    questoesProva: 18,
    pesoPercentual: 15.0,
  },
  {
    disciplina: 'RACIOCÍNIO LÓGICO-MATEMÁTICO',
    questoesProva: 8,
    pesoPercentual: 6.67,
  },
  {
    disciplina: 'INFORMÁTICA',
    questoesProva: 6,
    pesoPercentual: 5.0,
  },
  {
    disciplina: 'FÍSICA',
    questoesProva: 6,
    pesoPercentual: 5.0,
  },
  {
    disciplina: 'LÍNGUA INGLESA',
    questoesProva: 5,
    pesoPercentual: 4.17,
  },
  {
    disciplina: 'ÉTICA E CIDADANIA',
    questoesProva: 4,
    pesoPercentual: 3.33,
  },
  {
    disciplina: 'GEOPOLÍTICA',
    questoesProva: 3,
    pesoPercentual: 2.5,
  },
  {
    disciplina: 'DIREITO CONSTITUCIONAL',
    questoesProva: 8,
    pesoPercentual: 6.67,
  },
  {
    disciplina: 'DIREITO ADMINISTRATIVO',
    questoesProva: 8,
    pesoPercentual: 6.67,
  },
  {
    disciplina: 'DIREITO PENAL',
    questoesProva: 8,
    pesoPercentual: 6.67,
  },
  {
    disciplina: 'DIREITO PROCESSUAL PENAL',
    questoesProva: 8,
    pesoPercentual: 6.67,
  },
  {
    disciplina: 'LEGISLAÇÃO ESPECIAL',
    questoesProva: 5,
    pesoPercentual: 4.17,
  },
  {
    disciplina: 'DIREITOS HUMANOS',
    questoesProva: 3,
    pesoPercentual: 2.5,
  },
];
