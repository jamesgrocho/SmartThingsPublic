# Tablekeep

A small relational database app: bases, tables, typed fields, linked records, formulas and rollups, shown as a grid, board, calendar or gallery. It backs up to Google Drive.

It is an original app with its own name, code and look. It was built from the general features of this kind of tool, not from another product's code.

It runs as a Claude artifact. The page needs these capabilities: `db` (storage), `mcp` for the Google Drive connector (`search_files`, `create_file`, `download_file_content`), `downloads`, `ui` and `desktop`.

| File | What it does |
| --- | --- |
| `core.js` | Field types, formulas, filters, CSV and the backup format. No page or network code. |
| `drive.js` | Uploads, checks, lists and reads backups in Google Drive |
| `app.js` | Saving, undo and the interface |
| `test.js` | Tests for `core.js`: `node --test tablekeep/test.js` |

## Limits

- 1,000 records in a table, and 25,000 stored records in all.
- Automatic backups run only while the page is open.
- No attachments, automations, public forms or per-person permissions.
