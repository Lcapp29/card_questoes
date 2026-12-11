import React, { useState, useMemo } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { 
  ArrowLeft, 
  RotateCcw, 
  Trophy, 
  AlertTriangle,
  Home,
  Target,
  Play,
  CheckCircle2,
  BookOpen,
  Tag,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Shield
} from 'lucide-react';
import Flashcard from '../components/Flashcard.jsx';
import questionsData from '../data/questoes_prf.json';
import { useAuth } from '../contexts/AuthContext.jsx';
import { recordCardProgress } from '../services/progressService.js';
import {
  normalizeQuestionsDataset,
  getQuestionDisciplinas,
  getPrimaryDisciplina,
  getQuestionTopicos,
  formatTopicDisplay,
} from '../utils/questaoUtils';
import { updateLocalSM2Question } from '../utils/sm2';

export default function StudySession() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Modalidade recebida do Dashboard: 'simulado' ou 'focado'
  const [studyMode, setStudyMode] = useState(
    () => location.state?.studyMode || 'focado'
  );
  const isSimulado = studyMode === 'simulado';

  // 1. Recebe as questões filtradas (ou geradas pelo Simulado)
  const initialQuestions = useMemo(() => {
    if (location.state?.questions && Array.isArray(location.state.questions) && location.state.questions.length > 0) {
      return location.state.questions;
    }
    return normalizeQuestionsDataset(questionsData);
  }, [location.state]);

  // Meta da sessão
  const sessionGoal = useMemo(() => {
    return Number(location.state?.sessionGoal) || (isSimulado ? initialQuestions.length : 30);
  }, [location.state, isSimulado, initialQuestions.length]);

  const [questions, setQuestions] = useState(initialQuestions);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Registro histórico das avaliações feitas nesta sessão
  const [sessionRatings, setSessionRatings] = useState([]);
  const [sessionCompleted, setSessionCompleted] = useState(false);

  // Controle do Modal de Meta Atingida (apenas no modo Estudo Focado)
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [goalModalDismissed, setGoalModalDismissed] = useState(false);

  const filterSummary = useMemo(() => {
    return location.state?.filterSummary || null;
  }, [location.state]);
  const simuladoInfo = useMemo(() => {
    return location.state?.simuladoInfo || null;
  }, [location.state]);
  const [showTopicsList, setShowTopicsList] = useState(false);

  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length;
  const currentCardNumber = currentIndex + 1;

  // Handler disparado ao finalizar o julgamento de um card
  const handleAnkiRate = async ({ questionId, rating, userChoice, isCorrect, isBlank, question }) => {
    const disciplinasList = getQuestionDisciplinas(question);
    const primaryDisciplina = getPrimaryDisciplina(question);
    const rawTopics = getQuestionTopicos(question);
    const cleanTopics = rawTopics.map((t) => formatTopicDisplay(t, disciplinasList) || t);
    const primaryCleanTopic = cleanTopics[0] || '';

    const status = isBlank || userChoice === 'BRANCO' || rating === 'Branco'
      ? 'BRANCO'
      : isCorrect
        ? 'ACERTO'
        : 'ERRO';

    const newRatingItem = {
      questionId,
      rating, // 'Errei' | 'Difícil' | 'Ok' | 'Fácil' | 'Branco'
      userChoice,
      isCorrect: status === 'ACERTO',
      isBlank: status === 'BRANCO',
      status,
      primaryDisciplina,
      question,
      timestamp: new Date().toISOString()
    };

    // Atualiza o agendamento SM-2 localmente imediatamente
    updateLocalSM2Question(user?.uid, questionId || question?.id, rating);

    // Atualiza estado local da sessão
    setSessionRatings((prev) => [...prev, newRatingItem]);

    // Grava no Firestore / LocalStorage (retrocompatível com regras de string única + arrays opcionais)
    if (user?.uid) {
      recordCardProgress({
        userId: user.uid,
        userName: user.displayName || '',
        userEmail: user.email || '',
        questionId: questionId || question?.id,
        disciplina: primaryDisciplina,
        topico: primaryCleanTopic,
        disciplinas: disciplinasList,
        topicos: cleanTopics,
        resultado: status === 'BRANCO' ? 'branco' : status === 'ACERTO' ? 'acerto' : 'erro',
        rating
      }).catch((err) => console.error('Falha assíncrona ao registrar progresso:', err));
    }

    const nextIndex = currentIndex + 1;
    const cardsCompletedCount = sessionRatings.length + 1;

    // No modo Estudo Focado, exibe o modal de meta ao atingir sessionGoal
    if (!isSimulado && cardsCompletedCount === sessionGoal && !goalModalDismissed && nextIndex < totalQuestions) {
      setShowGoalModal(true);
      return;
    }

    if (nextIndex < totalQuestions) {
      setCurrentIndex(nextIndex);
    } else {
      setSessionCompleted(true);
    }
  };

  const handleContinueStudying = () => {
    setShowGoalModal(false);
    setGoalModalDismissed(true);
    if (currentIndex + 1 < totalQuestions) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setSessionCompleted(true);
    }
  };

  const handleEndSessionEarly = () => {
    setShowGoalModal(false);
    setSessionCompleted(true);
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setSessionRatings([]);
    setSessionCompleted(false);
    setShowGoalModal(false);
    setGoalModalDismissed(false);
  };

  // Revisar questões erradas ou deixadas em branco (usado no resumo do Simulado)
  const handleReviewErrorsAndBlanks = () => {
    const reviewQueue = sessionRatings
      .filter((item) => item.status === 'ERRO' || item.status === 'BRANCO')
      .map((item) => item.question);

    if (reviewQueue.length > 0) {
      setStudyMode('focado');
      setQuestions(reviewQueue);
      setCurrentIndex(0);
      setSessionRatings([]);
      setSessionCompleted(false);
      setShowGoalModal(false);
      setGoalModalDismissed(true);
    }
  };

  // Revisar apenas Erros (Estudo Focado)
  const handleReviewErrors = () => {
    const errorQuestions = sessionRatings
      .filter((item) => item.rating === 'Errei' || item.status === 'ERRO')
      .map((item) => item.question);

    if (errorQuestions.length > 0) {
      setQuestions(errorQuestions);
      setCurrentIndex(0);
      setSessionRatings([]);
      setSessionCompleted(false);
      setShowGoalModal(false);
      setGoalModalDismissed(false);
    }
  };

  // Revisar apenas Difícil (Estudo Focado)
  const handleReviewDifficult = () => {
    const difficultQuestions = sessionRatings
      .filter((item) => item.rating === 'Difícil')
      .map((item) => item.question);

    if (difficultQuestions.length > 0) {
      setQuestions(difficultQuestions);
      setCurrentIndex(0);
      setSessionRatings([]);
      setSessionCompleted(false);
      setShowGoalModal(false);
      setGoalModalDismissed(false);
    }
  };

  // Estatísticas consolidadas da Sessão
  const sessionStats = useMemo(() => {
    const counts = { Errei: 0, Difícil: 0, Ok: 0, Fácil: 0, Branco: 0 };
    let acertos = 0;
    let erros = 0;
    let brancos = 0;

    const byDisciplineMap = new Map();

    sessionRatings.forEach((item) => {
      const r = item.rating === 'Bom' ? 'Ok' : item.rating;
      if (counts[r] !== undefined) counts[r]++;

      if (item.status === 'BRANCO') brancos++;
      else if (item.status === 'ACERTO') acertos++;
      else erros++;

      const disc = item.primaryDisciplina || getPrimaryDisciplina(item.question);
      if (!byDisciplineMap.has(disc)) {
        byDisciplineMap.set(disc, {
          disciplina: disc,
          total: 0,
          acertos: 0,
          erros: 0,
          brancos: 0,
          notaLiquida: 0,
        });
      }
      const dEntry = byDisciplineMap.get(disc);
      dEntry.total++;
      if (item.status === 'BRANCO') dEntry.brancos++;
      else if (item.status === 'ACERTO') dEntry.acertos++;
      else dEntry.erros++;
      dEntry.notaLiquida = dEntry.acertos - dEntry.erros;
    });

    const total = sessionRatings.length;
    const notaLiquida = acertos - erros;
    const aproveitamentoLiquido = total > 0 ? Number(((notaLiquida / total) * 100).toFixed(1)) : 0;

    const byDiscipline = Array.from(byDisciplineMap.values()).sort(
      (a, b) => b.total - a.total || b.notaLiquida - a.notaLiquida
    );

    return {
      counts,
      acertos,
      erros,
      brancos,
      total,
      notaLiquida,
      aproveitamentoLiquido,
      byDiscipline,
    };
  }, [sessionRatings]);

  // Se não houver questões
  if (totalQuestions === 0) {
    return (
      <div className="min-h-screen bg-gray-900 text-gray-100 flex items-center justify-center p-4">
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-2xl">
          <AlertTriangle className="w-12 h-12 text-yellow-500 mx-auto" />
          <h2 className="text-xl font-bold text-white">Nenhuma questão na fila de estudo</h2>
          <p className="text-sm text-gray-400">
            Você não selecionou nenhuma questão ou a lista de filtros ficou vazia.
          </p>
          <div className="pt-2">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-yellow-500 hover:bg-yellow-400 text-gray-950 font-bold rounded-xl transition-colors text-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar para a Página Inicial</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==============================================================
  // TELA DE CONCLUSÃO: SIMULADO PONDERADO PRF (PLACAR CEBRASPE)
  // ==============================================================
  if (sessionCompleted && isSimulado) {
    const { acertos, erros, brancos, total, notaLiquida, aproveitamentoLiquido, byDiscipline } = sessionStats;
    const reviewCount = erros + brancos;

    return (
      <div className="min-h-screen bg-gray-900 text-gray-100 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto space-y-6">
          
          <div className="bg-gray-800/90 border border-gray-700/80 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl backdrop-blur-sm">
            <div className="w-16 h-16 rounded-2xl bg-yellow-500/20 text-yellow-400 flex items-center justify-center mx-auto border border-yellow-500/30">
              <ClipboardCheck className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-500/15 text-yellow-400 border border-yellow-500/30 text-xs font-bold uppercase tracking-wider">
                Simulado Ponderado PRF · Placar CEBRASPE
              </span>
              <h1 className="text-3xl font-extrabold text-white">
                Resultado Final do Simulado
              </h1>
              <p className="text-gray-400 text-sm max-w-lg mx-auto">
                Critério oficial aplicado: cada acerto soma <strong className="text-emerald-400">+1</strong>, cada erro desconta <strong className="text-red-400">-1</strong> e questões em branco valem <strong className="text-slate-300">0</strong>.
              </p>
            </div>

            {/* Destaque Principal: Nota Líquida CEBRASPE */}
            <div className="bg-gray-900/90 border border-yellow-500/40 rounded-2xl p-6 max-w-md mx-auto shadow-lg space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                Nota Líquida CEBRASPE (Acertos - Erros)
              </span>
              <div className={`text-5xl font-extrabold tabular-nums ${
                notaLiquida > 0 ? 'text-yellow-400' : notaLiquida === 0 ? 'text-gray-300' : 'text-red-400'
              }`}>
                {notaLiquida} <span className="text-xl font-bold text-gray-400">/ {total} pts</span>
              </div>
              <div className="text-sm font-semibold text-gray-300">
                Aproveitamento líquido:{' '}
                <span className={aproveitamentoLiquido >= 60 ? 'text-emerald-400 font-bold' : aproveitamentoLiquido > 0 ? 'text-yellow-400 font-bold' : 'text-red-400 font-bold'}>
                  {aproveitamentoLiquido}%
                </span>
              </div>
            </div>

            {/* Detalhamento: Acertos (+1), Erros (-1), Em Branco (0) */}
            <div className="grid grid-cols-3 gap-3 max-w-xl mx-auto">
              <div className="bg-emerald-950/30 border border-emerald-700/50 rounded-xl p-4 text-center">
                <span className="text-xs text-emerald-300 font-semibold block">Acertos (+1)</span>
                <span className="text-3xl font-extrabold text-emerald-400 tabular-nums">{acertos}</span>
              </div>
              <div className="bg-red-950/30 border border-red-700/50 rounded-xl p-4 text-center">
                <span className="text-xs text-red-300 font-semibold block">Erros (-1)</span>
                <span className="text-3xl font-extrabold text-red-400 tabular-nums">{erros}</span>
              </div>
              <div className="bg-slate-800/60 border border-slate-600/50 rounded-xl p-4 text-center">
                <span className="text-xs text-slate-300 font-semibold block">Em Branco (0)</span>
                <span className="text-3xl font-extrabold text-slate-200 tabular-nums">{brancos}</span>
              </div>
            </div>

            {/* Desempenho Discriminado por Disciplina */}
            <div className="text-left bg-gray-900/80 border border-gray-700/70 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-300 pb-2 border-b border-gray-800">
                <Shield className="w-4 h-4 text-yellow-400" />
                <span>Desempenho por Disciplina</span>
              </div>

              <div className="space-y-3">
                {byDiscipline.map((d) => {
                  const rawRate = d.total > 0 ? Math.round((d.acertos / d.total) * 100) : 0;
                  return (
                    <div key={d.disciplina} className="bg-gray-800/60 border border-gray-700/50 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                        <span className="font-bold text-white">{d.disciplina}</span>
                        <div className="flex items-center gap-2.5 text-[11px] sm:text-xs">
                          <span className="text-emerald-400 font-semibold">{d.acertos} certas</span>
                          <span className="text-gray-600">·</span>
                          <span className="text-red-400 font-semibold">{d.erros} erradas</span>
                          <span className="text-gray-600">·</span>
                          <span className="text-slate-300">{d.brancos} branco</span>
                          <span className="text-gray-600">·</span>
                          <span className={`font-extrabold tabular-nums ${
                            d.notaLiquida > 0 ? 'text-yellow-400' : d.notaLiquida === 0 ? 'text-gray-300' : 'text-red-400'
                          }`}>
                            Saldo: {d.notaLiquida > 0 ? `+${d.notaLiquida}` : d.notaLiquida} pts
                          </span>
                        </div>
                      </div>

                      <div className="w-full h-2 bg-gray-950 rounded-full overflow-hidden flex">
                        <div
                          style={{ width: `${rawRate}%` }}
                          className="bg-emerald-500 h-full"
                        />
                        <div
                          style={{ width: `${d.total > 0 ? Math.round((d.erros / d.total) * 100) : 0}%` }}
                          className="bg-red-500/80 h-full"
                        />
                        <div
                          style={{ width: `${d.total > 0 ? Math.round((d.brancos / d.total) * 100) : 0}%` }}
                          className="bg-slate-500/70 h-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Botões de Ação do Resumo do Simulado */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3 flex-wrap">
              {reviewCount > 0 && (
                <button
                  type="button"
                  onClick={handleReviewErrorsAndBlanks}
                  className="w-full sm:w-auto px-5 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Revisar Erradas ou Em Branco ({reviewCount})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRestart}
                className="w-full sm:w-auto px-5 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Refazer Este Simulado</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/')}
                className="w-full sm:w-auto px-5 py-3 bg-yellow-500 hover:bg-yellow-400 text-gray-950 font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                <span>Voltar para a Página Inicial</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    );
  }

  // ==============================================================
  // TELA DE CONCLUSÃO: ESTUDO FOCADO (PADRÃO ANKI)
  // ==============================================================
  if (sessionCompleted) {
    const answeredCount = sessionStats.total;
    const totalAcertos = sessionStats.acertos;
    const totalErros = sessionStats.erros;
    const retentionRate = answeredCount > 0 ? Math.round((totalAcertos / answeredCount) * 100) : 0;
    const goalReached = answeredCount >= sessionGoal;

    return (
      <div className="min-h-screen bg-gray-900 text-gray-100 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto space-y-8">
          
          <div className="bg-gray-800/90 border border-gray-700/80 rounded-3xl p-8 text-center space-y-5 shadow-2xl backdrop-blur-sm">
            <div className="w-16 h-16 rounded-2xl bg-yellow-500/20 text-yellow-400 flex items-center justify-center mx-auto border border-yellow-500/30">
              <Trophy className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h1 className="text-3xl font-extrabold text-white">
                Sessão de Estudos Concluída!
              </h1>
              {goalReached && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold mt-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Meta da Sessão Atingida ({sessionGoal} cards)
                </span>
              )}
            </div>
            
            <p className="text-gray-300 text-sm max-w-md mx-auto">
              Você respondeu <span className="text-yellow-400 font-bold">{answeredCount} questões</span> nesta sessão. Seu progresso foi salvo e os agendamentos SM-2 atualizados.
            </p>

            <div className="pt-2 pb-2">
              <div className="inline-block p-4 rounded-2xl bg-gray-900/80 border border-gray-700/60">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">
                  Taxa de Retenção (Acertos)
                </span>
                <span className="text-4xl font-extrabold text-yellow-400 tabular-nums">
                  {retentionRate}%
                </span>
                <span className="text-xs text-gray-400 block mt-1">
                  ({totalAcertos} acertadas de {answeredCount} respondidas)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="bg-red-950/30 border border-red-800/40 rounded-xl p-3 text-center">
                <span className="text-xs text-red-300 font-semibold block">Erros</span>
                <span className="text-2xl font-bold text-red-400 tabular-nums">{totalErros}</span>
              </div>
              <div className="bg-amber-950/30 border border-amber-800/40 rounded-xl p-3 text-center">
                <span className="text-xs text-amber-300 font-semibold block">Difícil (Acerto)</span>
                <span className="text-2xl font-bold text-amber-400 tabular-nums">{sessionStats.counts.Difícil}</span>
              </div>
              <div className="bg-blue-950/30 border border-blue-800/40 rounded-xl p-3 text-center">
                <span className="text-xs text-blue-300 font-semibold block">Ok</span>
                <span className="text-2xl font-bold text-blue-400 tabular-nums">{sessionStats.counts.Ok}</span>
              </div>
              <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-xl p-3 text-center">
                <span className="text-xs text-emerald-300 font-semibold block">Fácil</span>
                <span className="text-2xl font-bold text-emerald-400 tabular-nums">{sessionStats.counts.Fácil}</span>
              </div>
            </div>

            <div className="pt-6 flex flex-col sm:flex-row items-center justify-center gap-3 flex-wrap">
              {totalErros > 0 && (
                <button
                  type="button"
                  onClick={handleReviewErrors}
                  className="w-full sm:w-auto px-5 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Revisar Apenas Erros ({totalErros})</span>
                </button>
              )}

              {sessionStats.counts.Difícil > 0 && (
                <button
                  type="button"
                  onClick={handleReviewDifficult}
                  className="w-full sm:w-auto px-5 py-3 bg-amber-600 hover:bg-orange-600 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Revisar Difíceis ({sessionStats.counts.Difícil})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRestart}
                className="w-full sm:w-auto px-5 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reiniciar Fila</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/')}
                className="w-full sm:w-auto px-5 py-3 bg-yellow-500 hover:bg-yellow-400 text-gray-950 font-bold rounded-xl transition-all shadow-md active:scale-98 cursor-pointer text-sm flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                <span>Voltar para a Página Inicial</span>
              </button>
            </div>
          </div>

        </div>
      </div>
    );
  }

  // ==============================================================
  // TELA DE ESTUDO ATIVO (SESSÃO)
  // ==============================================================
  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col justify-between py-6 px-4 sm:px-6 lg:px-8 relative">
      
      {/* MODAL DE META ATINGIDA (Apenas Estudo Focado) */}
      {showGoalModal && !isSimulado && (
        <div className="fixed inset-0 z-50 bg-gray-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-gray-800 border border-yellow-500/50 rounded-3xl p-7 sm:p-8 max-w-lg w-full text-center space-y-5 shadow-2xl relative">
            <div className="w-16 h-16 rounded-2xl bg-yellow-500/20 text-yellow-400 flex items-center justify-center mx-auto border border-yellow-500/40">
              <Target className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                Meta Atingida!
              </h2>
              <p className="text-sm text-gray-300 leading-relaxed">
                Parabéns! Você alcançou a meta estipulada de <span className="text-yellow-400 font-bold">{sessionGoal} questões</span> nesta sessão.
              </p>
              <p className="text-xs text-gray-400">
                Ainda restam {totalQuestions - sessionGoal} cards no filtro atual caso deseje continuar.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
              <button
                type="button"
                onClick={handleEndSessionEarly}
                className="py-3 px-4 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl transition-all text-sm cursor-pointer"
              >
                Encerrar Sessão
              </button>
              <button
                type="button"
                onClick={handleContinueStudying}
                className="py-3 px-4 bg-yellow-500 hover:bg-yellow-400 text-gray-950 font-bold rounded-xl shadow-lg shadow-yellow-500/20 transition-all text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Continuar Estudando</span>
                <Play className="w-4 h-4 fill-current" />
              </button>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="text-xs text-gray-400 hover:text-white transition-colors underline cursor-pointer"
              >
                Voltar para a Página Inicial
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barra Superior */}
      <div className="w-full max-w-4xl mx-auto space-y-3 mb-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-xs font-semibold text-gray-400 hover:text-white transition-colors cursor-pointer px-3 py-1.5 rounded-lg hover:bg-gray-800"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Página Inicial</span>
          </button>

          <div className="flex items-center gap-2.5 flex-wrap">
            {isSimulado && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-yellow-500/15 border border-yellow-500/30 text-yellow-400 text-xs font-bold">
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Simulado Ponderado PRF</span>
              </span>
            )}

            <div className="flex items-center gap-2 bg-gray-800/80 px-3 py-1.5 rounded-xl border border-gray-700/60 text-xs">
              <Target className="w-4 h-4 text-yellow-400" />
              {isSimulado ? (
                <span className="font-bold text-white tabular-nums">
                  Item {currentCardNumber} de {totalQuestions}
                </span>
              ) : (
                <>
                  <span className="font-bold text-white tabular-nums">
                    Questão {currentCardNumber} / Meta: {sessionGoal}
                  </span>
                  <span className="text-gray-500">·</span>
                  <span className="text-gray-400 font-mono">
                    {totalQuestions} na fila
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Barra Visual de Progresso */}
        <div className="space-y-1">
          <div className="w-full h-2.5 bg-gray-800 rounded-full overflow-hidden border border-gray-700/60 relative">
            <div
              className={`h-full transition-all duration-300 ease-out ${
                !isSimulado && currentCardNumber >= sessionGoal 
                  ? 'bg-gradient-to-r from-emerald-500 to-green-400' 
                  : 'bg-gradient-to-r from-yellow-500 to-amber-400'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (currentCardNumber / (isSimulado ? totalQuestions : sessionGoal)) * 100
                )}%`
              }}
            />
          </div>
          
          <div className="flex items-center justify-between text-[11px] text-gray-500 px-1">
            <span>{isSimulado ? 'Simulado Oficial (1 errada anula 1 certa)' : 'Início'}</span>
            {!isSimulado && (
              <span className={currentCardNumber >= sessionGoal ? 'text-emerald-400 font-bold' : ''}>
                Meta: {sessionGoal} cards {currentCardNumber >= sessionGoal ? '(Atingida!)' : ''}
              </span>
            )}
            <span>Total: {totalQuestions}</span>
          </div>
        </div>

        {/* Resumo do Filtro no modo Estudo Focado */}
        {!isSimulado && filterSummary && (
          <div className="bg-gray-800/80 border border-gray-700/60 rounded-xl px-3.5 py-2 text-xs space-y-1.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-3.5 h-3.5 text-yellow-400 shrink-0" />
                <span className="font-bold text-gray-300 text-[11px] uppercase tracking-wide shrink-0">
                  Disciplinas:
                </span>
                <span className="text-yellow-400 font-medium truncate max-w-xs sm:max-w-md">
                  {filterSummary.disciplinas?.length > 0 
                    ? filterSummary.disciplinas.join(', ')
                    : 'Todas as Disciplinas'}
                </span>
              </div>

              {filterSummary.topicos?.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowTopicsList(!showTopicsList)}
                  className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-white transition-colors cursor-pointer ml-auto"
                >
                  <Tag className="w-3 h-3 text-yellow-400" />
                  <span>{filterSummary.topicos.length} tópicos</span>
                  {showTopicsList ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>

            {showTopicsList && filterSummary.topicos?.length > 0 && (
              <div className="pt-2 mt-1.5 border-t border-gray-700/60 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                {filterSummary.topicos.map((topicoName, idx) => (
                  <span 
                    key={idx}
                    className="px-2 py-0.5 rounded bg-gray-900 border border-gray-700/80 text-[11px] text-gray-300"
                  >
                    {topicoName}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Parcial da sessão atual */}
        {sessionRatings.length > 0 && (
          <div className="flex items-center justify-between flex-wrap gap-2 text-xs text-gray-400 pt-1">
            {isSimulado && simuladoInfo ? (
              <span className="text-[11px] text-gray-500">
                Origem: {simuladoInfo.typeLabel} · SM-2 ativo
              </span>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-3">
              {isSimulado ? (
                <>
                  <span className="text-emerald-400 font-semibold">Acertos: {sessionStats.acertos}</span>
                  <span>·</span>
                  <span className="text-red-400 font-semibold">Erros: {sessionStats.erros}</span>
                  <span>·</span>
                  <span className="text-slate-300">Em Branco: {sessionStats.brancos}</span>
                  <span>·</span>
                  <span className="text-yellow-400 font-bold">
                    Líquido: {sessionStats.notaLiquida} pts
                  </span>
                </>
              ) : (
                <>
                  <span className="text-red-400">Errei: {sessionStats.counts.Errei}</span>
                  <span>·</span>
                  <span className="text-amber-400">Difícil: {sessionStats.counts.Difícil}</span>
                  <span>·</span>
                  <span className="text-blue-400">Ok: {sessionStats.counts.Ok}</span>
                  <span>·</span>
                  <span className="text-emerald-400">Fácil: {sessionStats.counts.Fácil}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Centro: Componente Flashcard */}
      <main className="flex-1 flex items-center justify-center my-auto py-2">
        <Flashcard
          question={currentQuestion}
          onAnkiRate={handleAnkiRate}
          currentIndex={currentIndex}
          totalQuestions={totalQuestions}
          studyMode={studyMode}
        />
      </main>

      {/* Rodapé da Sessão */}
      <div className="w-full max-w-4xl mx-auto text-center pt-4 text-xs text-gray-600">
        <span>
          {isSimulado
            ? 'Simulado Ponderado PRF · Padrão CEBRASPE + Repetição Espaçada SM-2'
            : 'Sessão de Flashcards PRF · Sincronização SM-2 ativa'}
        </span>
      </div>
    </div>
  );
}
