# Architecture

- `src/App.tsx` composes the shell, router, and feature pages.
- `src/app/registry.ts` defines module IDs, names, categories, descriptions, icons, and routes. Sidebar links, route registration, search, and radial navigation use this registry.
- `src/app/shortcuts.ts` owns global keyboard listeners and editable-target checks. `src/app/Radial.tsx` owns pointer selection and the category and feature menus.
- `src/features/` contains the working foundation pages and reusable attachment actions.
- `src/data/db.ts` defines the versioned Dexie database. `library.ts` owns record queries, attachments, and soft deletion. `backup.ts` owns snapshot export, validation, and atomic merge.

## Records and attachments

Records have stable IDs, a module ID, a title, a creation date, a nullable deletion timestamp, and JSON payload. This generic table establishes the shared service contract. Module-specific data models are deferred.

Attachments store a Blob and its metadata alongside the parent record and module IDs. Trashing a record keeps its attachments and hides them from normal queries. Restoring the parent reveals its active attachments again. Attachments individually moved to Trash retain their independent deletion timestamps.

The reusable attachment actions support downloading any stored file and previewing images, audio, video, and PDFs when the browser can display the format. Other files are available for download.

## Backup

Export reads all tables in one snapshot and encodes file content as Base64. The backup carries the format version and database schema version. Restore validates the file and parent references before offering import, then adds new records in one write transaction. A conflict aborts the import. The last export timestamp is tracked in database metadata when a backup download is initiated. Backup files are prepared in memory, so large collections take more memory and time.


## Checklist in schema version 2

Checklist tasks, subtasks, categories, and tags are stored in the existing records table. Version 2 adds indexes for subtask parent IDs and recurring predecessor IDs without rewriting existing data. Subtasks and labels use the shared Trash. Parent tasks retain their attachments and subtask references when trashed. Phase 1 backups remain importable.

A recurring task stores its series, rule, and monthly anchor day. Completion and successor creation share a transaction. The successor date follows the occurrence’s schedule, and IDs and predecessor checks prevent duplicate successors on retry. Monthly recurrence clamps short months and returns to the anchor day when possible. Successors copy active subtasks and begin with no attachments. Duplicating a task explicitly copies active attachments and starts a separate recurrence series.

## Capture and notes in schema version 3

Version 3 adds a compound module and record-kind index for note and capture queries. Existing records remain intact and backups from schema versions 1 and 2 remain importable.

`src/features/capture/service.ts` handles note and Inbox persistence and sends task creation through the Checklist service. Conversion creates a destination and records its relationship to the source in one transaction. Repeating an already completed conversion returns the recorded destination. Captures store the original text separately from their editable content.

`src/features/capture/drafts.ts` buffers note field edits by record, debounces writes, and serializes saves. Note switching flushes pending edits. In-app navigation keeps the save queue alive, and browser unload warns when edits remain unsaved. Saves merge edited fields with the latest stored record; simultaneous edits to the same field across tabs follow the last committed write.

## Roadmaps in schema version 4

The records table stores a roadmap, its nodes, and its connections as separate record kinds. Version 4 adds the roadmap ID index and keeps existing records. Roadmap packages and database backups share the Blob encoding and structural validation infrastructure. Graph package import also validates member fields, references, and acyclicity before remapping IDs and inserting a new copy.

The graph uses longest prerequisite depth for the vertical level and manual sort order within each level. Connections to trashed or archived nodes become invisible while their records remain stored. Removing a connection disables it. Validation includes hidden nodes so restoring them cannot introduce cycles.

Node changes and related writes commit in a single transaction. The editor keeps up to 40 reversible edits in memory. Undoing creation soft-deletes the node and retains its files. Redo restores the same node ID. A stale history step fails if the affected records changed elsewhere. Checklist conversion records both links in a transaction and keeps roadmap and Checklist completion independent.

## Link libraries in schema version 5

Doom Scrolled and GitHub Repos use the records table. Version 5 adds a compound module and canonical source-key index for transactional duplicate checks. Earlier records are preserved. Both libraries use the shared attachments service for screenshots, downloaded thumbnails, and owner avatars when the browser permits caching. Files automatically travel with database backups.

GitHub metadata is requested on initial save and explicit refresh only. A successful response is stored in IndexedDB. The client honors GitHub rate-limit response headers and retains the saved entry if a lookup fails. Social preview discovery uses a direct browser request with no proxy, and images are limited to known provider hosts.


## Scheduling in schema version 6

Time Block Maker uses FullCalendar Standard for date navigation, selections, draggable tasks, and moving and resizing blocks. Dexie is authoritative. The scheduler uses the module/kind/start index to read stored blocks for a calendar range and combines them with virtual recurring occurrences. It stores only recurrence rules and changed occurrences, including Trash tombstones, rather than creating future rows. Series segments share a lineage and a logical local date identifies each occurrence. Existing attachments and links retain their IDs on edits.

Daily and weekly templates share one schema with local day offsets and wall-clock minutes. Batch creation and overlap checks run in the same transaction. A confirmed overlap is tied to the reviewed activities. Calendar preferences are stored in database metadata. The backup format includes the resulting records, settings, and files and continues to accept older schema versions.

## Knowledge libraries in schema version 8

Learning items, cheat sheets, and formulas use the shared records table, with files in the shared attachments table. Version 8 adds a compound module and roadmap index for looking up learning items from a roadmap. The upgrade leaves existing rows and indexes intact. Retired module records, folder and document relationships, metadata, and attachments remain in local storage and full backups.

Time blocks store an optional learning item ID. Existing blocks and earlier backups remain readable. The JSON backup format stays at version 1 and accepts schema versions 1 through 8.

Cheat sheets reuse the basic Markdown renderer. Formula Saver uses KaTeX with trust disabled and requests MathML output for native rendering.

## Personal inventories in schema version 9

Skills, hobbies, and their user-created categories use the shared records table. Version 9 adds a module and manual-order index while preserving earlier records. Attachments stay in the shared attachments table. Learning item, roadmap, related skill, and hobby cover references use stable record IDs. The backup format accepts previous schema versions and includes inventory records and attachments.

## Workout Tracker in schema version 10

Exercises, routines, and sessions use shared records with separate kinds. A routine stores ordered exercise plans. Starting a workout copies those plans into a session, including exercise names and target sets. Session edits write to the session record, and completed history remains readable after a routine or exercise changes. Version 10 adds a module, kind, and start time index for workout records. Shared backups and Trash continue to include all records, files, and timer preferences.

Time blocks may hold a workout routine ID. Workout completion leaves scheduling status independent until the user marks a linked block completed.

## Opportunities in schema version 11

Jobs and events use the shared records and attachments tables. Version 11 adds a module and status index without rewriting existing records. Each opportunity stores its status history, ordered preparation checks, optional image attachment ID, and links to Checklist tasks. Jobs can also link Skill Inventory and Learning Tracker items. Checklist tasks store a reverse source link; scheduled time blocks store the opportunity ID and purpose. These links do not synchronize completion or status. Backups include the new records and accept earlier schema versions.

## Project and Idea Incubator in schema version 12

Ideas and projects share one record kind, so an idea can become a project without changing its ID. Version 12 adds an index for Inbox source links and preserves earlier records. A project stores status history, embedded feature and technology lists, resources, and stable IDs for related tasks, roadmaps, repositories, and its cover attachment. Trashed features retain their data in the project and can be restored. Converting an Inbox idea records links on both records and keeps the original capture content. Scheduled time blocks store the project ID and session purpose; planned duration is shown separately from actual working time. Shared backups include these records and accept schema versions 1 through 12.

## Prompt and AI Workflow Library in schema version 13

Prompts, workflows, instructions, model configurations, and workflow run progress use separate kinds in the shared records table. Version 13 adds an index for workflow run lookups without rewriting old records. Prompt versions remain in the prompt record and are appended only by explicit user actions. A workflow step can use the current content of a linked prompt or a saved snapshot; run checkmarks live in a separate record. Project and repository references use stable record IDs. Universal Trash and full database backups preserve these records and their attachments. The library JSON exchange contains records; use the full database backup to include attachments.

## Resource Vault in schema version 14

The Resource Vault replaces two placeholder navigation entries while keeping any earlier records and attachments in their original module IDs. Version 14 adds a module and domain index without rewriting prior data. Resources and collections are separate shared records. Membership is stored on both sides, and each collection keeps its own manual resource order. URLs are normalized for duplicate detection by removing a small set of tracking parameters while retaining page paths and meaningful query parameters. The browser attempts a one-time CORS-compatible metadata fetch after saving; failures leave the saved resource intact. A manual refresh is available. View preference uses database metadata, and the existing full backup includes resources, collections, files, and preferences.

## Bucket List in schema version 16

Bucket List goals and user-created categories use the shared records table. Milestones are embedded in their goal with individual soft-deletion timestamps, so goal backups and Trash restoration retain them. Version 16 adds an index for goal category lookup without rewriting earlier records. Covers and files use shared attachments. Related module IDs remain references; deleting or completing a related record does not change the goal. Quick Capture's Goal type is an Inbox item, and conversion records links on both the original capture and goal in one transaction. View preference uses database metadata. Full backup includes all these records and accepts version 15 backups.

## Watchlist and Reading Shelf in schema version 15

Both libraries use `media-title` records in their existing module IDs. Version 15 adds a module/kind/updated timestamp index without changing earlier records. Cover images and other files use shared attachments; Trash uses `deletedAt`. Picker and view preferences use database metadata. Time blocks store a stable media record ID and never synchronize progress. Full backup already exports the shared records, attachments, and metadata tables, and accepts schema 14 backups. Certification Tracker and Random Picker navigation placeholders were removed; any older records and attachments under those IDs remain recoverable through Trash and full backups.
