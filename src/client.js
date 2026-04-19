/**
 * Proply API Client
 * Thin HTTP wrapper that handles auth, workspace context, and error handling.
 */

const API_URL = process.env.PROPLY_API_URL || "https://api.goproply.com";
const API_KEY = process.env.PROPLY_API_KEY;
const WORKSPACE_ID = process.env.PROPLY_WORKSPACE_ID;

export function validateConfig() {
  if (!API_KEY) {
    throw new Error(
      "PROPLY_API_KEY is required. Get yours at goproply.com → Settings → API Keys"
    );
  }
  if (!WORKSPACE_ID) {
    throw new Error(
      "PROPLY_WORKSPACE_ID is required. You get this when creating an API key."
    );
  }
}

async function request(method, path, { body, query } = {}) {
  const url = new URL(path, API_URL);

  // Always attach workspaceId to GET requests
  if (method === "GET") {
    url.searchParams.set("workspaceId", WORKSPACE_ID);
  }

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  // Always attach workspaceId to POST/PATCH bodies
  if (body && (method === "POST" || method === "PATCH")) {
    body.workspaceId = body.workspaceId || WORKSPACE_ID;
  }

  const headers = {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
  };

  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let errorMessage;
    try {
      const err = await res.json();
      errorMessage = err.error || err.message || res.statusText;
    } catch {
      errorMessage = res.statusText;
    }
    throw new Error(`Proply API error (${res.status}): ${errorMessage}`);
  }

  // Some endpoints return empty 204
  if (res.status === 204) return { success: true };

  return res.json();
}

export function get(path, query) {
  return request("GET", path, { query });
}

export function post(path, body) {
  return request("POST", path, { body });
}

export function patch(path, body) {
  return request("PATCH", path, { body });
}

export function del(path) {
  return request("DELETE", path);
}

/**
 * Special handler for the assistant/chat endpoint which uses SSE streaming.
 * We collect the full response and return it as a single result.
 */
export async function agentChat(message, context) {
  const url = new URL(
    `/api/workspaces/${WORKSPACE_ID}/assistant/chat`,
    API_URL
  );

  const res = await fetch(url.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      message,
      context: context || undefined,
      workspaceId: WORKSPACE_ID,
    }),
  });

  if (!res.ok) {
    let errorMessage;
    try {
      const err = await res.json();
      errorMessage = err.error || err.message || res.statusText;
    } catch {
      errorMessage = res.statusText;
    }
    throw new Error(`Proply API error (${res.status}): ${errorMessage}`);
  }

  // Parse SSE stream and collect the response
  const text = await res.text();
  const lines = text.split("\n");

  let responseText = "";
  let actionsTaken = [];
  let links = {};

  for (const line of lines) {
    if (!line.startsWith("data: ")) continue;
    const data = line.slice(6);
    if (data === "[DONE]") break;

    try {
      const event = JSON.parse(data);

      if (event.type === "delta" && event.text) {
        responseText += event.text;
      } else if (event.type === "tool_call") {
        actionsTaken.push({
          type: event.tool,
          status: event.status,
          result: event.result,
        });
      } else if (event.type === "done" && event.links) {
        links = event.links;
      }
    } catch {
      // Skip malformed lines
    }
  }

  return { response: responseText, actions_taken: actionsTaken, links };
}

export { API_URL, WORKSPACE_ID };
