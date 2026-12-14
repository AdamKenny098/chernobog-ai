import { authenticatePersonalAssistanceMobileRequest } from "@chernobog/personal-assistance";
import { handleGateway } from "@/lib/unification/gateway.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ module: string[] }> };

async function route(request: Request, context: Context) {
  const { module } = await context.params;
  return handleGateway(request, module, authenticatePersonalAssistanceMobileRequest);
}

export { route as GET, route as POST, route as PUT, route as DELETE };
