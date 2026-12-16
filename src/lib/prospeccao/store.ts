/**
 * Armazenamento da fila de prospecção.
 *
 * Produção: bucket PRIVADO do Supabase Storage (padrão `lkt-prospeccao`),
 * acessado só pelo servidor com service role. Sem políticas no bucket, o
 * RLS de storage.objects nega leitura e escrita a anon/authenticated: o
 * navegador nunca lê a lista de empresas direto, só pelas rotas da tela,
 * que conferem sessão e papel.
 *
 * Por que Storage e não uma tabela: tabela nova depende de migration, e
 * migrations só são aplicadas com aprovação explícita (docs/DECISIONS.md).
 * O formato abaixo já é o de uma linha por pedido, para migrar depois.
 *
 * Desenvolvimento/teste: LOKAT_PROSPECCAO_STORE_DIR grava em pasta local
 * (ignorado em produção).
 */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createRequiredSupabaseAdminClient } from "@/lib/supabase/server";

export interface ProspeccaoStore {
  ler<T>(caminho: string): Promise<T | null>;
  gravar(caminho: string, dados: unknown): Promise<void>;
  listar(pasta: string): Promise<string[]>;
}

const CAMINHO_OK = /^(pedidos|resultados|diagnosticos)\/[A-Za-z0-9._-]{6,80}\.json$/;

function conferirCaminho(caminho: string) {
  if (!CAMINHO_OK.test(caminho)) throw new Error(`caminho de armazenamento inválido: ${caminho}`);
}

class PastaLocalStore implements ProspeccaoStore {
  private base: string;
  constructor(base: string) {
    this.base = base;
  }
  async ler<T>(caminho: string): Promise<T | null> {
    conferirCaminho(caminho);
    try {
      return JSON.parse(await readFile(join(this.base, caminho), "utf8")) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
  async gravar(caminho: string, dados: unknown) {
    conferirCaminho(caminho);
    const arq = join(this.base, caminho);
    await mkdir(dirname(arq), { recursive: true });
    await writeFile(`${arq}.tmp`, JSON.stringify(dados), { mode: 0o600 });
    await rename(`${arq}.tmp`, arq);
  }
  async listar(pasta: string) {
    try {
      return (await readdir(join(this.base, pasta))).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
  }
}

class SupabaseStore implements ProspeccaoStore {
  private pronto: Promise<void> | null = null;
  private bucket: string;
  constructor(bucket: string) {
    this.bucket = bucket;
  }

  private get storage() {
    return createRequiredSupabaseAdminClient().storage;
  }

  /** Cria o bucket privado na primeira escrita, se ainda não existir. */
  private garantirBucket() {
    this.pronto ??= (async () => {
      const { data } = await this.storage.getBucket(this.bucket);
      if (data) {
        if (data.public) throw new Error(`bucket ${this.bucket} está público; a prospecção exige bucket privado`);
        return;
      }
      const { error } = await this.storage.createBucket(this.bucket, { public: false, fileSizeLimit: 10 * 1024 * 1024 });
      if (error && !/already exists/i.test(error.message)) throw new Error(`não foi possível criar o bucket: ${error.message}`);
    })().catch((e) => {
      this.pronto = null;
      throw e;
    });
    return this.pronto;
  }

  async ler<T>(caminho: string): Promise<T | null> {
    conferirCaminho(caminho);
    const { data, error } = await this.storage.from(this.bucket).download(caminho);
    if (error || !data) {
      const msg = `${error?.message ?? ""} ${(error as { statusCode?: string } | null)?.statusCode ?? ""}`;
      if (/not.?found|404|does not exist/i.test(msg) || !error) return null;
      throw new Error(`erro ao ler ${caminho}: ${error.message}`);
    }
    return JSON.parse(await data.text()) as T;
  }

  async gravar(caminho: string, dados: unknown) {
    conferirCaminho(caminho);
    await this.garantirBucket();
    const corpo = new Blob([JSON.stringify(dados)], { type: "application/json" });
    const { error } = await this.storage.from(this.bucket).upload(caminho, corpo, { upsert: true, contentType: "application/json", cacheControl: "0" });
    if (error) throw new Error(`erro ao gravar ${caminho}: ${error.message}`);
  }

  async listar(pasta: string) {
    const { data, error } = await this.storage.from(this.bucket).list(pasta, { limit: 1000, sortBy: { column: "name", order: "desc" } });
    if (error) {
      if (/not.?found/i.test(error.message)) return [];
      throw new Error(`erro ao listar ${pasta}: ${error.message}`);
    }
    return (data ?? []).map((o) => o.name).filter((n) => n.endsWith(".json"));
  }
}

let cache: ProspeccaoStore | null = null;

export function obterStore(): ProspeccaoStore {
  if (cache) return cache;
  const dir = process.env.LOKAT_PROSPECCAO_STORE_DIR;
  if (dir && process.env.NODE_ENV !== "production") {
    cache = new PastaLocalStore(resolve(dir));
  } else {
    cache = new SupabaseStore(process.env.LOKAT_PROSPECCAO_BUCKET || "lkt-prospeccao");
  }
  return cache;
}

/** Só para testes. */
export function definirStoreParaTeste(store: ProspeccaoStore | null) {
  cache = store;
}
