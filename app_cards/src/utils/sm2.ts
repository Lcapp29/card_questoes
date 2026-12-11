import type { AnkiRating, ProgressRecord, SM2CardState } from '../types/questao';

const DAY_MS = 24 * 60 * 60 * 1000;
const SHORT_TERM_ERROR_MS = 10 * 60 * 1000; // 10 minutos
const SHORT_TERM_BLANK_MS = 6 * 60 * 60 * 1000; // 6 horas (curto prazo)
const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;

const SM2_STORAGE_PREFIX = 'prf_sm2_state_';

/**
 * Calcula o próximo estado SM-2 de um card após uma avaliação.
 * Suporta os ratings: 'Errei', 'Branco' (revisão de curto prazo), 'Difícil', 'Ok', 'Fácil'.
 */
export function calculateNextSM2State(
  prev: SM2CardState | undefined,
  questionId: string,
  rating: AnkiRating,
  reviewTimestampMs: number = Date.now()
): SM2CardState {
  const baseEase = prev?.easeFactor ?? DEFAULT_EASE;
  const prevReps = prev?.repetitions ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;
  const prevLapses = prev?.lapses ?? 0;

  if (rating === 'Errei') {
    return {
      questionId,
      repetitions: 0,
      intervalDays: 0,
      easeFactor: Math.max(MIN_EASE, Number((baseEase - 0.2).toFixed(2))),
      nextReviewAt: reviewTimestampMs + SHORT_TERM_ERROR_MS,
      lastReviewedAt: reviewTimestampMs,
      lastRating: 'Errei',
      lapses: prevLapses + 1,
    };
  }

  if (rating === 'Branco') {
    // Deixar em Branco: revisão de curto prazo (6h), mantendo histórico sem penalizar severamente o ease
    return {
      questionId,
      repetitions: 0,
      intervalDays: 0.25,
      easeFactor: Math.max(MIN_EASE, Number((baseEase - 0.05).toFixed(2))),
      nextReviewAt: reviewTimestampMs + SHORT_TERM_BLANK_MS,
      lastReviewedAt: reviewTimestampMs,
      lastRating: 'Branco',
      lapses: prevLapses,
    };
  }

  if (rating === 'Difícil') {
    const nextInterval =
      prevReps === 0 ? 0.5 : Math.max(1, Math.round(Math.max(1, prevInterval) * 1.2));
    return {
      questionId,
      repetitions: prevReps + 1,
      intervalDays: nextInterval,
      easeFactor: Math.max(MIN_EASE, Number((baseEase - 0.14).toFixed(2))),
      nextReviewAt: reviewTimestampMs + nextInterval * DAY_MS,
      lastReviewedAt: reviewTimestampMs,
      lastRating: 'Difícil',
      lapses: prevLapses,
    };
  }

  if (rating === 'Fácil') {
    let nextInterval = 7;
    if (prevReps === 1) {
      nextInterval = 10;
    } else if (prevReps >= 2) {
      nextInterval = Math.max(7, Math.round(Math.max(3, prevInterval) * baseEase * 1.3));
    }
    return {
      questionId,
      repetitions: prevReps + 1,
      intervalDays: nextInterval,
      easeFactor: Math.max(MIN_EASE, Number((baseEase + 0.1).toFixed(2))),
      nextReviewAt: reviewTimestampMs + nextInterval * DAY_MS,
      lastReviewedAt: reviewTimestampMs,
      lastRating: 'Fácil',
      lapses: prevLapses,
    };
  }

  // Padrão: 'Ok' (antigo 'Bom')
  let nextInterval = 3;
  if (prevReps === 1) {
    nextInterval = 6;
  } else if (prevReps >= 2) {
    nextInterval = Math.max(4, Math.round(Math.max(3, prevInterval) * baseEase));
  }
  return {
    questionId,
    repetitions: prevReps + 1,
    intervalDays: nextInterval,
    easeFactor: baseEase,
    nextReviewAt: reviewTimestampMs + nextInterval * DAY_MS,
    lastReviewedAt: reviewTimestampMs,
    lastRating: 'Ok',
    lapses: prevLapses,
  };
}

/**
 * Reconstrói o mapa completo de agendamento SM-2 a partir do histórico cronológico do usuário.
 */
export function buildSM2StateMapFromHistory(
  history: ProgressRecord[]
): Record<string, SM2CardState> {
  const sorted = [...history].sort((a, b) => {
    const tA = a.date ? a.date.getTime() : new Date(a.timestamp || 0).getTime();
    const tB = b.date ? b.date.getTime() : new Date(b.timestamp || 0).getTime();
    return tA - tB;
  });

  const map: Record<string, SM2CardState> = {};

  for (const item of sorted) {
    if (!item.questionId) continue;
    const reviewTime = item.date
      ? item.date.getTime()
      : new Date(item.timestamp || Date.now()).getTime();

    let rating: AnkiRating = item.rating;
    if ((rating as string) === 'Bom') rating = 'Ok';
    if (!rating) {
      if (item.resultado === 'branco') rating = 'Branco';
      else if (item.resultado === 'erro') rating = 'Errei';
      else rating = 'Ok';
    }

    map[item.questionId] = calculateNextSM2State(
      map[item.questionId],
      item.questionId,
      rating,
      reviewTime
    );
  }

  return map;
}

export function loadLocalSM2Map(userId?: string | null): Record<string, SM2CardState> {
  try {
    const key = `${SM2_STORAGE_PREFIX}${userId || 'anon'}`;
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalSM2Map(
  userId: string | null | undefined,
  map: Record<string, SM2CardState>
): void {
  try {
    const key = `${SM2_STORAGE_PREFIX}${userId || 'anon'}`;
    localStorage.setItem(key, JSON.stringify(map));
  } catch (e) {
    console.warn('[SM-2] Erro ao salvar cache local de agendamento:', e);
  }
}

export function updateLocalSM2Question(
  userId: string | null | undefined,
  questionId: string,
  rating: AnkiRating
): SM2CardState | null {
  if (!questionId) return null;
  const currentMap = loadLocalSM2Map(userId);
  const nextState = calculateNextSM2State(currentMap[questionId], questionId, rating, Date.now());
  currentMap[questionId] = nextState;
  saveLocalSM2Map(userId, currentMap);
  return nextState;
}

/**
 * Mescla estados SM-2 derivados do Firestore/histórico com o cache local,
 * preservando para cada questão o agendamento mais recente.
 */
export function mergeSM2Maps(
  fromHistory: Record<string, SM2CardState>,
  fromLocal: Record<string, SM2CardState>
): Record<string, SM2CardState> {
  const merged: Record<string, SM2CardState> = { ...fromHistory };

  for (const [qId, localState] of Object.entries(fromLocal)) {
    const histState = merged[qId];
    if (!histState || (localState.lastReviewedAt || 0) >= (histState.lastReviewedAt || 0)) {
      merged[qId] = localState;
    }
  }

  return merged;
}
