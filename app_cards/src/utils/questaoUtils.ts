import type { Questao, QuestaoRaw } from '../types/questao';

/**
 * Extrai de forma defensiva o array de disciplinas da questão,
 * suportando tanto `disciplinas: string[]` quanto o legado `disciplina: string`.
 */
export function getQuestionDisciplinas(q: Partial<QuestaoRaw> | null | undefined): string[] {
  if (!q) return [];
  const rawList: string[] = [];

  if (Array.isArray(q.disciplinas)) {
    q.disciplinas.forEach((d) => {
      if (typeof d === 'string' && d.trim()) {
        rawList.push(d.trim());
      }
    });
  }

  if (rawList.length === 0 && typeof q.disciplina === 'string' && q.disciplina.trim()) {
    rawList.push(q.disciplina.trim());
  }

  return Array.from(new Set(rawList));
}

/**
 * Retorna a disciplina predominante (índice 0) da questão.
 */
export function getPrimaryDisciplina(q: Partial<QuestaoRaw> | null | undefined): string {
  const list = getQuestionDisciplinas(q);
  return list[0] || 'PRF';
}

/**
 * Extrai de forma defensiva o array de tópicos do edital,
 * suportando tanto `topicos_edital: string[]` quanto o legado `topico_edital: string`.
 */
export function getQuestionTopicos(q: Partial<QuestaoRaw> | null | undefined): string[] {
  if (!q) return [];
  const rawList: string[] = [];

  if (Array.isArray(q.topicos_edital)) {
    q.topicos_edital.forEach((t) => {
      if (typeof t === 'string' && t.trim()) {
        rawList.push(t.trim());
      }
    });
  }

  if (rawList.length === 0 && typeof q.topico_edital === 'string' && q.topico_edital.trim()) {
    rawList.push(q.topico_edital.trim());
  }

  return Array.from(new Set(rawList));
}

/**
 * Normaliza uma questão bruta para o formato padronizado com `disciplinas` e `topicos_edital` como arrays.
 */
export function normalizeQuestao(q: QuestaoRaw): Questao {
  const disciplinas = getQuestionDisciplinas(q);
  const topicos_edital = getQuestionTopicos(q);
  return {
    ...q,
    disciplinas,
    topicos_edital,
    disciplina: disciplinas[0] || q.disciplina || 'PRF',
    topico_edital: topicos_edital[0] || q.topico_edital || '',
  };
}

/**
 * Normaliza uma lista de questões (suportando Array direto ou objeto `{ questoes: [...] }`).
 */
export function normalizeQuestionsDataset(data: unknown): Questao[] {
  let rawArray: QuestaoRaw[] = [];
  if (Array.isArray(data)) {
    rawArray = data as QuestaoRaw[];
  } else if (
    data &&
    typeof data === 'object' &&
    'questoes' in data &&
    Array.isArray((data as { questoes?: unknown }).questoes)
  ) {
    rawArray = (data as { questoes: QuestaoRaw[] }).questoes;
  }

  return rawArray.map(normalizeQuestao);
}

/**
 * Verifica se um `topico_edital` pertence especificamente a uma determinada disciplina.
 * Ex: "DIREITO PENAL - Teoria do Crime" pertence a "DIREITO PENAL".
 * Caso o tópico não possua prefixo de disciplina conhecido na questão, associa à disciplina principal (índice 0).
 */
export function topicBelongsToDiscipline(
  rawTopic: string,
  targetDisc: string,
  questionDisciplinas: string[]
): boolean {
  const normalizedTarget = targetDisc.trim().toUpperCase();
  const upperTopic = rawTopic.trim().toUpperCase();

  if (upperTopic.startsWith(normalizedTarget + ' - ')) {
    return true;
  }

  // Verifica se o tópico possui prefixo de OUTRA disciplina da questão
  const hasOtherKnownPrefix = questionDisciplinas.some((d) => {
    const upperD = d.trim().toUpperCase();
    return upperD !== normalizedTarget && upperTopic.startsWith(upperD + ' - ');
  });

  if (hasOtherKnownPrefix) {
    return false;
  }

  // Fallback para tópicos sem prefixo padrão: vincula à disciplina predominante (índice 0)
  return (questionDisciplinas[0] || '').trim().toUpperCase() === normalizedTarget;
}

/**
 * Remove o prefixo da disciplina do nome do tópico para exibição limpa.
 * Aceita uma disciplina única (string) ou um array de disciplinas.
 */
export function formatTopicDisplay(
  topico: string | null | undefined,
  disciplinas?: string | string[] | null
): string {
  if (!topico) return '';
  const trimmed = topico.trim();

  const discList = Array.isArray(disciplinas)
    ? disciplinas
    : typeof disciplinas === 'string' && disciplinas
      ? [disciplinas]
      : [];

  for (const d of discList) {
    if (d && trimmed.toUpperCase().startsWith(d.trim().toUpperCase() + ' - ')) {
      return trimmed.substring(d.trim().length + 3).trim();
    }
  }

  const parts = trimmed.split(' - ');
  if (parts.length > 1) {
    return parts.slice(1).join(' - ').trim();
  }
  return trimmed;
}
