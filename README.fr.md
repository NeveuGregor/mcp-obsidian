# mcp-obsidian

*[🇬🇧 English](README.md) · 🇫🇷 Français*

Un serveur [MCP](https://modelcontextprotocol.io) **filesystem** pour un vault
[Obsidian](https://obsidian.md). Il lit et écrit les fichiers Markdown du vault
**directement sur le disque** — pas de plugin Obsidian, pas de Local REST API, pas
besoin qu'Obsidian tourne. Pointe-le sur un dossier et ton LLM peut parcourir et
éditer les notes.

## Pourquoi filesystem

La plupart des serveurs MCP Obsidian dialoguent avec le plugin communautaire
*Local REST API*, ce qui impose qu'Obsidian tourne avec le plugin activé.
`mcp-obsidian` s'en passe et opère sur le répertoire du vault lui-même — fonctionne
headless, en CI, ou sur un dossier synchronisé.

## Outils

| Outil | Description |
|-------|-------------|
| `obsidian_read` | Lit une note (avec troncation optionnelle) |
| `obsidian_search` | Recherche par mot-clé dans les notes, contexte tronqué par résultat ; scope sous-dossier optionnel |
| `obsidian_write` | Crée ou écrase une note (crée les dossiers parents) |
| `obsidian_append` | Ajoute du contenu à une note |
| `obsidian_patch_frontmatter` | Patche le frontmatter YAML d'une note |
| `obsidian_list` | Liste les fichiers `.md` et sous-dossiers d'un répertoire |

Tous les chemins sont **relatifs à la racine du vault** (ex.
`wiki/cyber/sql-injection.md`).

### Périmètre

Ce serveur est du **transport, rien de plus**. Il n'a aucune notion d'affirmation,
aucune détection de conflit, aucune politique de fusion — `obsidian_write` écrase,
le dernier qui écrit gagne. La gestion des contradictions, les conventions de notes
et l'étape de relecture humaine vivent une couche au-dessus, dans
[claude-obsidian-system](https://github.com/NeveuGregor/claude-obsidian-system).

## Installation

```bash
git clone https://github.com/NeveuGregor/mcp-obsidian.git
cd mcp-obsidian
npm install
npm run build      # compile le TypeScript vers dist/
```

## Configuration

Le chemin du vault est fourni via la variable d'environnement `OBSIDIAN_VAULT`
(chemin absolu). Le serveur s'arrête avec une erreur si elle n'est pas définie.

Enregistre-le auprès de Claude (CLI ou Desktop), ex. dans ta config MCP :

```json
{
  "mcpServers": {
    "obsidian": {
      "type": "stdio",
      "command": "node",
      "args": ["/chemin/absolu/vers/mcp-obsidian/dist/index.js"],
      "env": {
        "OBSIDIAN_VAULT": "/chemin/absolu/vers/ton/vault"
      }
    }
  }
}
```

## Prérequis

- Node.js 18+
- Un vault Obsidian (juste un dossier de fichiers Markdown)

## Lié

Ce serveur est la *couche MCP* d'une architecture de connaissance plus large —
**[claude-obsidian-system](https://github.com/NeveuGregor/claude-obsidian-system)** —
qui documente la conception du vault lui-même (LLM-Wiki + Zettelkasten + Evergreen)
et son articulation avec les skills et la mémoire de Claude Code.

## Licence

[CeCILL-B](LICENSE) (compatible BSD, droit français) — © 2026 Neveu Grégor.
