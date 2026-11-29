import { createMcpHandler } from "agents/mcp/server";
import { setResourcesNotifier } from "./notifications";
import { createServer } from "./server";

// Built once so notifications can reach a subscriptions/listen stream owned by
// this handler. The server factory still runs per request.
export const handler = createMcpHandler(createServer);

setResourcesNotifier(() => handler.notify.resourcesChanged());
