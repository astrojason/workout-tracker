import { handleMcpRequest } from "@/lib/mcp/server";

// The MCP endpoint (Streamable HTTP, stateless). Add https://<site>/api/mcp as a custom connector.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handleMcpRequest;
export const GET = handleMcpRequest;
export const DELETE = handleMcpRequest;
