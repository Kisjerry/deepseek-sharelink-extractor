> Read in: [简体中文](./README.md) · **[English](./README.en.md)**
# DeepSeek Share-Link Extractor

Turn a `chat.deepseek.com` share link into an Obsidian vault — **verbatim**, split by topic, fully interlinked.

A portable agent instruction pack: one Markdown document plus three dependency-free Node scripts. No login, no API key, no summarization.

---

## The problem

A shared DeepSeek conversation arrives as one long, flat page. Dozens of Q&A turns are stacked together, the model's reasoning is interleaved with its answers, and copied text carries a platform watermark. Organizing it by hand goes wrong in two predictable ways: content gets dropped, or it gets quietly rewritten.

This pack fixes the process in four steps — and **proves** it at the end:

1. Fetch the full conversation, including the model's reasoning, from the public share API
2. Split it into topics and name them (the one step that needs judgment)
3. Write the vault: frontmatter, callouts, wikilinks, MOC index
4. Assert every fragment appears verbatim in its topic note — no pass, no delivery

## Features

- **No summaries, no rewrites** — the body text *is* the original text. `verify_vault.js` compares fragment by fragment; any truncation or paraphrase reports `MISS`.
- **Reasoning kept, but separated** — stored in collapsible callouts (`> [!quote]-`), never merged into the answer body and never discarded.
- **Platform-agnostic** — the instructions are plain Markdown with no YAML frontmatter and no skill-specific fields. Feed them to any agent.
- **Zero dependencies** — the three scripts use only `https`, `fs`, and `path` from the Node standard library. No `npm install`.
- **No authentication** — reads the public share endpoint; no account, cookie, or token.
- **Fallback included** — if the endpoint is blocked or changes, switch to extracting text from the rendered page and keep the same output contract.

## Repository layout

```text
deepseek-sharelink-extractor/
├── README.md                              # Bilingual (Chinese + English) documentation
├── README.en.md                           # This file — English only
├── LICENSE                                # Apache License 2.0
└── deepseek-extractor-portable/
    ├── DEEPSEEK-EXTRACTOR.md              # Instruction pack, Chinese output (scripts embedded)
    ├── DEEPSEEK-EXTRACTOR.en.md           # Instruction pack, English output (scripts embedded)
    └── scripts/
        ├── cn/                            # Chinese-output scripts
        │   ├── fetch_share.js             # Share link → share.json
        │   ├── build_vault.js             # Topics → Obsidian vault
        │   └── verify_vault.js            # Fragment-by-fragment verbatim check
        └── en/                            # English-output scripts
            ├── fetch_share.js
            ├── build_vault.js
            └── verify_vault.js
```

`DEEPSEEK-EXTRACTOR.md` and `scripts/cn/` are exact equivalents, as are `DEEPSEEK-EXTRACTOR.en.md` and `scripts/en/`: agents that can read and write files call the scripts directly; chat-only agents paste the Markdown pack as-is. The embedded code blocks are identical to the corresponding files.

The two packs differ only in output language. `scripts/cn/` writes Chinese scaffolding (`00 总览.md`, `## 提问（用户原话）`, `> [!question] 用户`); `scripts/en/` writes English scaffolding (`00 Overview.md`, `## Question (verbatim)`, `> [!question] User`). Topic titles, folder names, and frontmatter values always follow whatever you put in `topics.json`.

## Requirements

- **Node.js 18+** (standard library only)
- An agent that can run commands and write files — Claude Code, Cursor, Cline, Codex CLI, Gemini CLI, Trae, or similar
- An Obsidian vault as the destination (callouts, wikilinks, and frontmatter are Obsidian syntax; other Markdown tools will read the files but render the syntax as plain text)

## Usage

### Option 1 — Hand it to a file-capable agent (recommended)

```bash
git clone https://github.com/Kisjerry/deepseek-sharelink-extractor.git
cp deepseek-sharelink-extractor/deepseek-extractor-portable/DEEPSEEK-EXTRACTOR.en.md ./AGENTS.md
```

`AGENTS.md`, `CLAUDE.md`, and `GEMINI.md` all work as filenames — pick whichever your agent reads. Then just send the link:

> Organize this shared conversation into an Obsidian vault: https://chat.deepseek.com/share/xxxxxxxx

The agent runs fetch → split → build → verify and reports the message count, character count, and resulting file tree.

### Option 2 — Run the scripts yourself

```bash
# 1. Fetch (accepts a full URL or a bare share_id)
node scripts/en/fetch_share.js https://chat.deepseek.com/share/xxxxxxxx ./tmp/share.json

# 2. Generate a topic draft
node scripts/en/build_vault.js ./tmp/share.json ./out
#    → writes ./out/topics.draft.json; edit titles, folders, tags, descriptions

# 3. Build the vault from your edited draft
node scripts/en/build_vault.js ./tmp/share.json ./out ./out/topics.draft.json

# 4. Verify verbatim integrity (must print ALL OK)
node scripts/en/verify_vault.js ./tmp/share.json ./out ./out/topics.draft.json
```

On success, the fetch step prints a summary:

```text
share_id: xxxxxxxx
messages: 42 (user 21 / assistant 21)
fragments: 63, characters: 48213
written: .../tmp/share.json
metadata: .../tmp/share.meta.json
```

> `build_vault.js` **deletes and rebuilds** the output directory. Point it at an empty path, or back up first.

### Option 3 — Chat-only agent

Paste the entire contents of `DEEPSEEK-EXTRACTOR.en.md` as a system prompt or first message. The workflow is unchanged; only the file-writing step degrades — the agent emits file contents that you save yourself.

## Output contract

```text
<series-name>/
├── 00 总览.md
├── 01 <folder-name>/
│   ├── 01 <topic-title>.md
│   └── 02 <topic-title>.md
└── 02 <folder-name>/
    └── 03 <topic-title>.md
```

Folder names, topic titles, `series`, and `tags` all come from your `topics.json`, so they can be in any language. The surrounding scaffolding — the overview filename, section headings, and callout labels — is currently Chinese, because the builder is opinionated about structure:

| Piece | Generated as |
|---|---|
| Index file | `00 总览.md` (fixed name) |
| Note title | `# <no> <topic-title>` |
| Section headings | `## 提问（用户原话）` / `## 回答（AI 原文）` |
| Question callout | `> [!question] 用户` |
| Reasoning callout | `> [!quote]- AI 思考过程（点击展开）` (collapsed) |
| Abstract callout | `> [!abstract] 主题定位` + navigation line |
| Footer | message range, source link, verbatim-transcription note |

Every topic note contains:

- **Frontmatter** — `title`, `aliases`, `type`, `series`, `order`, `source`, `source_title`, `message_range`, `collected`, `tags`, `related`
- **Question** — the user's exact words, unedited
- **Answer** — the model's reasoning in a collapsible callout; the answer body verbatim, with all headings demoted one level so they don't compete with the file hierarchy (matched code fences are skipped)
- **Navigation** — a link back to the MOC plus previous/next wikilinks
- **Footer** — message range, source link, and an explicit "transcribed verbatim, not rewritten" note

The MOC index holds a topic map table, a per-topic guided index, the file tree, and keywords.

The platform watermark (`This response is AI-generated, for reference only.`) is a UI artifact. It is not copied into every note — it is disclosed once in the overview.

## topics.json

Splitting topics is the only step that needs human judgment. The script drafts it; you refine it:

```json
{
  "series": "Gesture and spatial input",
  "source_url": "https://chat.deepseek.com/share/<id>",
  "collected": "2026-12-25",
  "base_tags": ["gesture-input", "conversation-notes"],
  "keywords": ["#gesture-input", "#multimodal"],
  "folders": [
    {
      "name": "01 Input paradigms",
      "topics": [
        {
          "no": "01",
          "file": "01 Input layering and gesture's niche",
          "title": "Input layering and gesture's niche",
          "tags": ["input-paradigm"],
          "desc": "One sentence, traceable to a phrase in that turn's reply",
          "msgs": [0, 1]
        }
      ]
    }
  ]
}
```

`msgs` is an inclusive message index range and must cover every message of that topic. A multi-turn follow-up may be merged into a single topic.

Hard rules for splitting:

- One Q&A turn is one topic. If a reply is already a standalone document (design doc, report), it becomes its own note titled with its own top-level heading.
- Titles name the substance. No placeholder titles like "Turn 3" or "Conversation notes".
- Three to five top-level folders, advancing through conceptual layers; two to four notes per folder.
- `desc` is lifted from the reply — never invented.
- Filename = two-digit order + space + topic name, with `/ \ : * ? " < > |` stripped.
- `tags` and `keywords` come from recurring concepts in the source, not from your own vocabulary.

## How verification works

`verify_vault.js` normalizes each fragment before comparing:

- strips callout / quote prefixes (`>`)
- strips heading markers (`#`), tolerating the one-level demotion
- collapses whitespace and drops blank lines

The normalized original must then appear **verbatim** inside its topic file:

```text
ALL OK 12/12 topic files, 36 fragments matched verbatim
```

Any `FAILED` or `MISS` line means a fragment was rewritten, truncated, or misplaced — fix it before delivering. The process exits non-zero on failure, so it can gate a CI run.

## When the fetch fails

The endpoint can return a non-200 status, non-JSON (risk-control page), or an error code. The fallback is to read the rendered page in a browser:

| Content | Selector |
|---|---|
| Message container | `.ds-message` |
| Assistant answer body | `.ds-assistant-message-main-content` |
| Reasoning trace | `.ds-think-content` |

Assemble a JSON file structurally identical to `share.json`, then run steps 2–4 unchanged:

```json
{ "data": { "biz_data": { "title": "...", "messages": [
  { "role": "USER", "fragments": [ { "type": "REQUEST", "content": "..." } ] },
  { "role": "ASSISTANT", "fragments": [
      { "type": "THINK", "content": "..." },
      { "type": "RESPONSE", "content": "..." } ] }
] } } }
```

A failed fetch does not relax the contract — an extract of the link is not an acceptable substitute for the conversation.

## Limitations

- DeepSeek share links only; no export path for other chat platforms
- Depends on the current public endpoint and page DOM class names — a platform redesign may break it; use the fallback above
- No incremental updates: every run rebuilds the whole output directory
- Text fragments only — images and attachments are not handled
- The `scripts/cn/` variant emits Chinese console output and Chinese scaffolding; use `scripts/en/` (or `DEEPSEEK-EXTRACTOR.en.md`) for English output
- Topic splitting is not automated — the script only drafts it; a human must confirm titles and folder structure

## FAQ

**Can I extract someone else's share link?**
If the link is publicly readable without login, yes. Respect the author's rights and the platform's terms.

**Will it overwrite my existing notes?**
Yes — `build_vault.js` rebuilds the target directory. Use an empty path or back up first.

**Why insist on the verification step?**
Because "verbatim" is the only claim worth making, and it is the easiest one to violate invisibly: punctuation, list markers, and code-block indentation can change meaning while looking identical.

**Is the output Obsidian-only?**
The files are plain Markdown; frontmatter and callouts simply stop rendering as metadata and styled boxes elsewhere, and `[[wikilinks]]` lose their linking behavior.

**Does it modify the source conversation?**
No. The share endpoint is read-only.

## License

Apache License 2.0 — see [LICENSE](LICENSE).

## Credits

Extracted from a project skill (`deepseek-extractor`) and repackaged as a platform-neutral instruction bundle so it can move between agent tools without losing the output contract.
