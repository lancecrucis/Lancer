# Lancer

Lancer is a local-first Personal Life OS with a dashboard, module navigation, and browser storage. Optional Supabase sync connects the same account across devices. See the feature status below for implemented and deferred modules.
The Dashboard now summarizes saved tasks, time blocks, deadlines, learning, projects, roadmaps, goals, and recent records. Its skyline shows a year of real Checklist completions as a heatmap or 3D view; the other charts show weekly completions, planned time, and completed workouts. Button-like links open a workspace window over the current page, while sidebar navigation stays direct. Subscription figures are omitted until Subscription Tracker exists.

## Setup

Lancer uses React, TypeScript, Vite, Tailwind CSS, React Router, Lucide, Dexie for IndexedDB, and optional Supabase sync.

1. Install dependencies with `npm ci`.
2. Start the application with `npm run dev`.
3. Open [http://localhost:5173](http://localhost:5173). Use this same address to access the same local database.

Run `npm run build` to type-check and build for production. To preview the production build, stop the development server and run `npm run preview` at the same address.

## Use the foundation

- Use the sidebar or press Ctrl + K to find modules.
- Hold Q, move the pointer toward a category, then release Q. Choose a module in the resulting menu. Escape cancels.
- Open Settings for shortcut and storage information.
- Use Backup and Restore to download a JSON backup or validate and import one. Import adds data and rejects overlapping record or attachment IDs in one transaction. To recover a full backup, use a fresh browser profile or another empty Lancer database.
- Use Trash to restore records and attachments as modules start storing them.

Data lives in the current browser profile and origin. Browser storage persistence is requested where available. Keep backups outside the browser profile.

## Sync between phone and computer

Without sign-in, each browser has its own IndexedDB database. To enable automatic sync:

1. Create a Supabase project and run [lancer-sync.sql](supabase/lancer-sync.sql) in its SQL editor. This creates an account-scoped items table and a private attachment bucket.
2. Copy `.env.example` to `.env.local` and enter the project URL and **publishable** key. Never put a service-role or secret key in the web app.
3. In Supabase Authentication URL settings, allow the exact URLs used to open Lancer, including your production `/settings` URL and localhost `/settings` if you develop locally. Enable email sign-in.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the Vercel project environment, then redeploy.
5. Open Settings on both devices and use the same email sign-in link. Sync runs after sign-in, when the app becomes visible or reconnects, and roughly once a minute while open. Settings also has **Sync now**.

Records and attachments sync; local shortcut preferences and backup history stay on each device. If the same item changes on two devices before either syncs, Lancer stops that item rather than silently overwriting it. Export a backup from each device before resolving a conflict. Keep regular backups even when sync is enabled. This browser profile is bound to its first sync account; use a separate profile for another account. Large attachments are subject to your Supabase Storage limits.

## Deploy on Vercel

Use Node.js 20.19.x or 22.12 or later. In this project root, run `npm ci`, `npm run build`, and `npm run preview`. The build writes static files to `dist`. In Vercel, select the Vite preset, keep this project root as the root directory, set the build command to `npm run build`, and set the output directory to `dist`. Use a compatible Node.js version in Vercel. The `vercel.json` rewrite serves `index.html` for direct visits to nested routes.

Before switching from localhost, open Backup and Restore on the exact localhost address where your records live and download a full backup. On the stable production domain, open Backup and Restore, choose that file, review the record and attachment counts, and import it into the empty production database. Check a few records and attachments there before daily use. Reimporting overlapping IDs is blocked. Existing databases upgrade in place when the app opens with a newer Dexie schema. Save regular backups outside the browser profile, especially before changing domains or browsers.

IndexedDB belongs to one browser profile and website origin. Localhost and production, separate devices, and different Vercel preview URLs have separate local databases; signing into the same configured Supabase project and account connects them. Clearing site data can erase local records. Large attachments may reach a browser storage quota. Persistent storage requests can reduce automatic eviction but do not replace backups. A public deployment exposes the app interface; synced personal records are restricted by Supabase Row Level Security. Calendar, full Global Search, Subscription Tracker, and other external integrations remain deferred.

See [architecture](ARCHITECTURE.md), [feature status](FEATURES.md), and [development](DEVELOPMENT.md).

## Watchlist and Reading Shelf

Add a title, choose Haven't watched or Haven't read, Dropped, or Completed, and set a visual star rating if you want. Edit details and progress, upload or paste a cover, and attach files after saving. Existing genre and mood data stays in saved records and backups, but is no longer shown as a filter or editor field. Pick for Me chooses among matching titles, starting with titles you have not watched or read. Schedule session opens a linked Time Block Maker form; a block does not change title progress. Trash can restore titles and attachments. All features work offline.

## Bucket List

Use the quick goal field to save a title immediately. Open a goal to add a category, optional target date, year or age, priority, budget estimate, milestones, cover, motivation, notes, links, and related records. Add categories manually from Manage categories. Milestone completion and manual progress stay separate, and neither marks a goal achieved. Mark Achieved explicitly, add a reflection, or reopen the goal later. Quick Capture has a Goal type that goes to Inbox; any unprocessed Inbox item can be converted into a goal while keeping the original capture. Related Checklist tasks are created only when requested. Covers, attachments, goals, milestones, preferences, and relationships remain in local storage and full backups. Trash restores goals and categories.

## Jobs and events

Open Jobs Tracker or Events Tracker from the sidebar. A title is enough to save an opportunity; edit it later to add dates, links, requirements, and other details. Status changes are manual and recorded in Status history. Use the internal checklist for preparation steps. Create related Checklist tasks and Time Block Maker sessions explicitly from the opportunity page. Upload a logo or poster under Attachments, then select it in the image field. Archived items appear under Archived, and Trash can restore deleted opportunities with their details and files.

## Project and Idea Incubator

Choose Add Idea for a title-first capture or Add Project to start a project. Edit details to expand an idea in place. Use feature and technology lists for optional planning, and link existing Checklist tasks, Roadmaps, and GitHub Repos. The project page can create tasks and open a prefilled Time Block Maker session. Inbox ideas can be converted to projects while retaining the original Inbox capture. Attach a cover image under Attachments, then choose it in Cover image. Status, progress, and task completion stay independent.

## Prompt & AI Workflow Library

The library has Prompts, Workflows, and Skills and Instructions tabs. Save prompt templates with `{{variable}}` placeholders, fill the detected fields, review the preview, and copy either the completed text or original template. Save important prompt versions manually and restore them later. Workflow steps can reference a prompt's current content or a saved snapshot; run checkmarks are separate from the template. Instructions accept Markdown and text imports. Model configurations store user-entered recommendations without API credentials. Individual text exports, library JSON exchange, attachments, Trash restoration, and full database backup are available.

## Resource Vault

Paste an HTTP or HTTPS URL into Quick URL and press Enter to save it. The vault attempts browser-accessible metadata once and keeps the resource if a site blocks access. Edit titles, descriptions, types, tags, notes, image URLs, and related records. Attach a screenshot and select it as the thumbnail. Collections can hold the same resource in several places without creating copies. Use Visual or List view, search and filters, browser bookmark HTML import, and HTML, JSON, or text export. Quick Capture can save a Link directly to the vault, and an existing Inbox Link can be converted while preserving its capture. Trash restores resources and collections.

To collect website design ideas, paste a URL and choose **Save Website Design**. Use the Website Designs filter to review them. The vault tries the site's preview image and icon; browser access rules may block these, so paste or upload a screenshot in the saved entry when needed.



## Checklist

Open Checklist from the sidebar or press Alt + T. Type a title and press Enter to add it. Select Add deadline beside a task to set a date. The closest deadlines appear first, followed by tasks without deadlines. Select a title to rename it, change its date, or move it to Trash. Check the box to move it to Completed.



## Capture and organize

Open Quick Notes with Alt + N. Choose Blank document to open the writing page. Add an optional title above the note. Extra tools and attachments are under Document actions. The editor saves after a short pause, and Ctrl + S saves immediately. Use Preview Markdown to see headings, lists, checklists, fenced code, and links. Preview checkboxes reflect the Markdown source.

Open Quick Capture from the header or with Alt + Shift + C. Choose a different shortcut or turn it off in Settings. Ctrl + Enter saves a capture. Notes go to Quick Notes, tasks go to Checklist, and links, ideas, and reminders go to Inbox. Reminders are stored as captures without notifications.

In Inbox, edit and organize a capture, then convert it to a note or task. The original capture stays available under Processed and links to the result. Files stay with their original record. Use Trash to restore notes, Inbox items, and attachments.



## Roadmaps

Create a roadmap to start with a root goal. Add child or sibling nodes, or open a node to connect it to an existing one. Visual View arranges the graph from top to bottom. Use the zoom buttons, drag an empty part of the canvas to pan, or scroll. List View shows one placement per node under a primary prerequisite. Open the node to see all connections.

Edits persist when you add or save a node or use a quick action. Undo and Redo cover the last 40 node-editing operations while the roadmap stays open. A trashed roadmap retains its nodes and files. Restoring a node brings back its enabled connections to other visible nodes.

Use Roadmap actions to export a JSON package with attachments. Importing or duplicating creates a separate roadmap. Checklist links stay with the original roadmap. Time Block Maker is available for scheduling work on roadmap nodes.


## Doom Scrolled and GitHub Repos

In Doom Scrolled, paste a source URL and save it. Edit the card to add a title, what you learned, takeaways, resource links, captions, screenshots, or personal notes. The source platform is detected from the URL. YouTube video previews are attempted where browser access allows them. Other sources show a platform placeholder until you choose or paste an image.

In GitHub Repos, paste a public repository URL. The entry is saved locally before fetching repository details. Use Edit to change details, refresh metadata, or replace the thumbnail. Browser restrictions can prevent access to social previews. Lancer falls back to the owner avatar or a local repository placeholder. You can still save and edit the entry when GitHub is offline, restricted, or rate-limiting requests.

Both libraries support search, categories, tags, favorites, original links, and restoration in Trash. Matching Doom Scrolled sources prompt before adding another copy. A matching GitHub repository opens the existing entry or points you to Trash.

## Time Block Maker

Open Time Block Maker to see today's Day view. Switch to Week or Month, or choose another date. Drag over a time range or use Add Time Block. Drag an existing activity to move it or drag its end to resize it. The calendar uses local dates and times, including blocks that cross midnight. Calendar settings controls visible hours, grid resolution, time format, and categories.

Use the Checklist panel to drag an incomplete task onto the calendar or choose Schedule. Select a roadmap to schedule an incomplete milestone, topic, or task. Calendar status stays independent from Checklist and Roadmaps. Statistics describe scheduled durations. Overlaps count once for occupied time inside planning hours.

Save a day or Monday-to-Sunday week as a template, or create one manually. Applying a template or copying activities creates independent Planned blocks. Whole-day and week copies include blocks that start in the selected period. Review overlaps before saving or restoring.

Recurring activities are expanded for the displayed range. Edit a single occurrence, this and future occurrences, or the entire series. Completed, edited, and trashed occurrences keep their own records. Recurring times skipped by a local daylight-saving change are omitted. Series-level conflict review checks the next 31 calendar days and the displayed range when it intersects that window.

## Knowledge and Learning

Use Learning Tracker to save courses, subjects, and topics. Add a title to start, then set a status and progress, add dates and resources, or link an existing roadmap. Completing an item sets its progress to 100%. Use Schedule learning session to review and save a linked time block. Learning, roadmap, and time block completion are independent.

Use Cheat Sheet Maker to paste Markdown into reference entries. Entries can sit directly on a sheet or inside sections. Use the arrow buttons to change the order. Copy commands, code snippets, single entries, or an entire sheet.

Use Formula Saver to save plain-text or LaTeX expressions by subject, topic, and category. The editor previews KaTeX math as you type and shows the original expression if it cannot render the LaTeX.

Save a record before adding attachments. Use Trash to restore records or files. Backup and Restore includes all three libraries and data from retired modules.

## Personal inventories

Skill Inventory stores skills with optional proficiency, notes, resources, and links to a learning item or roadmap. Add a category while editing a skill or manage categories from the inventory. Grid and List views, grouping, sorting, and arrow buttons help arrange the collection. Completed learning items offer an optional Add to Skill Inventory action that opens a review form and warns about a possible duplicate.

Hobby Inventory stores hobbies with optional status, notes, resources, and related skills. Upload an image as an attachment, then select it as the cover while editing the hobby. Both inventories support favorites, local search, attachments, and Trash restoration.

## Workout Tracker

Create exercises, then add them to routines with target sets, repetitions, weights, and rest times. Start a routine to make an independent workout. Log sets, use the rest timer, add or replace exercises, and resume unfinished workouts. Workout History keeps the exercise and routine details recorded during each session. Exercise Progress uses completed sets from finished workouts for personal records and weight charts.

Schedule a routine from its row in Workout Routines. The linked time block can be marked completed explicitly from an active workout on the scheduled day. Exercise, routine, and workout attachments use the shared file and Trash controls.
