"use client";

// How to connect TradingView, plus what has arrived.
// Usage: <TradingViewCard alerts={snap.alerts ?? []} />
import { useEffect, useState } from "react";
import { RiFileCopyLine } from "@remixicon/react";
import { api, type BotAlert, type TradingViewInfo } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { fmtCurrency } from "@/lib/utils";

const RESULT = { filled: "up", ignored: "muted", rejected: "down" } as const;

export function TradingViewCard({ alerts }: { alerts: BotAlert[] }) {
  // undefined = loading, null = could not load
  const [info, setInfo] = useState<TradingViewInfo | null | undefined>(undefined);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
    api.tradingViewInfo().then(setInfo).catch(() => setInfo(null));
  }, []);

  return (
    <Card className="shrink-0">
      <CardHeader>
        <CardTitle>TradingView alerts</CardTitle>
        {info && <Badge variant={info.configured ? "up" : "muted"}>{info.configured ? "Set up" : "Not set up"}</Badge>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-body-regular text-text-secondary">
        {info === null && <p>Couldn&apos;t load the TradingView settings.</p>}
        {info && !info.configured && <p>Set TRADINGVIEW_SECRET on the API to turn this on.</p>}
        {info?.configured && (
          <>
            <ol className="list-decimal pl-5 flex flex-col gap-1">
              <li>In TradingView, create an alert, open Notifications and turn on Webhook URL. Paste the address below.</li>
              <li>Paste the message below as the alert message, and replace PASSPHRASE with your secret.</li>
              <li>This needs a paid TradingView plan, and this dashboard must be reachable from the internet.</li>
            </ol>
            <Copyable label="Webhook URL" text={origin + info.webhook_path} />
            <Copyable label="Alert message" text={info.template} />
          </>
        )}
        <div>
          <h4 className="text-body-semibold text-text-primary">Recent alerts</h4>
          {alerts.length === 0 ? (
            <p>None received yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-separator-border">
              {alerts.slice(-10).reverse().map((a, i) => (
                <li key={`${a.time}-${i}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
                  <Badge variant={RESULT[a.result] ?? "muted"}>{a.result}</Badge>
                  <span className="text-text-primary">
                    {a.action} {a.ticker}
                    {a.price != null && ` at ${fmtCurrency(a.price)}`}
                  </span>
                  <span className="ml-auto text-caption-1-regular text-text-tertiary tabular">
                    {new Date(a.time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </span>
                  <span className="basis-full break-words text-body-2-regular">{a.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Copyable({ label, text }: { label: string; text: string }) {
  const copy = async () => {
    try {
      // Undefined on plain http away from localhost.
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Couldn't copy", { description: "Select the text and copy it yourself." });
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption-1-medium text-text-tertiary">{label}</span>
        <Button size="sm" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
          <RiFileCopyLine aria-hidden /> Copy
        </Button>
      </div>
      <pre tabIndex={0} className="whitespace-pre-wrap break-all rounded-lg bg-background-secondary-default p-3 font-mono text-caption-1-regular text-text-primary">
        {text}
      </pre>
    </div>
  );
}
