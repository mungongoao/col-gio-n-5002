/**
 * Fila local de notas para trabalho offline.
 * Os registos ficam neste perfil do navegador até sincronização ou limpeza dos dados.
 */
export type NotaPendente = Record<string, unknown> & {
  student_id: number;
  subject_id: string;
  trimestre: number;
  updated_at: string;
};

type OperacaoPendente = {
  id: string;
  user_id: string;
  classe: string;
  rows: NotaPendente[];
  criado_em: string;
};

const DB_NAME = "colegio-5002-offline";
const DB_VERSION = 1;
const STORE_FILA = "fila_notas";
const STORE_CACHE = "cache_notas";

function abrirDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Armazenamento local indisponível neste navegador."));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_FILA)) db.createObjectStore(STORE_FILA, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_CACHE)) db.createObjectStore(STORE_CACHE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir o armazenamento local."));
  });
}

async function executar<T>(store: string, modo: IDBTransactionMode, operacao: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrirDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, modo);
    const request = operacao(tx.objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha no armazenamento local."));
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function guardarNotasPendentes(userId: string, classe: string, rows: NotaPendente[]) {
  const item: OperacaoPendente = {
    id: crypto.randomUUID(),
    user_id: userId,
    classe,
    rows,
    criado_em: new Date().toISOString(),
  };
  await executar(STORE_FILA, "readwrite", (store) => store.put(item));
}

export async function listarNotasPendentes(userId: string, classe: string): Promise<NotaPendente[]> {
  const items = await executar<OperacaoPendente[]>(STORE_FILA, "readonly", (store) => store.getAll());
  return items.filter((item) => item.user_id === userId && item.classe === classe).flatMap((item) => item.rows);
}

export async function guardarCacheNotas(userId: string, classe: string, rows: NotaPendente[]) {
  await executar(STORE_CACHE, "readwrite", (store) => store.put({
    id: userId + ":" + classe,
    user_id: userId,
    classe,
    rows,
    guardado_em: new Date().toISOString(),
  }));
}

export async function lerCacheNotas(userId: string, classe: string): Promise<NotaPendente[]> {
  const item = await executar<{ rows: NotaPendente[] } | undefined>(STORE_CACHE, "readonly", (store) => store.get(userId + ":" + classe));
  return item?.rows ?? [];
}

/** Envia a fila por ordem de criação. A autorização continua a ser decidida pelas políticas/RLS do servidor. */
export async function sincronizarFilaNotas(
  userId: string,
  enviar: (rows: NotaPendente[]) => Promise<{ error: { message: string } | null }>,
): Promise<{ sincronizadas: number; pendentes: number; erro?: string }> {
  const items = await executar<OperacaoPendente[]>(STORE_FILA, "readonly", (store) => store.getAll());
  const minhas = items.filter((item) => item.user_id === userId).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  let sincronizadas = 0;
  for (const item of minhas) {
    const resultado = await enviar(item.rows);
    if (resultado.error) return { sincronizadas, pendentes: minhas.length - sincronizadas, erro: resultado.error.message };
    await executar(STORE_FILA, "readwrite", (store) => store.delete(item.id));
    sincronizadas++;
  }
  return { sincronizadas, pendentes: 0 };
}
