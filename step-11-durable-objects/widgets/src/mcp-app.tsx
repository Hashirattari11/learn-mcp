import { App, applyHostStyleVariables, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { useEffect, useState } from "react";

export function useMcpApp(name: string) {
  const [app, setApp] = useState<App | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const instance = new App({ name, version: "1.0.0" }, {});
    const onContext = (ctx: McpUiHostContext | undefined) => {
      if (!ctx) return;
      document.documentElement.classList.toggle("dark", ctx.theme === "dark");
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    };
    instance.onhostcontextchanged = onContext;
    instance
      .connect()
      .then(() => {
        onContext(instance.getHostContext());
        setApp(instance);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [name]);

  return { app, error };
}

export function parseToolResult<T>(result: unknown): T | null {
  if (!result || typeof result !== "object") return null;
  const r = result as { content?: Array<{ type?: string; text?: string }>; structuredContent?: unknown };
  if (r.structuredContent && typeof r.structuredContent === "object") {
    return r.structuredContent as T;
  }
  const text = r.content?.find((c) => c.type === "text")?.text;
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    // Sometimes the text is "summary\n{json}"
    const idx = text.indexOf("\n{");
    if (idx >= 0) {
      try { return JSON.parse(text.slice(idx + 1)) as T; } catch { return null; }
    }
    return null;
  }
}
