import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  where, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../firebase.js';

const COLLECTION_NAME = 'user_progress';

/**
 * Salva o resultado de um flashcard no Firestore ou localmente:
 * - userId: ID do usuário (Firebase uid ou guest local)
 * - questionId: ID da questão
 * - disciplina: Disciplina predominante da questão
 * - topico: Tópico principal limpo do edital
 * - disciplinas: Lista completa de disciplinas vinculadas (opcional)
 * - topicos: Lista completa de tópicos vinculados (opcional)
 * - resultado: 'acerto' | 'erro' | 'branco'
 * - rating: 'Errei' | 'Difícil' | 'Ok' | 'Fácil' | 'Branco'
 * - timestamp: ISO string e serverTimestamp
 */
export async function recordCardProgress({
  userId,
  userName,
  userEmail,
  questionId,
  disciplina,
  topico,
  disciplinas,
  topicos,
  resultado,
  rating
}) {
  if (!userId) {
    console.warn('[ProgressService] Progresso não registrado: usuário indefinido.');
    return null;
  }

  const resolvedResultado =
    resultado || (rating === 'Errei' ? 'erro' : rating === 'Branco' ? 'branco' : 'acerto');
  const resolvedRating =
    rating || (resolvedResultado === 'erro' ? 'Errei' : resolvedResultado === 'branco' ? 'Branco' : 'Ok');

  const cleanDisciplinas = Array.isArray(disciplinas)
    ? disciplinas.filter((d) => typeof d === 'string' && d.trim()).slice(0, 10)
    : [];
  const cleanTopicos = Array.isArray(topicos)
    ? topicos.filter((t) => typeof t === 'string' && t.trim()).slice(0, 20)
    : [];

  const docData = {
    userId,
    ...(userName ? { userName } : {}),
    ...(userEmail ? { userEmail } : {}),
    questionId: String(questionId || '').slice(0, 200),
    disciplina: String(disciplina || cleanDisciplinas[0] || 'Geral').slice(0, 100),
    topico: String(topico || cleanTopicos[0] || 'Geral').slice(0, 200),
    ...(cleanDisciplinas.length > 0 ? { disciplinas: cleanDisciplinas } : {}),
    ...(cleanTopicos.length > 0 ? { topicos: cleanTopicos } : {}),
    resultado: resolvedResultado,
    rating: resolvedRating,
    timestamp: new Date().toISOString()
  };

  // Se o usuário for um visitante local, salva diretamente no localStorage
  if (userId.startsWith('guest_') || userId.startsWith('local_')) {
    try {
      const localKey = `prf_progress_${userId}`;
      const existing = JSON.parse(localStorage.getItem(localKey) || '[]');
      const newEntry = { ...docData, id: `local_${Date.now()}_${Math.random().toString(36).substring(2, 6)}` };
      existing.push(newEntry);
      localStorage.setItem(localKey, JSON.stringify(existing));
      return newEntry.id;
    } catch (e) {
      console.warn('Erro ao salvar no localStorage:', e);
      return null;
    }
  }

  // Para usuários autenticados no Firebase, tenta salvar na nuvem com fallback local
  try {
    const docRef = await addDoc(collection(db, COLLECTION_NAME), {
      ...docData,
      createdAt: serverTimestamp()
    });
    console.log('[ProgressService] Progresso sincronizado no Firestore:', docRef.id);
    return docRef.id;
  } catch (error) {
    console.warn('[ProgressService] Firestore indisponível. Salvando cópia de contingência local:', error);
    try {
      const localKey = `prf_progress_${userId}`;
      const existing = JSON.parse(localStorage.getItem(localKey) || '[]');
      const fallbackEntry = { ...docData, id: `local_${Date.now()}` };
      existing.push(fallbackEntry);
      localStorage.setItem(localKey, JSON.stringify(existing));
      return fallbackEntry.id;
    } catch (e) {
      console.warn('Erro ao salvar contingência local:', e);
      return null;
    }
  }
}

/**
 * Busca todo o histórico de progresso de um usuário (Firestore e/ou LocalStorage)
 */
export async function fetchUserProgress(userId) {
  if (!userId) return [];

  const items = [];
  const localKey = `prf_progress_${userId}`;

  // Se for visitante local, recupera diretamente do localStorage
  if (userId.startsWith('guest_') || userId.startsWith('local_')) {
    try {
      const localItems = JSON.parse(localStorage.getItem(localKey) || '[]');
      return localItems
        .map(it => ({
          ...it,
          date: new Date(it.timestamp || Date.now())
        }))
        .sort((a, b) => b.date.getTime() - a.date.getTime());
    } catch (e) {
      console.warn('Erro ao ler progresso local do visitante:', e);
      return [];
    }
  }

  // Tenta buscar da coleção user_progress no Firestore
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('userId', '==', userId)
    );

    const snapshot = await getDocs(q);
    snapshot.forEach((doc) => {
      const data = doc.data();
      items.push({
        id: doc.id,
        ...data,
        date: data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.timestamp || Date.now())
      });
    });
  } catch (error) {
    console.warn('[ProgressService] Firestore não acessível. Consultando histórico local:', error);
  }

  // Mescla registros locais que porventura foram salvos offline
  try {
    const localItems = JSON.parse(localStorage.getItem(localKey) || '[]');
    const existingIds = new Set(items.map(i => i.id || (i.questionId + i.timestamp)));
    localItems.forEach((it) => {
      const uniqueKey = it.id || (it.questionId + it.timestamp);
      if (!existingIds.has(uniqueKey)) {
        items.push({
          ...it,
          date: new Date(it.timestamp || Date.now())
        });
      }
    });
  } catch (e) {
    console.warn('Erro ao mesclar histórico local:', e);
  }

  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}

/**
 * Busca o progresso de TODOS os usuários (exclusivo para Admin)
 * Retorna { items, firestoreError, isPartialFallback } para expor falhas de regra no Firestore
 */
export async function fetchAllUsersProgress(fallbackUserId = null) {
  const items = [];
  let firestoreError = null;
  let isPartialFallback = false;

  // 1. Tenta buscar todos os documentos do Firestore
  try {
    const snapshot = await getDocs(collection(db, COLLECTION_NAME));
    snapshot.forEach((doc) => {
      const data = doc.data();
      items.push({
        id: doc.id,
        ...data,
        source: 'firestore',
        date: data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.timestamp || Date.now())
      });
    });
  } catch (error) {
    console.error('[ProgressService] Erro ao buscar coleção global no Firestore:', error);
    firestoreError = {
      code: error?.code || 'unknown',
      message: error?.message || 'Erro desconhecido ao acessar o Firestore'
    };

    // Se falhou por permissão (regras do Firestore ainda restringem ao próprio userId),
    // busca ao menos os registros do próprio admin para não deixar a tela zerada
    if (fallbackUserId) {
      try {
        const ownItems = await fetchUserProgress(fallbackUserId);
        if (ownItems.length > 0) {
          isPartialFallback = true;
          ownItems.forEach((it) => items.push({ ...it, source: it.source || 'firestore-own' }));
        }
      } catch (fallbackErr) {
        console.warn('[ProgressService] Falha também no fallback do próprio usuário:', fallbackErr);
      }
    }
  }

  // 2. Mescla eventuais registros salvos apenas localmente (offline/visitantes)
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('prf_progress_')) {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              parsed.forEach((it) => {
                if (it && (it.questionId || it.disciplina)) {
                  const uid = it.userId || key.replace('prf_progress_', '') || 'local_user';
                  const exists = items.some(existing =>
                    (it.id && existing.id === it.id) ||
                    (existing.questionId === it.questionId && existing.timestamp === it.timestamp && existing.userId === uid)
                  );
                  if (!exists) {
                    items.push({
                      ...it,
                      userId: uid,
                      source: 'localstorage',
                      date: new Date(it.timestamp || it.date || Date.now())
                    });
                  }
                }
              });
            }
          } catch (e) {
            // ignora
          }
        }
      }
    }
  } catch (e) {
    console.warn('Erro ao ler localStorage:', e);
  }

  return {
    items: items.sort((a, b) => b.date.getTime() - a.date.getTime()),
    firestoreError,
    isPartialFallback
  };
}

