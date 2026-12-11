import { MATRIZ_SIMULADO_PRF, type MatrizDisciplinaConfig } from '../config/matrizSimulado';
import type { AnkiRating, Questao, SM2CardState } from '../types/questao';
import { getPrimaryDisciplina } from './questaoUtils';

export interface SimuladoQuotaDetail {
  disciplina: string;
  pesoOriginal: number;
  pesoNormalizado: number;
  estoqueDisponivel: number;
  cota: number;
  dueCount: number;
  newCount: number;
  earlyCount: number;
}

export interface SimuladoGenerationResult {
  questions: Questao[];
  requestedSize: number;
  actualSize: number;
  totalAvailableInMatrix: number;
  ignoredEmptyDisciplines: string[];
  quotas: SimuladoQuotaDetail[];
  sm2Summary: {
    due: number;
    newCards: number;
    early: number;
  };
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const RATING_SEVERITY: Record<AnkiRating, number> = {
  Errei: 0,
  Branco: 1,
  Difícil: 2,
  Ok: 3,
  Fácil: 4,
};

/**
 * Seleciona até `quota` questões de uma disciplina respeitando a fila SM-2:
 * 1. Questões Vencidas (Due), priorizando Errei / Branco / Difícil
 * 2. Questões Novas (sem histórico)
 * 3. Revisão Antecipada (menor nextReviewAt futuro)
 */
function selectQuestionsWithSM2(
  pool: Questao[],
  quota: number,
  sm2Map: Record<string, SM2CardState>,
  nowMs: number
): { selected: Questao[]; dueCount: number; newCount: number; earlyCount: number } {
  if (quota <= 0 || pool.length === 0) {
    return { selected: [], dueCount: 0, newCount: 0, earlyCount: 0 };
  }

  const due: Array<{ q: Questao; state: SM2CardState }> = [];
  const unseen: Questao[] = [];
  const early: Array<{ q: Questao; state: SM2CardState }> = [];

  for (const q of pool) {
    const state = sm2Map[q.id];
    if (!state) {
      unseen.push(q);
    } else if (state.nextReviewAt <= nowMs) {
      due.push({ q, state });
    } else {
      early.push({ q, state });
    }
  }

  // 1. Vencidas: mais difíceis/erradas primeiro, depois menor easeFactor e mais vencidas
  due.sort((a, b) => {
    const sevA = RATING_SEVERITY[a.state.lastRating] ?? 3;
    const sevB = RATING_SEVERITY[b.state.lastRating] ?? 3;
    if (sevA !== sevB) return sevA - sevB;
    if (a.state.easeFactor !== b.state.easeFactor) {
      return a.state.easeFactor - b.state.easeFactor;
    }
    return a.state.nextReviewAt - b.state.nextReviewAt;
  });

  // 2. Novas: embaralhadas para variedade entre simulados
  const shuffledUnseen = fisherYatesShuffle(unseen);

  // 3. Antecipadas: próxima data de revisão mais próxima primeiro
  early.sort((a, b) => a.state.nextReviewAt - b.state.nextReviewAt);

  const selected: Questao[] = [];
  let dueCount = 0;
  let newCount = 0;
  let earlyCount = 0;

  for (const item of due) {
    if (selected.length >= quota) break;
    selected.push(item.q);
    dueCount++;
  }

  for (const q of shuffledUnseen) {
    if (selected.length >= quota) break;
    selected.push(q);
    newCount++;
  }

  for (const item of early) {
    if (selected.length >= quota) break;
    selected.push(item.q);
    earlyCount++;
  }

  return { selected, dueCount, newCount, earlyCount };
}

/**
 * Método do Maior Resto (Hamilton) com Normalização Dinâmica e Fallback de Estoque.
 * Garante que a soma final seja exatamente `targetTotal` (respeitando o limite do estoque).
 */
function allocateQuotasHamilton(
  configs: MatrizDisciplinaConfig[],
  stockByDisc: Map<string, number>,
  targetTotal: number
): Map<string, number> {
  const allocated = new Map<string, number>();
  configs.forEach((c) => allocated.set(c.disciplina, 0));

  let remaining = targetTotal;

  while (remaining > 0) {
    const unsaturated = configs.filter((c) => {
      const cap = stockByDisc.get(c.disciplina) || 0;
      const cur = allocated.get(c.disciplina) || 0;
      return cap > cur;
    });

    if (unsaturated.length === 0) break;

    const totalWeight = unsaturated.reduce((sum, c) => sum + c.questoesProva, 0);
    if (totalWeight <= 0) break;

    const tentative = unsaturated.map((c) => {
      const exact = (c.questoesProva / totalWeight) * remaining;
      const floorVal = Math.floor(exact);
      return {
        disciplina: c.disciplina,
        peso: c.questoesProva,
        floorVal,
        remainder: exact - floorVal,
        extra: 0,
      };
    });

    const floorSum = tentative.reduce((sum, item) => sum + item.floorVal, 0);
    let surplus = remaining - floorSum;

    // Distribui as sobras pelos maiores restos decimais (desempate por maior peso na prova)
    const sortedByRemainder = [...tentative].sort((a, b) => {
      if (Math.abs(b.remainder - a.remainder) > 1e-9) {
        return b.remainder - a.remainder;
      }
      if (b.peso !== a.peso) return b.peso - a.peso;
      return a.disciplina.localeCompare(b.disciplina, 'pt-BR');
    });

    for (let i = 0; i < sortedByRemainder.length && surplus > 0; i++) {
      sortedByRemainder[i].extra += 1;
      surplus--;
    }

    // Verifica se alguma disciplina ultrapassou o seu estoque disponível restante
    const saturatedThisRound = tentative.filter((item) => {
      const availableCap =
        (stockByDisc.get(item.disciplina) || 0) - (allocated.get(item.disciplina) || 0);
      return item.floorVal + item.extra > availableCap;
    });

    if (saturatedThisRound.length > 0) {
      // Trava apenas as disciplinas que bateram no teto do estoque e redistribui o resto na próxima iteração
      for (const sat of saturatedThisRound) {
        const availableCap =
          (stockByDisc.get(sat.disciplina) || 0) - (allocated.get(sat.disciplina) || 0);
        if (availableCap > 0) {
          allocated.set(
            sat.disciplina,
            (allocated.get(sat.disciplina) || 0) + availableCap
          );
          remaining -= availableCap;
        }
      }
    } else {
      // Nenhuma estourou o estoque: aplica todas as cotas e encerra
      for (const item of tentative) {
        const add = item.floorVal + item.extra;
        allocated.set(item.disciplina, (allocated.get(item.disciplina) || 0) + add);
      }
      remaining = 0;
    }
  }

  return allocated;
}

export interface GenerateSimuladoOptions {
  includeIneditas?: boolean;
  includeAntigas?: boolean;
  shuffleFinalQueue?: boolean;
  nowMs?: number;
}

/**
 * Gera um Simulado Ponderado PRF usando a matriz desacoplada, método de Hamilton,
 * normalização dinâmica para matérias sem estoque e priorização SM-2.
 */
export function generateWeightedSimulado(
  allQuestions: Questao[],
  requestedSize: number,
  sm2Map: Record<string, SM2CardState> = {},
  options: GenerateSimuladoOptions = {}
): SimuladoGenerationResult {
  const {
    includeIneditas = true,
    includeAntigas = true,
    shuffleFinalQueue = true,
    nowMs = Date.now(),
  } = options;

  // 1. Filtra por tipo de questão e garante unicidade por ID
  const seenIds = new Set<string>();
  const filteredPool: Questao[] = [];

  for (const q of allQuestions) {
    if (!q?.id || seenIds.has(q.id)) continue;
    const isInedita = (q.prova || '').toLowerCase().includes('inédita');
    if (includeIneditas && includeAntigas) {
      seenIds.add(q.id);
      filteredPool.push(q);
    } else if (includeIneditas && isInedita) {
      seenIds.add(q.id);
      filteredPool.push(q);
    } else if (includeAntigas && !isInedita) {
      seenIds.add(q.id);
      filteredPool.push(q);
    }
  }

  // 2. Agrupa estritamente pela disciplina predominante (índice 0)
  const poolByPrimaryDisc = new Map<string, Questao[]>();
  for (const q of filteredPool) {
    const primary = getPrimaryDisciplina(q).toUpperCase();
    if (!poolByPrimaryDisc.has(primary)) {
      poolByPrimaryDisc.set(primary, []);
    }
    poolByPrimaryDisc.get(primary)!.push(q);
  }

  // 3. Mapeia estoque da matriz e ignora disciplinas com 0 questões
  const activeConfigs: MatrizDisciplinaConfig[] = [];
  const ignoredEmptyDisciplines: string[] = [];
  const stockByDisc = new Map<string, number>();

  for (const cfg of MATRIZ_SIMULADO_PRF) {
    const pool = poolByPrimaryDisc.get(cfg.disciplina.toUpperCase()) || [];
    if (pool.length > 0) {
      activeConfigs.push(cfg);
      stockByDisc.set(cfg.disciplina, pool.length);
    } else {
      ignoredEmptyDisciplines.push(cfg.disciplina);
    }
  }

  const totalAvailableInMatrix = activeConfigs.reduce(
    (sum, cfg) => sum + (stockByDisc.get(cfg.disciplina) || 0),
    0
  );
  const activeWeightSum = activeConfigs.reduce((sum, cfg) => sum + cfg.questoesProva, 0);
  const actualSize = Math.min(requestedSize, totalAvailableInMatrix);

  // 4. Calcula cotas exatas via Hamilton + Fallback de estoque
  const allocatedMap = allocateQuotasHamilton(activeConfigs, stockByDisc, actualSize);

  // 5. Seleciona as questões de cada disciplina obedecendo a prioridade SM-2
  const selectedQuestions: Questao[] = [];
  const quotas: SimuladoQuotaDetail[] = [];
  let totalDue = 0;
  let totalNew = 0;
  let totalEarly = 0;

  for (const cfg of activeConfigs) {
    const quota = allocatedMap.get(cfg.disciplina) || 0;
    const pool = poolByPrimaryDisc.get(cfg.disciplina.toUpperCase()) || [];
    const { selected, dueCount, newCount, earlyCount } = selectQuestionsWithSM2(
      pool,
      quota,
      sm2Map,
      nowMs
    );

    selectedQuestions.push(...selected);
    totalDue += dueCount;
    totalNew += newCount;
    totalEarly += earlyCount;

    quotas.push({
      disciplina: cfg.disciplina,
      pesoOriginal: cfg.pesoPercentual,
      pesoNormalizado:
        activeWeightSum > 0
          ? Number(((cfg.questoesProva / activeWeightSum) * 100).toFixed(2))
          : 0,
      estoqueDisponivel: pool.length,
      cota: quota,
      dueCount,
      newCount,
      earlyCount,
    });
  }

  const finalQueue = shuffleFinalQueue
    ? fisherYatesShuffle(selectedQuestions)
    : selectedQuestions;

  return {
    questions: finalQueue,
    requestedSize,
    actualSize: finalQueue.length,
    totalAvailableInMatrix,
    ignoredEmptyDisciplines,
    quotas: quotas.sort((a, b) => b.cota - a.cota || b.pesoNormalizado - a.pesoNormalizado),
    sm2Summary: {
      due: totalDue,
      newCards: totalNew,
      early: totalEarly,
    },
  };
}
