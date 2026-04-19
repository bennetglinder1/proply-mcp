#!/usr/bin/env node

/**
 * Proply MCP Server
 *
 * Exposes the Proply AI agent as tools for Claude Desktop, Cursor, and any MCP client.
 * Create proposals, send for signing, manage contacts — all from natural language.
 *
 * Required env vars:
 *   PROPLY_API_KEY        — Your Proply API key (Settings → API Keys)
 *   PROPLY_WORKSPACE_ID   — Your workspace ID (returned when creating an API key)
 *
 * Optional env vars:
 *   PROPLY_API_URL         — API base URL (default: https://api.goproply.com)
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { validateConfig, get, post, patch, del, agentChat, WORKSPACE_ID } from "./client.js";

// ---------------------------------------------------------------------------
// Validate env before starting
// ---------------------------------------------------------------------------
validateConfig();

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------
const server = new McpServer({
  name: "proply",
  version: "0.1.0",
  description: "Proply — AI proposals with professional design. Create proposals, send for signing, manage contacts.",
});

// ---------------------------------------------------------------------------
// TOOL: create_proposal
// ---------------------------------------------------------------------------
server.tool(
  "create_proposal",
  "Create a professionally designed proposal. Describe the client, project, and budget — Proply picks a template, writes the content, and handles the layout. Returns a link to the finished proposal.",
  {
    description: z
      .string()
      .describe(
        "Full context for the proposal: client name, project details, services offered, budget, timeline, and any other relevant information. The more detail, the better the proposal."
      ),
    proposal_name: z
      .string()
      .optional()
      .describe("Optional name for the proposal. Auto-generated if omitted."),
    template_id: z
      .string()
      .optional()
      .describe(
        "Pin a specific template ID. If omitted, Proply picks the best match from your templates."
      ),
  },
  async ({ description, proposal_name, template_id }) => {
    const result = await agentChat(
      template_id
        ? `Create a proposal using template ${template_id}: ${description}`
        : `Create a proposal: ${description}`,
      { proposal_name }
    );

    return {
      content: [
        {
          type: "text",
          text: result.response || "Proposal created.",
        },
        ...(result.links?.view
          ? [{ type: "text", text: `\n\nView: ${result.links.view}` }]
          : []),
        ...(result.links?.pdf
          ? [{ type: "text", text: `PDF: ${result.links.pdf}` }]
          : []),
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: create_template
// ---------------------------------------------------------------------------
server.tool(
  "create_template",
  "Create a new reusable template. Describe what kind of template you need (e.g. 'web development proposal template') and Proply builds it with page layouts and variable placeholders.",
  {
    name: z.string().describe("Template name (e.g. 'Social Media Management Proposal')"),
    type: z
      .enum(["proposal", "whitepaper", "document", "report", "contract"])
      .describe("Template type"),
    description: z
      .string()
      .optional()
      .describe("Description of what this template is for. Helps the agent design it better."),
  },
  async ({ name, type, description }) => {
    const message = description
      ? `Create a ${type} template called "${name}": ${description}`
      : `Create a ${type} template called "${name}"`;

    const result = await agentChat(message);

    return {
      content: [{ type: "text", text: result.response || `Template "${name}" created.` }],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: list_documents
// ---------------------------------------------------------------------------
server.tool(
  "list_documents",
  "List recent documents in your workspace. Returns document names, statuses, and links.",
  {
    type: z
      .enum(["proposal", "whitepaper", "asset"])
      .optional()
      .describe("Filter by document type"),
    limit: z.number().optional().describe("Max number of documents to return (default 20)"),
  },
  async ({ type, limit }) => {
    const query = {};
    if (type) query.type = type;
    if (limit) query.limit = String(limit);

    const data = await get("/api/documents", query);

    const docs = data.documents || [];
    if (docs.length === 0) {
      return { content: [{ type: "text", text: "No documents found." }] };
    }

    const list = docs
      .map(
        (d) =>
          `- **${d.name}** (${d.status || "draft"}) — ID: ${d.id}${d.share_url ? `\n  Share: ${d.share_url}` : ""}`
      )
      .join("\n");

    return {
      content: [{ type: "text", text: `Found ${docs.length} documents:\n\n${list}` }],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: get_document
// ---------------------------------------------------------------------------
server.tool(
  "get_document",
  "Get details of a specific document including its content, variables, and status.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
  },
  async ({ document_id }) => {
    const doc = await get(`/api/documents/${document_id}`);

    const info = [
      `**${doc.name}**`,
      `Type: ${doc.type || "document"}`,
      `Status: ${doc.status || "draft"}`,
      `Created: ${doc.created_at}`,
      doc.share_url ? `Share URL: ${doc.share_url}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    return { content: [{ type: "text", text: info }] };
  }
);

// ---------------------------------------------------------------------------
// TOOL: export_pdf
// ---------------------------------------------------------------------------
server.tool(
  "export_pdf",
  "Export a document as a downloadable PDF. Returns the PDF URL.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
  },
  async ({ document_id }) => {
    const data = await post(`/api/documents/${document_id}/export/pdf`);

    return {
      content: [
        {
          type: "text",
          text: `PDF exported: ${data.pdf_url || data.url || "Export started. Check back shortly."}`,
        },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: create_share_link
// ---------------------------------------------------------------------------
server.tool(
  "create_share_link",
  "Create a public shareable link for a document.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
  },
  async ({ document_id }) => {
    const data = await post(`/api/documents/${document_id}/share-link`);

    return {
      content: [
        { type: "text", text: `Share link: ${data.share_url || data.shareUrl || data.url}` },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: list_templates
// ---------------------------------------------------------------------------
server.tool(
  "list_templates",
  "List available templates in your workspace. Use these to create proposals with a specific template.",
  {
    type: z
      .enum(["proposal", "whitepaper", "asset"])
      .optional()
      .describe("Filter by template type"),
  },
  async ({ type }) => {
    const query = {};
    if (type) query.type = type;

    const data = await get("/api/templates", query);

    const templates = data.templates || [];
    if (templates.length === 0) {
      return { content: [{ type: "text", text: "No templates found." }] };
    }

    const list = templates
      .map((t) => `- **${t.name}** (${t.type}) — ID: ${t.id}`)
      .join("\n");

    return {
      content: [
        { type: "text", text: `Found ${templates.length} templates:\n\n${list}` },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: get_template
// ---------------------------------------------------------------------------
server.tool(
  "get_template",
  "Get details of a specific template including its variables.",
  {
    template_id: z.string().describe("Template ID (UUID)"),
  },
  async ({ template_id }) => {
    const tmpl = await get(`/api/templates/${template_id}`);

    const vars = tmpl.variables || [];
    const varList =
      vars.length > 0
        ? "\n\nVariables:\n" +
          vars
            .map(
              (v) =>
                `- **${v.name || v.key}** (${v.type})${v.required ? " — required" : ""}`
            )
            .join("\n")
        : "";

    return {
      content: [
        {
          type: "text",
          text: `**${tmpl.name}** (${tmpl.type})\nStatus: ${tmpl.status || "draft"}${varList}`,
        },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: send_for_signing
// ---------------------------------------------------------------------------
server.tool(
  "send_for_signing",
  "Send a document for e-signature. Configures signers and sends signing request emails automatically.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
    signers: z
      .array(
        z.object({
          name: z.string().describe("Signer's full name"),
          email: z.string().describe("Signer's email address"),
          role: z
            .enum(["client", "sender"])
            .optional()
            .describe("Signer role (default: client)"),
        })
      )
      .describe("List of people who need to sign"),
    email_subject: z
      .string()
      .optional()
      .describe("Custom email subject line for the signing request"),
    email_body: z
      .string()
      .optional()
      .describe("Custom email body text"),
  },
  async ({ document_id, signers, email_subject, email_body }) => {
    // Step 1: Configure signing
    await post(`/api/documents/${document_id}/signing-config`, {
      signers: signers.map((s, i) => ({
        name: s.name,
        email: s.email,
        role: s.role || "client",
        order: i + 1,
      })),
    });

    // Step 2: Send for signing
    const sendBody = {};
    if (email_subject) sendBody.subject = email_subject;
    if (email_body) sendBody.body = email_body;

    await post(`/api/documents/${document_id}/signing/send`, sendBody);

    const signerNames = signers.map((s) => s.name).join(", ");
    return {
      content: [
        {
          type: "text",
          text: `Signing request sent to ${signerNames}. They'll receive an email with a link to sign the document.`,
        },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: get_signing_status
// ---------------------------------------------------------------------------
server.tool(
  "get_signing_status",
  "Check who has signed a document and who hasn't yet.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
  },
  async ({ document_id }) => {
    const data = await get(`/api/documents/${document_id}/signing/status`);

    const signers = data.signers || [];
    if (signers.length === 0) {
      return {
        content: [{ type: "text", text: "No signing configured for this document." }],
      };
    }

    const list = signers
      .map(
        (s) =>
          `- **${s.name}** (${s.email}) — ${s.status}${s.signed_at ? ` at ${s.signed_at}` : ""}`
      )
      .join("\n");

    return {
      content: [
        {
          type: "text",
          text: `Signing status: ${data.status || "pending"}\n\n${list}`,
        },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: search_contacts
// ---------------------------------------------------------------------------
server.tool(
  "search_contacts",
  "Search contacts in your workspace by name, email, or company.",
  {
    query: z.string().describe("Search term (name, email, or company)"),
  },
  async ({ query }) => {
    const data = await get("/api/contacts", { search: query });

    const contacts = data.contacts || [];
    if (contacts.length === 0) {
      return { content: [{ type: "text", text: `No contacts found for "${query}".` }] };
    }

    const list = contacts
      .map(
        (c) =>
          `- **${c.name}** — ${c.email}${c.company ? ` (${c.company})` : ""} — ID: ${c.id}`
      )
      .join("\n");

    return {
      content: [{ type: "text", text: `Found ${contacts.length} contacts:\n\n${list}` }],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: create_contact
// ---------------------------------------------------------------------------
server.tool(
  "create_contact",
  "Add a new contact to your workspace. Contacts are used for signing and personalizing proposals.",
  {
    name: z.string().describe("Contact's full name"),
    email: z.string().describe("Contact's email address"),
    company: z.string().optional().describe("Company name"),
    phone: z.string().optional().describe("Phone number"),
  },
  async ({ name, email, company, phone }) => {
    const body = { name, email };
    if (company) body.company = company;
    if (phone) body.phone = phone;

    const contact = await post("/api/contacts", body);

    return {
      content: [
        {
          type: "text",
          text: `Contact created: **${contact.name}** (${contact.email})${contact.company ? ` at ${contact.company}` : ""} — ID: ${contact.id}`,
        },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: get_contact
// ---------------------------------------------------------------------------
server.tool(
  "get_contact",
  "Get details of a specific contact.",
  {
    contact_id: z.string().describe("Contact ID (UUID)"),
  },
  async ({ contact_id }) => {
    const c = await get(`/api/contacts/${contact_id}`);

    const info = [
      `**${c.name}**`,
      `Email: ${c.email}`,
      c.company ? `Company: ${c.company}` : null,
      c.phone ? `Phone: ${c.phone}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    return { content: [{ type: "text", text: info }] };
  }
);

// ---------------------------------------------------------------------------
// TOOL: search_crm
// ---------------------------------------------------------------------------
server.tool(
  "search_crm",
  "Search your connected CRM (Pipedrive, HubSpot) for contacts, deals, or companies. Only works if a CRM integration is connected in Proply settings.",
  {
    query: z.string().describe("Search term — person name, company name, or deal title"),
  },
  async ({ query }) => {
    // Use the agent to search CRM since it handles the integration detection
    const result = await agentChat(`Search my CRM for "${query}"`);

    return {
      content: [{ type: "text", text: result.response || "No CRM results found." }],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: create_crm_deal
// ---------------------------------------------------------------------------
server.tool(
  "create_crm_deal",
  "Create a new deal in your connected CRM. Only works if a CRM integration is connected.",
  {
    title: z.string().describe("Deal title (e.g. 'Website Redesign - Acme Corp')"),
    value: z.number().optional().describe("Deal value/amount"),
    currency: z.string().optional().describe("Currency code (default: USD)"),
    contact_name: z
      .string()
      .optional()
      .describe("Name of existing CRM contact to link to this deal"),
  },
  async ({ title, value, currency, contact_name }) => {
    let message = `Create a CRM deal titled "${title}"`;
    if (value) message += ` worth ${currency || "USD"} ${value}`;
    if (contact_name) message += ` linked to contact ${contact_name}`;

    const result = await agentChat(message);

    return {
      content: [{ type: "text", text: result.response || `Deal "${title}" created.` }],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: search_meeting_notes
// ---------------------------------------------------------------------------
server.tool(
  "search_meeting_notes",
  "Search meeting transcripts and notes from Granola, Fireflies, or Fathom. Only works if a meeting notes integration is connected in Proply settings.",
  {
    query: z
      .string()
      .describe("Search query — client name, topic, or keywords from the meeting"),
    limit: z.number().optional().describe("Max results to return (default 5)"),
  },
  async ({ query, limit }) => {
    let message = `Search my meeting notes for "${query}"`;
    if (limit) message += ` (show up to ${limit} results)`;

    const result = await agentChat(message);

    return {
      content: [
        { type: "text", text: result.response || "No meeting notes found." },
      ],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: update_document
// ---------------------------------------------------------------------------
server.tool(
  "update_document",
  "Update a document's name or variable values.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
    name: z.string().optional().describe("New document name"),
    variables: z
      .record(z.string())
      .optional()
      .describe("Updated variable values as key-value pairs"),
  },
  async ({ document_id, name, variables }) => {
    const body = {};
    if (name) body.name = name;
    if (variables) body.variables = variables;

    await patch(`/api/documents/${document_id}`, body);

    return {
      content: [{ type: "text", text: `Document ${document_id} updated.` }],
    };
  }
);

// ---------------------------------------------------------------------------
// TOOL: delete_document
// ---------------------------------------------------------------------------
server.tool(
  "delete_document",
  "Permanently delete a document.",
  {
    document_id: z.string().describe("Document ID (UUID)"),
  },
  async ({ document_id }) => {
    await del(`/api/documents/${document_id}`);

    return {
      content: [{ type: "text", text: `Document ${document_id} deleted.` }],
    };
  }
);

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
const transport = new StdioServerTransport();
await server.connect(transport);
