# @proply/mcp

Give your AI agents persistent memory of every GTM relationship.

Proply is the CRM for GTM agents — not for humans. This MCP server connects Claude Desktop, Cursor, and any MCP client to Proply's memory layer so your agents can query relationship context, check pipeline stage, search meeting history, and read CRM signals before acting.

## What it does

Your agent gets full access to Proply's relationship memory:

**Memory & Contacts**

| Tool | What it does |
|---|---|
| `search_contacts` | Find contacts by name, email, or company — with pipeline stage and connection score |
| `get_contact` | Get a contact's full profile: stage, ICP score, last activity, enrichment |
| `create_contact` | Add a new contact to memory |
| `search_meeting_notes` | Search Fireflies / Fathom / Granola transcripts by topic or person |
| `search_crm` | Query connected HubSpot or Pipedrive for existing deals and contacts |
| `create_crm_deal` | Push a deal into connected CRM |

**Documents & Proposals** *(optional — only visible if your agent needs them)*

| Tool | What it does |
|---|---|
| `create_proposal` | Generate a proposal for a contact — context is pulled from their memory automatically |
| `send_for_signing` | Send a document for e-signature |
| `get_signing_status` | Check signing status |
| `list_documents` | List recent documents |
| `export_pdf` | Get a PDF download link |

## Why this exists

GTM agents need relationship context before they act. Without it:

- An outbound agent sequences contacts who already had a sales call
- A proposal agent writes generic copy when the meeting transcript is sitting in Fireflies
- A follow-up agent treats a warm lead the same as a cold one

With Proply memory connected, an agent can ask:

> "What do I know about John at Acme Corp before I reach out?"

And get back: pipeline stage, ICP score, last meeting summary, number of website visits, email history, and whether they've ever been in a sequence.

## Setup

### 1. Get your API credentials

Sign in at [goproply.com](https://goproply.com) → Settings → API Keys → Create key. You get a `PROPLY_API_KEY` and `PROPLY_WORKSPACE_ID`.

### 2. Add to Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "proply": {
      "command": "npx",
      "args": ["-y", "@proply/mcp"],
      "env": {
        "PROPLY_API_KEY": "your_api_key",
        "PROPLY_WORKSPACE_ID": "your_workspace_id"
      }
    }
  }
}
```

### 3. Add to Cursor

Cursor Settings → MCP → Add Server:

```json
{
  "proply": {
    "command": "npx",
    "args": ["-y", "@proply/mcp"],
    "env": {
      "PROPLY_API_KEY": "your_api_key",
      "PROPLY_WORKSPACE_ID": "your_workspace_id"
    }
  }
}
```

Restart and the tools appear automatically.

## Example agent prompts

> "Check what we know about Sarah at Stripe before I reach out — what stage is she at and when did we last talk?"

> "Search my meeting notes from last week for anyone who mentioned budget concerns."

> "Find all contacts in the evaluating stage at Series B companies."

> "Create a deal in HubSpot for Acme Corp, $24k, linked to John's contact."

## How pipeline stages work

Every contact in Proply has a `pipeline_stage` that is computed automatically from activity signals across all connected tools:

| Stage | Meaning | Signals |
|---|---|---|
| `identified` | In memory, no engagement | — |
| `aware` | Low-intent signal in last 30 days | Website visit, email opened, LinkedIn view |
| `interested` | Medium-intent signal in last 30 days | Email reply, LinkedIn DM, content download |
| `evaluating` | High-intent signal in last 60 days | Meeting, pricing visit, positive outbound reply |
| `client` | Signed, won, or paid — permanent | Signed, deal won, payment |

Stages decay automatically when the recency window expires. You never have to manually update a stage.

## Environment variables

| Variable | Required | Default |
|---|---|---|
| `PROPLY_API_KEY` | Yes | — |
| `PROPLY_WORKSPACE_ID` | Yes | — |
| `PROPLY_API_URL` | No | `https://api.goproply.com` |

## Architecture

See [proply/research](https://github.com/bennetglinder1/proply-go-to-market-crm) for the full signal architecture, identity resolution spec, and pipeline stage model.

See [proply/lite](https://github.com/bennetglinder1/proply-lite) for a self-hostable reference implementation.

## License

MIT
