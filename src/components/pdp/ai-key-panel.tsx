import { useEffect, useId, useState } from "react";
import { KeyRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useAiSettings } from "@/hooks/use-ai-settings";
import {
  AI_PROVIDER_IDS,
  AI_PROVIDERS,
  formatPrice,
  listModels,
  DEFAULT_SEARCH_DESIGN_MODELS,
  OPENROUTER_JUDGE_PICKS,
  OPENROUTER_QUICK_PICKS,
  OPENROUTER_SEARCH_PICKS,
  SEARCH_DESIGN_MODEL_SLOTS,
  testConnection,
  webEngine,
  type ModelInfo,
} from "@/lib/ai/providers";

/** One model field with its live price and optional quick picks. */
function ModelField({
  id,
  label,
  value,
  onChange,
  listId,
  byId,
  picks,
  help,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  listId: string;
  byId: Map<string, ModelInfo>;
  picks?: readonly string[];
  help: string;
  placeholder?: string;
}) {
  const price = formatPrice(byId.get(value.trim()));
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs font-medium">
        {label}
      </Label>
      <Input
        id={id}
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "Type or pick a model id"}
        className="h-8 font-mono text-xs"
      />
      <p className="text-xs text-muted-foreground">
        {help}
        {price ? ` ${price} per 1M tokens.` : ""}
      </p>
      {picks && picks.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label} picks`}>
          {picks.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={value.trim() === m}
              onClick={() => onChange(m)}
              className={`rounded-md border px-2 py-1 font-mono text-[11px] ${
                value.trim() === m ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"
              }`}
            >
              {byId.get(m)?.name.replace(/^[^:]+:\s*/, "") ?? m}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Status = { kind: "ok" | "error" | "busy"; text: string } | null;

interface AiKeyPanelProps {
  ai: ReturnType<typeof useAiSettings>;
  /** Injected in tests; defaults to the browser's fetch. */
  fetchImpl?: typeof fetch | undefined;
}

export function AiKeyPanel({ ai, fetchImpl }: AiKeyPanelProps) {
  const { settings, active, setProvider, updateActive, setRemember } = ai;
  const provider = settings.provider;
  const info = AI_PROVIDERS[provider];
  const ids = useId();
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const doFetch = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  // Live model list (names and prices) from the provider; re-read when the address or key changes.
  const needsKey = info.modelsNeedKey;
  const keyForList = needsKey ? active.apiKey : "";
  useEffect(() => {
    let cancelled = false;
    setModels([]);
    setModelsError(null);
    if (needsKey && !keyForList.trim()) return;
    const handle = window.setTimeout(() => {
      void listModels(provider, { ...active, apiKey: keyForList }, doFetch).then((result) => {
        if (cancelled) return;
        if (result.ok) setModels(result.models);
        else setModelsError(result.error);
      });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
    // `active`/`doFetch` change identity often; the inputs that matter are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, active.baseUrl, keyForList, needsKey]);

  // Any edit makes an earlier test result stale.
  useEffect(() => setStatus(null), [provider, active.baseUrl, active.apiKey, active.model]);

  const byId = new Map(models.map((m) => [m.id, m]));

  const runTest = async () => {
    setStatus({ kind: "busy", text: "Testing…" });
    const result = await testConnection(provider, active, doFetch);
    setStatus(
      result.ok
        ? {
            kind: "ok",
            text: `Connected — ${active.model.trim()} replied ${result.reply ? `"${result.reply}"` : "(empty reply, but the request worked)"}`,
          }
        : { kind: "error", text: result.error },
    );
  };

  return (
    <Card aria-label="Your AI key">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-brand-orange" />
            Your AI key
          </CardTitle>
          <div
            className="inline-flex rounded-lg border bg-muted p-0.5"
            role="group"
            aria-label="AI provider"
          >
            {AI_PROVIDER_IDS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={provider === id}
                onClick={() => setProvider(id)}
                className={
                  provider === id
                    ? "rounded-md bg-background px-3 py-1.5 text-xs font-medium shadow-sm"
                    : "rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground"
                }
              >
                {AI_PROVIDERS[id].label}
              </button>
            ))}
          </div>
        </div>
        <CardDescription>
          Three stages, all on this key: 1. research — find the keyword’s top 20 websites and
          benchmark them; 2. design — three models, two designs each; 3. recommend — one model picks
          the best design. Your key stays in this browser and is sent only to the server address
          below — never to Supabase and never in exported briefs.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label
              htmlFor={`${ids}-key`}
              className="text-xs uppercase tracking-wide text-muted-foreground"
            >
              {info.keyLabel}
            </Label>
            <Input
              id={`${ids}-key`}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={active.apiKey}
              onChange={(e) => updateActive({ apiKey: e.target.value })}
              placeholder={info.keyPlaceholder}
              className="font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <Label
              htmlFor={`${ids}-url`}
              className="text-xs uppercase tracking-wide text-muted-foreground"
            >
              Server address
            </Label>
            <Input
              id={`${ids}-url`}
              value={active.baseUrl}
              onChange={(e) => updateActive({ baseUrl: e.target.value })}
              placeholder={
                provider === "litellm" ? "https://your-litellm-proxy/v1" : info.defaultBaseUrl
              }
              className="font-mono"
            />
          </div>
        </div>

        <p className="border-t pt-4 text-sm font-semibold">
          1 · Research — top 20 websites, benchmarked
        </p>
        {provider === "openrouter" && (
          <ModelField
            id={`${ids}-search-model`}
            label="Top websites (web search)"
            value={active.searchModel ?? ""}
            onChange={(searchModel) => updateActive({ searchModel })}
            listId={`${ids}-models`}
            byId={byId}
            picks={OPENROUTER_SEARCH_PICKS}
            placeholder={`Empty = the research model (${active.model.trim() || "none"})`}
            help={
              webEngine(active.searchModel?.trim() || active.model) === "native"
                ? "Uses the model’s own web search; the first 20 websites it cites, in order, are the keyword’s top websites."
                : "This model has no web search of its own, so OpenRouter’s Exa search is used."
            }
          />
        )}
        <div className="space-y-1.5">
          <Label
            htmlFor={`${ids}-model`}
            className="text-xs uppercase tracking-wide text-muted-foreground"
          >
            Research model
          </Label>
          <p className="text-xs text-muted-foreground">
            Benchmarks the top websites (reads their pages); also used by Test connection and PDP
            research.
          </p>
          <Input
            id={`${ids}-model`}
            list={`${ids}-models`}
            value={active.model}
            onChange={(e) => updateActive({ model: e.target.value })}
            placeholder="Type or pick a model id"
            className="font-mono"
          />
          <datalist id={`${ids}-models`}>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </datalist>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {modelsError
              ? modelsError
              : models.length > 0
                ? `${models.length} models available from ${info.label}${byId.get(active.model.trim()) ? ` · ${formatPrice(byId.get(active.model.trim())) ?? "price not published"}${formatPrice(byId.get(active.model.trim())) ? " per 1M tokens" : ""}` : ""}`
                : needsKey && !active.apiKey.trim()
                  ? `Enter your ${info.keyLabel} to load the model list.`
                  : "Loading the model list…"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={status?.kind === "busy"}
            onClick={() => void runTest()}
          >
            Test connection
          </Button>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={settings.remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-4"
            />
            Remember on this device
          </label>
          {status && (
            <span
              role={status.kind === "error" ? "alert" : "status"}
              className={
                status.kind === "ok"
                  ? "text-sm text-emerald-700 dark:text-emerald-400"
                  : status.kind === "error"
                    ? "text-sm text-destructive"
                    : "text-sm text-muted-foreground"
              }
            >
              {status.text}
            </span>
          )}
        </div>
        {!settings.remember && active.apiKey && (
          <p className="text-xs text-muted-foreground">
            Not saved — you will need to enter the key again after reloading the page.
          </p>
        )}

        {provider === "openrouter" && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              Quick picks · live prices from OpenRouter, US dollars per 1M tokens
            </p>
            <div
              className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5"
              role="group"
              aria-label="Quick model picks"
            >
              {OPENROUTER_QUICK_PICKS.map((id, index) => {
                const model = byId.get(id);
                const selected = active.model.trim() === id;
                const price = formatPrice(model);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateActive({ model: id })}
                    className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                      selected ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      {index === 0 && <Badge variant="secondary">Default</Badge>}
                      <span className="text-sm font-semibold">
                        {model ? model.name.replace(/^[^:]+:\s*/, "") : id}
                      </span>
                    </span>
                    <span className="mt-1 block font-mono text-muted-foreground">
                      {price ?? (models.length > 0 ? "not in the current list" : "price loading…")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <section aria-label="Design models" className="space-y-3 border-t pt-4">
          <p className="text-sm font-semibold">2 · Design — three models, two designs each</p>
          <div className="grid gap-3 md:grid-cols-3">
            {Array.from({ length: SEARCH_DESIGN_MODEL_SLOTS }, (_, i) => (
              <ModelField
                key={i}
                id={`${ids}-design-${i}`}
                label={`Design model ${i + 1}`}
                value={active.designModels?.[i] ?? ""}
                onChange={(value) => {
                  const next = Array.from(
                    { length: SEARCH_DESIGN_MODEL_SLOTS },
                    (_, j) => active.designModels?.[j] ?? "",
                  );
                  next[i] = value;
                  updateActive({ designModels: next });
                }}
                listId={`${ids}-models`}
                byId={byId}
                picks={provider === "openrouter" ? [DEFAULT_SEARCH_DESIGN_MODELS[i]!] : []}
                placeholder="Empty = not used"
                help={
                  i === 0
                    ? "Designs two of the six search filter UIs; also designs PDP’s “Generate 5 Concepts”."
                    : "Designs two of the six search filter UIs."
                }
              />
            ))}
          </div>
        </section>

        <section aria-label="Recommendation model" className="space-y-3 border-t pt-4">
          <p className="text-sm font-semibold">3 · Recommend — one design</p>
          <ModelField
            id={`${ids}-judge-model`}
            label="Recommends one design"
            value={active.judgeModel ?? ""}
            onChange={(judgeModel) => updateActive({ judgeModel })}
            listId={`${ids}-models`}
            byId={byId}
            picks={provider === "openrouter" ? OPENROUTER_JUDGE_PICKS : []}
            placeholder="Empty = no recommendation"
            help="Compares the checked designs and picks one, with its reasons."
          />
        </section>
      </CardContent>
    </Card>
  );
}
