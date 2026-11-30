"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AtSign, Globe, Megaphone, Loader2, AlertTriangle, Link2Off, Lightbulb, Info,
} from "lucide-react";
import { generateInterpretation } from "@/lib/meta/interpretation";

/**
 * PROMPT LKT 25 (seção 14/15) — área de trabalho Meta de uso diário.
 * Composição de rotas já reais (nenhuma nova lógica de negócio aqui):
 *  - /api/meta/client-assets  -> quais ativos já estão vinculados a ESTA empresa
 *  - /api/meta/campaigns      -> campanhas reais da conta de anúncio vinculada
 *  - /api/meta/insights       -> métricas reais de Instagram/Página
 *
 * Nunca escolhe um ativo "parecido" -- só mostra o que já está
 * explicitamente vinculado em client_meta_assets. Nunca mostra 0 como se
 * fosse resultado de uma consulta que falhou -- toda falha vem com a razão
 * (`reason`) que a própria API já devolve, nunca inventada aqui.
 */

type AssetInfo = { asset_record_id: string; id: string; name: string | null; username?: string | null; connected_at: string | null } | null;

interface ClientAssetsResult {
  ok: boolean;
  reason?: string;
  message?: string;
  status?: "complete" | "partial" | "not_connected";
  assets?: {
    facebookPage: AssetInfo;
    instagramBusiness: AssetInfo;
    adAccount: AssetInfo;
    adAccountStatus: "linked" | "not_linked";
  };
}

interface CampaignMetrics {
  spend: number; impressions: number; reach: number; clicks: number; ctr: number;
}
interface Campaign { id: string; name: string; status: string; hasData: boolean; metrics: CampaignMetrics | null }
interface CampaignsResult {
  ok: boolean; reason?: string; message?: string; safeMessage?: string;
  campaigns?: Campaign[]; total?: number; account?: { currency: string; name: string };
  period?: { since: string; until: string };
}

interface InsightsResult {
  ok: boolean; reason?: string; message?: string; safeMessage?: string;
  assetType?: string; username?: string; assetName?: string;
  period?: string; since?: number; until?: number;
  metrics?: Record<string, number | null>;
  availableMetrics?: string[];
  unavailableMetrics?: Array<{ metric: string; reason: string }>;
}

/**
 * PROMPT LKT 26 (seção 14) — a auditoria pós-LKT25 encontrou os rótulos de
 * métrica em inglês técnico (`reach`, `views`, `profile_views`,
 * `website_clicks`) direto do campo retornado pela API. Traduzido aqui, na
 * borda de apresentação, nunca na API (que continua devolvendo o nome real
 * do campo Meta, correto pra quem for depurar). Só traduz o que está
 * confirmado pela própria rota /api/meta/insights -- nunca inventa
 * significado pra uma métrica nova que a Meta passe a devolver.
 */
const METRIC_LABEL: Record<string, string> = {
  reach: "Alcance",
  views: "Visualizações",
  profile_views: "Visitas ao perfil",
  website_clicks: "Cliques no site",
  followers_count: "Seguidores",
  page_impressions: "Impressões da página",
  page_reach: "Alcance da página",
};

function metricLabel(key: string): string {
  return METRIC_LABEL[key] ?? key;
}

function fmtDateBr(unixSeconds?: number): string | null {
  if (!unixSeconds) return null;
  return new Date(unixSeconds * 1000).toLocaleDateString("pt-BR");
}

const PERIOD_OPTIONS: Array<{ value: "7d" | "15d" | "30d"; label: string }> = [
  { value: "7d", label: "Últimos 7 dias" },
  { value: "15d", label: "Últimos 15 dias" },
  { value: "30d", label: "Últimos 30 dias" },
];

function periodToDates(period: string): { since: string; until: string } {
  const days = period === "15d" ? 15 : period === "30d" ? 30 : 7;
  const until = new Date();
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { since: fmt(since), until: fmt(until) };
}

const REASON_MESSAGE: Record<string, string> = {
  no_linked_asset: "Nenhum ativo Meta vinculado a este cliente ainda.",
  no_connection_id: "Ativo vinculado sem conexão Meta associada.",
  connection_not_found: "A conexão Meta associada a este ativo não foi encontrada.",
  connection_not_active: "A conexão Meta não está ativa. É preciso reconectar.",
  token_expired: "O token da conexão Meta expirou. É preciso reconectar.",
  no_access_token: "A conexão Meta está sem token de acesso.",
  ad_account_not_linked: "Nenhuma conta de anúncio vinculada a este cliente.",
  ads_scope_not_granted: "A conexão não tem permissão de leitura de anúncios (ads_read).",
  forbidden: "Você não tem permissão para ver os dados Meta deste cliente.",
  sql_pending: "Este recurso depende de uma atualização de banco ainda não aplicada.",
  unauthenticated: "Sessão expirada. Atualize a página e entre novamente.",
};

function reasonMessage(reason?: string, fallback?: string): string {
  if (reason && REASON_MESSAGE[reason]) return REASON_MESSAGE[reason];
  return fallback ?? "Não foi possível carregar os dados agora.";
}

export function MetaWorkspaceClient({ companyId }: { companyId: string }) {
  const [assets, setAssets] = useState<ClientAssetsResult | null>(null);
  const [assetsLoading, setAssetsLoading] = useState(true);

  const [period, setPeriod] = useState<"7d" | "15d" | "30d">("7d");
  const [campaigns, setCampaigns] = useState<CampaignsResult | null>(null);
  const [campaignsLoading, setCampaignsLoading] = useState(false);

  const [insights, setInsights] = useState<InsightsResult | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/meta/client-assets?client_id=${encodeURIComponent(companyId)}`)
      .then((r) => r.json())
      .then((data: ClientAssetsResult) => { if (!cancelled) setAssets(data); })
      .catch(() => { if (!cancelled) setAssets({ ok: false, reason: "network_error", message: "Falha de rede ao consultar os ativos Meta." }); })
      .finally(() => { if (!cancelled) setAssetsLoading(false); });
    return () => { cancelled = true; };
  }, [companyId]);

  const adAccount = assets?.ok ? assets.assets?.adAccount ?? null : null;
  const hasAnyAsset = !!(assets?.ok && (assets.assets?.facebookPage || assets.assets?.instagramBusiness || assets.assets?.adAccount));

  // Sem conta de anúncio vinculada, a própria renderização abaixo já lida
  // com o estado "ad_account_not_linked" sem precisar consultar -- nunca
  // busca campanha nenhuma quando não há conta vinculada.
  useEffect(() => {
    if (!adAccount) return;
    let cancelled = false;
    const { since, until } = periodToDates(period);
    // setCampaignsLoading só dentro de um callback (nunca síncrono no corpo
    // do efeito) -- mesmo motivo de assets/insights abaixo.
    Promise.resolve().then(() => { if (!cancelled) setCampaignsLoading(true); });
    fetch(`/api/meta/campaigns?client_id=${encodeURIComponent(companyId)}&ad_account_id=${encodeURIComponent(adAccount.id)}&since=${since}&until=${until}`)
      .then((r) => r.json())
      .then((data: CampaignsResult) => { if (!cancelled) setCampaigns(data); })
      .catch(() => { if (!cancelled) setCampaigns({ ok: false, reason: "network_error" }); })
      .finally(() => { if (!cancelled) setCampaignsLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adAccount?.id, period, companyId]);

  useEffect(() => {
    if (!hasAnyAsset) return;
    let cancelled = false;
    Promise.resolve().then(() => { if (!cancelled) setInsightsLoading(true); });
    fetch(`/api/meta/insights?client_id=${encodeURIComponent(companyId)}&period=${period}`)
      .then((r) => r.json())
      .then((data: InsightsResult) => { if (!cancelled) setInsights(data); })
      .catch(() => { if (!cancelled) setInsights({ ok: false, reason: "network_error" }); })
      .finally(() => { if (!cancelled) setInsightsLoading(false); });
    return () => { cancelled = true; };
  }, [hasAnyAsset, period, companyId]);

  if (assetsLoading) {
    return <p className="text-xs text-gray-400 flex items-center gap-2 py-8"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Verificando ativos Meta vinculados...</p>;
  }

  if (!assets?.ok) {
    return (
      <div className="bg-red-50 border border-red-100 rounded-2xl p-4 text-xs text-red-700 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
        {reasonMessage(assets?.reason, assets?.message)}
      </div>
    );
  }

  if (!hasAnyAsset) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 p-6 text-center">
        <Link2Off className="w-8 h-8 text-gray-200 mx-auto mb-2" />
        <p className="text-sm font-medium text-gray-600 mb-1">Nenhum ativo Meta vinculado a esta empresa ainda.</p>
        <p className="text-xs text-gray-400 mb-3">Vincule uma Página, Instagram ou conta de anúncio na Central de Conexões.</p>
        <Link href={`/admin/conexoes?provider=meta&client=${companyId}`} className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600">
          Ir para Integrações
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Ativos vinculados */}
      <section className="bg-white rounded-2xl border border-gray-100 p-4">
        <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 mb-3">Ativos vinculados</h2>
        <div className="grid sm:grid-cols-3 gap-2">
          <AssetRow icon={Globe} label="Página" asset={assets.assets?.facebookPage ?? null} />
          <AssetRow icon={AtSign} label="Instagram" asset={assets.assets?.instagramBusiness ?? null} />
          <AssetRow icon={Megaphone} label="Conta de anúncio" asset={assets.assets?.adAccount ?? null} />
        </div>
        <Link href={`/admin/conexoes?provider=meta&client=${companyId}`} className="inline-block mt-3 text-[11px] font-bold text-indigo-600">
          Gerenciar vínculos na Central de Conexões
        </Link>
      </section>

      {/* Período */}
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold text-gray-500">Período:</span>
        {PERIOD_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setPeriod(opt.value)}
            className={`text-xs font-bold px-2.5 py-1 rounded-lg ${period === opt.value ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Campanhas */}
      <section className="bg-white rounded-2xl border border-gray-100 p-4">
        <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 mb-3">Campanhas</h2>
        {!adAccount ? (
          <p className="text-xs text-gray-400">{reasonMessage("ad_account_not_linked")}</p>
        ) : campaignsLoading ? (
          <p className="text-xs text-gray-400 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Consultando campanhas reais...</p>
        ) : !campaigns?.ok ? (
          <p className="text-xs text-red-600">{reasonMessage(campaigns?.reason, campaigns?.safeMessage ?? campaigns?.message)}</p>
        ) : (campaigns.campaigns ?? []).length === 0 ? (
          <p className="text-xs text-gray-400">Nenhuma campanha encontrada nesta conta de anúncio no período selecionado.</p>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[10px] text-gray-400">
              Fonte: Meta Graph API · Conta: {campaigns.account?.name ?? adAccount?.name ?? "—"}
              {campaigns.period && ` · Período: ${new Date(campaigns.period.since + "T00:00:00").toLocaleDateString("pt-BR")} a ${new Date(campaigns.period.until + "T00:00:00").toLocaleDateString("pt-BR")}`}
            </p>
            {campaigns.campaigns!.map((c) => (
              <div key={c.id} className="flex items-center gap-3 border border-gray-100 rounded-xl p-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-800 truncate">{c.name}</p>
                  <p className="text-[10px] text-gray-400">{c.status}</p>
                </div>
                {c.hasData && c.metrics ? (
                  <div className="flex gap-3 text-[11px] text-gray-600 flex-shrink-0">
                    <span>Gasto: {campaigns.account?.currency ? `${campaigns.account.currency} ` : ""}{c.metrics.spend.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    <span>Alcance: {c.metrics.reach.toLocaleString("pt-BR")}</span>
                    <span>Cliques: {c.metrics.clicks.toLocaleString("pt-BR")}</span>
                  </div>
                ) : (
                  <span className="text-[10px] text-gray-400 flex-shrink-0">Sem dado neste período</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Insights de Instagram/Página */}
      <section className="bg-white rounded-2xl border border-gray-100 p-4">
        <h2 className="text-xs font-black uppercase tracking-wide text-gray-500 mb-3">Resultados de Instagram/Página</h2>
        {insightsLoading ? (
          <p className="text-xs text-gray-400 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Consultando resultados reais...</p>
        ) : !insights?.ok ? (
          <p className="text-xs text-amber-600">{reasonMessage(insights?.reason, insights?.safeMessage ?? insights?.message)}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3 mb-2">
              {Object.entries(insights.metrics ?? {}).map(([key, value]) => (
                value !== null && value !== undefined ? (
                  <div key={key} className="bg-gray-50 rounded-xl px-3 py-2 text-xs">
                    <p className="text-gray-400 text-[10px]">{metricLabel(key)}</p>
                    <p className="font-bold text-gray-800">{value.toLocaleString("pt-BR")}</p>
                  </div>
                ) : null
              ))}
              {(insights.unavailableMetrics ?? []).map((m) => (
                <div key={m.metric} className="bg-gray-50 rounded-xl px-3 py-2 text-xs border border-dashed border-gray-200">
                  <p className="text-gray-400 text-[10px]">{metricLabel(m.metric)}</p>
                  <p className="font-medium text-gray-400">Indisponível</p>
                </div>
              ))}
            </div>
            {/* PROMPT LKT 26 (seção 14) — contexto obrigatório: período,
                ativo consultado e fonte -- nunca um número solto sem dizer
                de onde veio nem quando. */}
            <p className="text-[10px] text-gray-400 mb-3">
              Fonte: Meta Graph API · Ativo: {insights.username ? `@${insights.username}` : (insights.assetName ?? "—")}
              {fmtDateBr(insights.since) && fmtDateBr(insights.until) && ` · Período: ${fmtDateBr(insights.since)} a ${fmtDateBr(insights.until)}`}
            </p>
            {/* PROMPT LKT 25 (seção 15) — interpretação determinística real
                (regras sobre as métricas acima, generateInterpretation,
                sem LLM nenhuma) -- rotulada como cálculo do sistema, nunca
                como "IA" nem como dado retornado pela Meta. */}
            {(() => {
              const lines = generateInterpretation(insights.metrics ?? {});
              return lines.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1"><Lightbulb className="w-3 h-3" /> Leitura automática (regras sobre os dados acima, não é IA)</p>
                  {lines.map((l, i) => <p key={i} className="text-xs text-gray-600 bg-amber-50 rounded-lg px-2.5 py-1.5">{l}</p>)}
                </div>
              ) : (
                <p className="text-[11px] text-gray-400 flex items-center gap-1"><Info className="w-3 h-3" /> Nenhum padrão relevante identificado nas métricas deste período.</p>
              );
            })()}
          </>
        )}
      </section>
    </div>
  );
}

function AssetRow({ icon: Icon, label, asset }: { icon: React.ElementType; label: string; asset: AssetInfo }) {
  return (
    <div className={`flex items-center gap-2 rounded-xl border p-2.5 ${asset ? "border-emerald-100 bg-emerald-50/40" : "border-gray-100 bg-gray-50/60"}`}>
      <Icon className={`w-4 h-4 flex-shrink-0 ${asset ? "text-emerald-600" : "text-gray-300"}`} />
      <div className="min-w-0">
        <p className="text-[10px] text-gray-400">{label}</p>
        <p className={`text-xs font-medium truncate ${asset ? "text-gray-800" : "text-gray-400"}`}>
          {asset ? (asset.name ?? asset.username ?? asset.id) : "Não vinculado"}
        </p>
      </div>
    </div>
  );
}
