#!/usr/bin/env node
/**
 * This file is part of mcp-obsidian.
 *
 * mcp-obsidian - Filesystem-based MCP server for an Obsidian vault
 *
 * @author    Neveu Grégor <contact.neveugregor@proton.me>
 * @copyright 2026 Neveu Grégor
 * @license   CeCILL-B Free Software License Agreement
 *
 * Governed by the CeCILL-B license under French law — http://www.cecill.info
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs";
import * as path from "path";

const VAULT_BASE: string = process.env.OBSIDIAN_VAULT ?? "";
if (!VAULT_BASE) {
  console.error(
    "❌ OBSIDIAN_VAULT is required: set it to the absolute path of your Obsidian vault."
  );
  process.exit(1);
}
const DEFAULT_MAX_CHARS = 8000;
const DEFAULT_CONTEXT_CHARS = 200;
const DEFAULT_MAX_RESULTS = 20;

function safeJoin(base: string, userPath: string): string {
  const baseResolved = path.resolve(base);
  const resolved = path.resolve(baseResolved, userPath);
  // Comparaison avec separateur final : un `startsWith(baseResolved)` nu laisserait
  // passer un repertoire frere partageant le meme prefixe (ex. baseResolved + "-evil").
  if (resolved !== baseResolved && !resolved.startsWith(baseResolved + path.sep)) {
    throw new Error("Chemin invalide : traversée de répertoire interdite");
  }
  return resolved;
}

function truncate(content: string, maxChars: number): string {
  if (content.length <= maxChars) return content;
  return content.slice(0, maxChars) + `\n…[tronqué : ${maxChars}/${content.length} chars]`;
}

const server = new Server(
  { name: "obsidian-mcp", version: "2.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "obsidian_read",
      description: "Lit une note du vault Obsidian avec troncation optionnelle",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Chemin relatif depuis la racine du vault (ex: wiki/cyber/sql-injection.md)",
          },
          max_chars: {
            type: "number",
            description: `Limite de caractères retournés (défaut: ${DEFAULT_MAX_CHARS})`,
          },
        },
        required: ["path"],
      },
    },
    {
      name: "obsidian_search",
      description: "Recherche un mot-clé dans les notes du vault, avec contexte tronqué par résultat",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Mot-clé à chercher (insensible à la casse)",
          },
          dir: {
            type: "string",
            description: "Restreindre la recherche à un sous-dossier (ex: wiki/cyber). Défaut: tout le vault",
          },
          max_results: {
            type: "number",
            description: `Nombre max de résultats (défaut: ${DEFAULT_MAX_RESULTS})`,
          },
          context_chars: {
            type: "number",
            description: `Chars de contexte autour du match par résultat (défaut: ${DEFAULT_CONTEXT_CHARS})`,
          },
        },
        required: ["query"],
      },
    },
    {
      name: "obsidian_write",
      description: "Écrit ou écrase une note du vault. Crée les dossiers parents si nécessaire",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Chemin relatif depuis la racine du vault",
          },
          content: {
            type: "string",
            description: "Contenu markdown complet de la note",
          },
        },
        required: ["path", "content"],
      },
    },
    {
      name: "obsidian_patch_frontmatter",
      description: "Modifie des champs du frontmatter YAML sans réécrire le corps de la note",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Chemin relatif depuis la racine du vault",
          },
          fields: {
            type: "object",
            description: "Champs à modifier. Valeurs acceptées : string, number, ou array de strings",
            additionalProperties: true,
          },
        },
        required: ["path", "fields"],
      },
    },
    {
      name: "obsidian_append",
      description: "Ajoute du contenu à la fin d'une note existante",
      inputSchema: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Chemin relatif depuis la racine du vault",
          },
          content: {
            type: "string",
            description: "Contenu markdown à ajouter",
          },
        },
        required: ["path", "content"],
      },
    },
    {
      name: "obsidian_list",
      description: "Liste les fichiers .md et sous-dossiers d'un répertoire du vault",
      inputSchema: {
        type: "object",
        properties: {
          dir: {
            type: "string",
            description: "Chemin relatif depuis la racine du vault. Vide = racine du vault",
          },
          recursive: {
            type: "boolean",
            description: "Lister récursivement les sous-dossiers (défaut: false)",
          },
        },
        required: [],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;

  try {
    switch (name) {

      case "obsidian_read": {
        const { path: notePath, max_chars = DEFAULT_MAX_CHARS } = args as any;
        const filepath = safeJoin(VAULT_BASE, notePath);
        if (!fs.existsSync(filepath)) {
          return { content: [{ type: "text", text: `❌ Introuvable : ${notePath}` }] };
        }
        const content = fs.readFileSync(filepath, "utf-8");
        return { content: [{ type: "text", text: truncate(content, max_chars) }] };
      }

      case "obsidian_search": {
        const {
          query,
          dir = "",
          max_results = DEFAULT_MAX_RESULTS,
          context_chars = DEFAULT_CONTEXT_CHARS,
        } = args as any;

        const searchRoot = dir ? safeJoin(VAULT_BASE, dir) : VAULT_BASE;
        const results: string[] = [];

        const walk = (dirPath: string) => {
          if (results.length >= max_results) return;
          const entries = fs.readdirSync(dirPath, { withFileTypes: true });
          for (const entry of entries) {
            if (results.length >= max_results) break;
            if (entry.name.startsWith(".")) continue;
            const fullPath = path.join(dirPath, entry.name);
            if (entry.isDirectory()) {
              walk(fullPath);
            } else if (entry.name.endsWith(".md")) {
              const content = fs.readFileSync(fullPath, "utf-8");
              const idx = content.toLowerCase().indexOf(query.toLowerCase());
              if (idx !== -1) {
                const start = Math.max(0, idx - 80);
                const end = Math.min(content.length, idx + context_chars);
                const excerpt = content.slice(start, end).replace(/\n+/g, " ").trim();
                const relPath = path.relative(VAULT_BASE, fullPath);
                results.push(`**${relPath}**\n  …${excerpt}…`);
              }
            }
          }
        };

        walk(searchRoot);
        const text = results.length
          ? `${results.length} résultat(s) pour "${query}" :\n\n${results.join("\n\n")}`
          : `Aucun résultat pour "${query}"`;
        return { content: [{ type: "text", text: text }] };
      }

      case "obsidian_write": {
        const { path: notePath, content } = args as any;
        const filepath = safeJoin(VAULT_BASE, notePath);
        fs.mkdirSync(path.dirname(filepath), { recursive: true });
        fs.writeFileSync(filepath, content, "utf-8");
        return { content: [{ type: "text", text: `✅ Écrit : ${notePath}` }] };
      }

      case "obsidian_patch_frontmatter": {
        const { path: notePath, fields } = args as any;
        const filepath = safeJoin(VAULT_BASE, notePath);
        if (!fs.existsSync(filepath)) {
          return { content: [{ type: "text", text: `❌ Introuvable : ${notePath}` }] };
        }

        let content = fs.readFileSync(filepath, "utf-8");
        const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
        if (!fmMatch) {
          return { content: [{ type: "text", text: `❌ Pas de frontmatter YAML dans : ${notePath}` }] };
        }

        let fm = fmMatch[1];
        const patched: string[] = [];

        for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
          let yamlValue: string;
          if (Array.isArray(value)) {
            yamlValue = `[${(value as string[]).join(", ")}]`;
          } else {
            yamlValue = String(value);
          }

          const lineRegex = new RegExp(`^(${key}:).*$`, "m");
          if (lineRegex.test(fm)) {
            fm = fm.replace(lineRegex, `$1 ${yamlValue}`);
          } else {
            fm += `\n${key}: ${yamlValue}`;
          }
          patched.push(`${key}=${yamlValue}`);
        }

        content = content.replace(/^---\n[\s\S]*?\n---/, `---\n${fm}\n---`);
        fs.writeFileSync(filepath, content, "utf-8");
        return { content: [{ type: "text", text: `✅ Patché (${patched.join(", ")}) dans ${notePath}` }] };
      }

      case "obsidian_append": {
        const { path: notePath, content } = args as any;
        const filepath = safeJoin(VAULT_BASE, notePath);
        if (!fs.existsSync(filepath)) {
          return { content: [{ type: "text", text: `❌ Introuvable : ${notePath}` }] };
        }
        fs.appendFileSync(filepath, "\n" + content, "utf-8");
        return { content: [{ type: "text", text: `✅ Contenu ajouté à ${notePath}` }] };
      }

      case "obsidian_list": {
        const { dir = "", recursive = false } = args as any;
        const listRoot = dir ? safeJoin(VAULT_BASE, dir) : VAULT_BASE;
        if (!fs.existsSync(listRoot)) {
          return { content: [{ type: "text", text: `❌ Dossier introuvable : ${dir || "(racine)"}` }] };
        }

        const items: string[] = [];

        const listDir = (dirPath: string) => {
          const entries = fs.readdirSync(dirPath, { withFileTypes: true })
            .filter(e => !e.name.startsWith("."))
            .sort((a, b) => {
              if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
              return a.name.localeCompare(b.name);
            });

          for (const entry of entries) {
            const relPath = path.relative(VAULT_BASE, path.join(dirPath, entry.name));
            if (entry.isDirectory()) {
              items.push(`📁 ${relPath}/`);
              if (recursive) listDir(path.join(dirPath, entry.name));
            } else if (entry.name.endsWith(".md")) {
              items.push(relPath);
            }
          }
        };

        listDir(listRoot);
        return { content: [{ type: "text", text: items.length ? items.join("\n") : "Dossier vide." }] };
      }

      default:
        return { content: [{ type: "text", text: `❌ Outil inconnu : ${name}` }] };
    }
  } catch (err: any) {
    return { content: [{ type: "text", text: `❌ Erreur : ${err.message}` }] };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("obsidian-mcp v2 démarré ✅");
}

main().catch((e) => {
  console.error("Erreur fatale:", e);
  process.exit(1);
});
