# Development

Use strict TypeScript and Tailwind utility classes. See [AGENTS.md](AGENTS.md). Keep backend services, authentication, and external integrations out of the local application foundation.

## Add a module

1. Register the module in `src/app/registry.ts`. Choose a stable ID, title, description, and category. Its sidebar link, route, search result, and radial entry follow automatically.
2. When implementing the module, add it under `src/features/` and connect its page in the route element mapping in `src/App.tsx`.
3. Use shared library services for active records, attachments, and Trash. Use `createLibrary` with a separately named Dexie database for isolated development checks.
4. Update [FEATURES.md](FEATURES.md) and run `npm run build`.

## Change the database

Keep prior Dexie schema declarations and add the next version with an upgrade callback as needed. Update the exported schema version and decide how backup validation should handle older formats. Test migrations on a separate database with representative previous-version records.

Keep IDs stable across backup, import, and restore. Preserve record and attachment references and keep deletion reversible.

