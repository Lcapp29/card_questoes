export type GabaritoOficial = 'CERTO' | 'ERRADO';

export type AnkiRating = 'Errei' | 'Difícil' | 'Ok' | 'Fácil' | 'Branco';

export type StudyMode = 'simulado' | 'focado';

export type SimuladoSize = 20 | 40 | 60 | 120;

export interface QuestaoRaw {
  id: string;
  disciplinas?: string[];
  topicos_edital?: string[];
  // Retrocompatibilidade defensiva com o schema anterior
  disciplina?: string;
  topico_edital?: string;
  prova?: string;
  pergunta: string;
  gabarito?: string;
  comentario?: string;
  resposta?: string;
}

export interface Questao extends QuestaoRaw {
  disciplinas: string[];
  topicos_edital: string[];
}

export interface SM2CardState {
  questionId: string;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: number; // timestamp em ms
  lastReviewedAt: number; // timestamp em ms
  lastRating: AnkiRating;
  lapses: number;
}

export interface ProgressRecord {
  id?: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  questionId: string;
  disciplina: string;
  topico: string;
  disciplinas?: string[];
  topicos?: string[];
  resultado: 'acerto' | 'erro' | 'branco';
  rating: AnkiRating;
  timestamp: string;
  date?: Date;
}
