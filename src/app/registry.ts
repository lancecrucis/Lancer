import { LayoutDashboard, ListChecks, BookOpen, Sprout, BriefcaseBusiness, Archive, Wallet, Settings } from 'lucide-react'

export const categories = [
  {
    name: "Command Center",
    icon: LayoutDashboard,
    modules: [
      { id: 'dashboard', name: "Dashboard", description: "Open the central workspace and reach your modules." },
      { id: 'quick-capture', name: "Quick Capture", description: "Capture a thought or task for later processing." },
      { id: 'global-search', name: "Global Search", description: "Find and open a module by name." },
      { id: 'inbox', name: "Inbox", description: "Review and organize items awaiting action." },
      { id: 'calendar', name: "Calendar", description: "See upcoming commitments and planned work." },
    ],
  },
  {
    name: "Productivity",
    icon: ListChecks,
    modules: [
      { id: 'checklist', name: "Checklist", description: "Organize tasks into checklists." },
      { id: 'quick-notes', name: "Quick Notes", description: "Write and retrieve short notes." },
      { id: 'roadmaps', name: "Roadmaps", description: "Plan goals, milestones, and dependencies in a visual roadmap." },
      { id: 'time-block-maker', name: "Time Block Maker", description: "Plan your day by assigning work to blocks of time." },
    ],
  },
  {
    name: "Knowledge and Learning",
    icon: BookOpen,
    modules: [
      { id: 'formula-saver', name: "Formula Saver", description: "Save formulas and their context." },
      { id: 'cheat-sheet-maker', name: "Cheat Sheet Maker", description: "Build concise reference sheets." },
      { id: 'doom-scrolled', name: "Doom Scrolled", description: "Save what you learned from social media and other websites." },
      { id: 'learning-tracker', name: "Learning Tracker", description: "Track progress through learning goals." },
    ],
  },
  {
    name: "Personal Development",
    icon: Sprout,
    modules: [
      { id: 'workout-tracker', name: "Workout Tracker", description: "Keep a record of workouts." },
      { id: 'skill-inventory', name: "Skill Inventory", description: "Catalog your skills and related experience." },
      { id: 'hobby-inventory', name: "Hobby Inventory", description: "Catalog your hobbies and interests." },
      { id: 'bucket-list', name: "Bucket List", description: "Keep a list of experiences you want to pursue." },
    ],
  },
  {
    name: "Career and Opportunities",
    icon: BriefcaseBusiness,
    modules: [
      { id: 'jobs-tracker', name: "Jobs Tracker", description: "Organize job leads and applications." },
      { id: 'events-tracker', name: "Events Tracker", description: "Organize events you may attend." },
      { id: 'project-and-idea-incubator', name: "Project and Idea Incubator", description: "Collect ideas and shape them into projects." },
      { id: 'certification-tracker', name: "Certification Tracker", description: "Track certifications and renewal dates." },
    ],
  },
  {
    name: "Digital Vault",
    icon: Archive,
    modules: [
      { id: 'github-repos', name: "GitHub Repos", description: "Save public repositories and revisit useful code and tools." },
      { id: 'resource-vault', name: "Resource Vault", description: "Save websites, references, and useful online resources." },
      { id: 'prompt-library', name: "Prompt & AI Workflow Library", description: "Save prompts, workflows, and reusable instructions." },
      { id: 'code-snippet-vault', name: "Code Snippet Vault", description: "Save reusable code snippets." },
    ],
  },
  {
    name: "Lifestyle and Finance",
    icon: Wallet,
    modules: [
      { id: 'subscription-tracker', name: "Subscription Tracker", description: "Track subscriptions and renewal dates." },
      { id: 'watchlist', name: "Watchlist", description: "Keep a list of things you want to watch." },
      { id: 'reading-shelf', name: "Reading Shelf", description: "Organize your reading list." },
      { id: 'random-picker', name: "Random Picker", description: "Choose an item from a list at random." },
      { id: 'wishlist', name: "Wishlist", description: "Save things you may want to buy." },
      { id: 'expense-tracker', name: "Expense Tracker", description: "Record and review expenses." },
    ],
  },
  {
    name: "System",
    icon: Settings,
    modules: [
      { id: 'trash', name: "Trash", description: "Review and restore deleted records and attachments." },
      { id: 'settings', name: "Settings", description: "See storage information and keyboard shortcuts." },
      { id: 'backup-and-restore', name: "Backup and Restore", description: "Export or restore your local database." },
      { id: 'integrations', name: "Integrations", description: "Manage future external integrations." },
    ],
  },
]

export const modules = categories.flatMap(category =>
  category.modules.map(module => ({
    ...module,
    category: category.name,
    icon: category.icon,
    path: '/' + module.id,
  })),
)

export function moduleById(id: string) {
  return modules.find(module => module.id === id)
}

export function pathFor(id: string) {
  const module = moduleById(id)
  if (!module) throw new Error('Unknown module: ' + id)
  return module.path
}



