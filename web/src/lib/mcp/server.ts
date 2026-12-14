import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { APP_VERSION } from "../version";
import { firestoreFor, oauthConfig, oauthErrorResponse } from "./config";
import { verifyAccessToken } from "./oauth";
import { registerWorkoutTools } from "./tools";
import { WorkoutStore } from "./workout-store";

const INSTRUCTIONS =
  "Workout Tracker: the user's strength-training programs, logged workouts, PRs, exercise library and body measurements. " +
  "Weights are in pounds. Read with list_programs / get_program_week / list_sessions before changing anything. " +
  "Exercise names must match the library (list_exercises). Confirm with the user before deleting a logged workout.";

// One stateless MCP request: authenticate the bearer token, then serve the request with a fresh
// server bound to that user. Nothing is kept between requests (it runs as a serverless function).
export async function handleMcpRequest(req: Request): Promise<Response> {
  let cfg;
  try {
    cfg = oauthConfig(req);
  } catch (err) {
    return oauthErrorResponse(err);
  }
  const caller = verifyAccessToken(req.headers.get("authorization"), cfg);
  if (!caller) {
    return Response.json(
      { error: "invalid_token", error_description: "Sign in again: the access token is missing, invalid or expired" },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${cfg.origin}/.well-known/oauth-protected-resource/api/mcp"`,
        },
      },
    );
  }
  const server = new McpServer({ name: "workout-tracker", version: APP_VERSION }, { instructions: INSTRUCTIONS });
  registerWorkoutTools(server, new WorkoutStore(firestoreFor(caller.idToken), caller.uid));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}
