# we-trafego Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and ship `we-trafego`, a standalone list dashboard that shows Taskrow jobs owned by Deborah Klesl and Amanda Reis, ordered by arrival time and split into two color-coded blocks ("até 12h" / "depois de 12h").

**Architecture:** React 19 + TypeScript + Vite SPA (no router — single page), ported from the working `we-criacao` project: a Vercel serverless proxy (`api/taskrow.ts`) and a browser fetch layer (`src/lib/taskrow.ts`) hit the Taskrow v2 API; pure functions in `src/lib/trafego.ts` do the owner/day/block filtering; `TrafegoPage.tsx` composes data fetching with UI components. Reuses the design system (CSS variables, Tailwind config, WTrack logo) but drops everything we-criacao needs that this project doesn't: routing, núcleo/cargo/capacity aggregation, charts, dialogs.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 3, @tanstack/react-query 5, bun (install/dev/build/test runner), oxlint, Vercel (serverless function + static hosting), GitHub (`xandeoborges/we-trafego`).

## Global Constraints

- Responsáveis fixos: `OwnerUserLogin` exatamente `"Deborah Klesl"` ou `"Amanda Reis"` — não dinâmico por `ApprovalGroup`.
- Data de chegada = `CreationDate` da tarefa no Taskrow (campo `creationDate` da API).
- Bloco "manha": hora local do `CreationDate` < 12. Bloco "tarde": hora local ≥ 12.
- Filtro de dia: tarefas cujo `CreationDate` cai no dia local selecionado (padrão hoje), independente de `Closed`.
- Ordenação: `CreationDate` ascendente dentro de cada bloco.
- Taskrow endpoint: `GET v2/tasks/taskPanel/listTasks`, paginado 100/página via `nextToken`, até 30 páginas, sem filtro de grupo (mesmo padrão do we-criacao).
- Gerenciador de pacotes: `bun` (não npm/yarn), mesmo scripts de `we-criacao` (`dev`, `build`, `lint`, `preview`, `test`).
- Testes: `bun test`, cobertura só em `src/lib/` (nenhum teste de componente/UI) — mesmo padrão do we-criacao.
- Repositório GitHub: `xandeoborges/we-trafego`, privado.
- Deploy: Vercel, mesma equipe `ale-borges-projects` usada por `we-criacao`, auto-deploy do `main`.

---

### Task 1: Project scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `.oxlintrc.json`
- Create: `.gitignore`
- Create: `postcss.config.js`
- Create: `tailwind.config.ts`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `src/main.tsx`
- Create: `src/index.css`
- Create: `src/lib/utils.ts`
- Create: `src/App.tsx` (placeholder, replaced in Task 4)
- Create: `public/favicon.svg` (copied from we-criacao)
- Create: `src/assets/wetrack.jpg` (copied from we-criacao)
- Create: `api/tsconfig.json`

**Interfaces:**
- Produces: `cn(...inputs: ClassValue[]): string` from `src/lib/utils.ts`, used by later UI tasks. Path alias `@/*` → `./src/*`.

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "we-trafego",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "preview": "vite preview",
    "test": "bun test"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.101.2",
    "@vitejs/plugin-react-swc": "^4.3.1",
    "autoprefixer": "^10.5.2",
    "clsx": "^2.1.1",
    "lucide-react": "^1.22.0",
    "postcss": "^8.5.16",
    "react": "^19.2.7",
    "react-dom": "^19.2.7",
    "tailwind-merge": "^3.6.0",
    "tailwindcss": "3",
    "tailwindcss-animate": "^1.0.7"
  },
  "devDependencies": {
    "@types/node": "^26.0.1",
    "@types/react": "^19.2.17",
    "@types/react-dom": "^19.2.3",
    "bun-types": "^1.3.14",
    "oxlint": "^1.71.0",
    "typescript": "~6.0.2",
    "vite": "^8.1.1"
  }
}
```

- [ ] **Step 2: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] }
  },
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

- [ ] **Step 3: Write `tsconfig.app.json`**

```json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023", "DOM"],
    "module": "esnext",
    "types": ["vite/client", "bun-types"],
    "allowArbitraryExtensions": true,
    "skipLibCheck": true,

    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",

    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true,
    "ignoreDeprecations": "6.0",
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src"]
}
```

- [ ] **Step 4: Write `tsconfig.node.json`**

```json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023"],
    "types": ["node"],
    "skipLibCheck": true,

    "module": "nodenext",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,

    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["vite.config.ts"]
}
```

- [ ] **Step 5: Write `.oxlintrc.json`**

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

- [ ] **Step 6: Write `.gitignore`**

```
# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

node_modules
dist
dist-ssr
*.local
.env

# Editor directories and files
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
*.suo
*.ntvs*
*.njsproj
*.sln
*.sw?
.vercel
```

- [ ] **Step 7: Write `postcss.config.js`**

```js
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 8: Write `tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'sans-serif'] },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        success: 'hsl(var(--success))',
        warning: 'hsl(var(--warning))',
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent))', foreground: 'hsl(var(--accent-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        'chart-surface': 'hsl(var(--chart-surface))',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config;
```

- [ ] **Step 9: Write `vite.config.ts`**

Uses port `8083` (distinct from we-criacao's `8082`) so both dashboards can run locally at the same time.

```ts
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    server: {
      host: '::',
      port: 8083,
      hmr: { overlay: false },
      proxy: {
        '/taskrow-api': {
          target: env.VITE_TASKROW_URL || 'https://we.taskrow.com',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/taskrow-api/, ''),
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('__identifier', env.VITE_TASKROW_API_KEY || '');
              proxyReq.setHeader('Accept', 'application/json');
            });
          },
        },
      },
    },
    plugins: [react()],
    resolve: {
      alias: { '@': path.resolve(__dirname, './src') },
    },
  };
});
```

- [ ] **Step 10: Write `index.html`**

```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>we-trafego</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 11: Write `src/main.tsx`**

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

- [ ] **Step 12: Write `src/index.css`**

```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap');

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: 240 20% 4%;
    --foreground: 240 100% 97%;
    --card: 240 18% 9%;
    --card-foreground: 240 100% 97%;
    --popover: 240 18% 9%;
    --popover-foreground: 240 100% 97%;
    --primary: 244 94% 69%;
    --primary-foreground: 0 0% 100%;
    --secondary: 190 100% 50%;
    --secondary-foreground: 0 0% 100%;
    --muted: 240 12% 16%;
    --muted-foreground: 240 10% 58%;
    --accent: 244 94% 69%;
    --accent-foreground: 0 0% 100%;
    --destructive: 348 100% 65%;
    --destructive-foreground: 0 0% 100%;
    --success: 160 100% 45%;
    --warning: 42 100% 50%;
    --border: 0 0% 100% / 0.06;
    --input: 0 0% 100% / 0.06;
    --ring: 244 94% 69%;
    --radius: 0.75rem;
    --chart-surface: 240 14% 12%;
  }
}

@layer base {
  * { @apply border-border; }
  body {
    @apply bg-background text-foreground antialiased;
    font-family: 'Inter', sans-serif;
  }
}

@layer utilities {
  .glass-card {
    background: hsl(var(--card));
    border: 1px solid hsl(var(--border));
    border-radius: var(--radius);
    box-shadow: 0 4px 24px rgba(0,0,0,0.4);
    transition: all 200ms ease;
  }
}

::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: hsl(240 20% 6%); }
::-webkit-scrollbar-thumb { background: hsl(244 94% 69%); border-radius: 3px; }
::-webkit-scrollbar-thumb:hover { background: hsl(244 94% 75%); }
```

- [ ] **Step 13: Write `src/lib/utils.ts`**

```ts
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```

- [ ] **Step 14: Write placeholder `src/App.tsx`**

```tsx
export default function App() {
  return <div className="p-6 text-foreground">we-trafego</div>;
}
```

- [ ] **Step 15: Copy static assets**

```bash
mkdir -p /Users/user/antigravity/we-trafego/public /Users/user/antigravity/we-trafego/src/assets
cp /Users/user/antigravity/we-criacao/public/favicon.svg /Users/user/antigravity/we-trafego/public/favicon.svg
cp /Users/user/antigravity/we-criacao/src/assets/wetrack.jpg /Users/user/antigravity/we-trafego/src/assets/wetrack.jpg
```

- [ ] **Step 16: Write `api/tsconfig.json`**

```json
{
  "compilerOptions": {
    "types": ["node"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "target": "es2023",
    "noEmit": true
  }
}
```

- [ ] **Step 17: Install and verify the build**

```bash
cd /Users/user/antigravity/we-trafego && bun install && bun run build
```

Expected: install succeeds, `tsc -b && vite build` completes with no errors, produces `dist/`.

- [ ] **Step 18: Commit**

```bash
git add package.json tsconfig.json tsconfig.app.json tsconfig.node.json .oxlintrc.json .gitignore postcss.config.js tailwind.config.ts vite.config.ts index.html src/main.tsx src/index.css src/lib/utils.ts src/App.tsx public/favicon.svg src/assets/wetrack.jpg api/tsconfig.json bun.lock
git commit -m "Scaffold we-trafego project (Vite + React 19 + TS, ported from we-criacao)"
```

---

### Task 2: Taskrow API client

**Files:**
- Create: `api/taskrow.ts`
- Create: `src/lib/taskrow.ts`
- Test: `src/lib/taskrow.test.ts`

**Interfaces:**
- Consumes: none (base data layer).
- Produces: `TaskrowTask` interface (`TaskID: number`, `TaskTitle: string`, `ClientDisplayName: string`, `RequestTypeName: string`, `OwnerUserLogin: string`, `CreationDate: Date | null`, `Closed: boolean`), `fetchTaskrowTasks(): Promise<TaskrowTask[]>`, `buildTaskrowPath(path: string, params: Record<string,string>): string`, `parseTaskrowDate(ds: string | null | undefined): Date | null` — all imported by Task 3 (`trafego.ts` imports the `TaskrowTask` type) and Task 4 (`useTaskrowData.ts` imports `fetchTaskrowTasks` and `TaskrowTask`).

- [ ] **Step 1: Write the failing test**

`src/lib/taskrow.test.ts`:

```ts
import { describe, test, expect } from 'bun:test';
import { buildTaskrowPath } from './taskrow';

describe('buildTaskrowPath', () => {
  test('builds a bare path with no query string when params is empty', () => {
    expect(buildTaskrowPath('v2/tasks/taskPanel/listTasks', {})).toBe('/api/v2/tasks/taskPanel/listTasks');
  });

  test('appends a query string built from params', () => {
    expect(
      buildTaskrowPath('v2/tasks/taskPanel/listTasks', { sorting: 'Deliverable', nextToken: 'WzEwMF0' })
    ).toBe('/api/v2/tasks/taskPanel/listTasks?sorting=Deliverable&nextToken=WzEwMF0');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/user/antigravity/we-trafego && bun test src/lib/taskrow.test.ts`
Expected: FAIL — `src/lib/taskrow.ts` does not exist yet (module not found).

- [ ] **Step 3: Write `api/taskrow.ts`**

Only allowlists the one endpoint this project needs (no `User/ListUsers` — owners are fixed, not looked up).

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';

const ALLOWED_PATHS = new Set(['v2/tasks/taskPanel/listTasks']);

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const { searchParams } = new URL(req.url || '', 'http://localhost');
  const path = searchParams.get('path') || 'v2/tasks/taskPanel/listTasks';
  searchParams.delete('path');

  if (!ALLOWED_PATHS.has(path)) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Invalid path' }));
    return;
  }

  const base = process.env.VITE_TASKROW_URL || 'https://we.taskrow.com';
  const url = `${base}/api/${path}?${searchParams.toString()}`;

  const apiRes = await fetch(url, {
    headers: {
      __identifier: process.env.VITE_TASKROW_API_KEY || '',
      Accept: 'application/json',
    },
  });

  const data = await apiRes.text();
  res.statusCode = apiRes.status;
  res.setHeader('Content-Type', 'application/json');
  res.end(data);
}
```

- [ ] **Step 4: Write `src/lib/taskrow.ts`**

```ts
const API_BASE = '/taskrow-api';

export function buildTaskrowPath(path: string, params: Record<string, string>): string {
  const qs = new URLSearchParams(params).toString();
  return `/api/${path}${qs ? `?${qs}` : ''}`;
}

function resolveUrl(path: string, params: Record<string, string>): string {
  if (import.meta.env.DEV) {
    return `${API_BASE}${buildTaskrowPath(path, params)}`;
  }
  const qs = new URLSearchParams(params).toString();
  return `/api/taskrow?path=${encodeURIComponent(path)}${qs ? `&${qs}` : ''}`;
}

export function parseTaskrowDate(ds: string | null | undefined): Date | null {
  if (!ds) return null;
  const match = ds.match(/\/Date\("([^"]+)"\)\//);
  if (match) {
    const d = new Date(match[1]);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(ds);
  return isNaN(d.getTime()) ? null : d;
}

export interface TaskrowTask {
  TaskID: number;
  TaskTitle: string;
  ClientDisplayName: string;
  RequestTypeName: string;
  OwnerUserLogin: string;
  CreationDate: Date | null;
  Closed: boolean;
}

function transformTask(raw: Record<string, unknown>): TaskrowTask {
  const owner = (raw.owner as Record<string, unknown>) || {};
  const client = (raw.client as Record<string, unknown>) || {};
  const requestType = (raw.requestType as Record<string, unknown>) || {};

  return {
    TaskID: Number(raw.taskID),
    TaskTitle: String(raw.taskTitle || ''),
    ClientDisplayName: String(client.clientDisplayName || ''),
    RequestTypeName: String(requestType.name || ''),
    OwnerUserLogin: String(owner.userLogin || ''),
    CreationDate: parseTaskrowDate(raw.creationDate as string | null),
    Closed: !!raw.closed,
  };
}

async function fetchAllV2Tasks(): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  let nextToken: string | undefined;

  for (let page = 0; page < 30; page++) {
    const params: Record<string, string> = { sorting: 'Deliverable' };
    if (nextToken) params.nextToken = nextToken;

    const url = resolveUrl('v2/tasks/taskPanel/listTasks', params);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Taskrow API error: ${res.status}`);

    const data = await res.json();
    const tasks = (data.tasks as Record<string, unknown>[]) || [];
    all.push(...tasks);

    nextToken = (data.nextToken as string) || undefined;
    if (!nextToken || tasks.length === 0) break;
  }

  return all;
}

export async function fetchTaskrowTasks(): Promise<TaskrowTask[]> {
  const rawAll = await fetchAllV2Tasks();
  return rawAll.map(transformTask);
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `bun test src/lib/taskrow.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add api/taskrow.ts src/lib/taskrow.ts src/lib/taskrow.test.ts
git commit -m "Add Taskrow API client (serverless proxy + fetch/transform layer)"
```

---

### Task 3: Arrival business logic and formatting helpers

**Files:**
- Create: `src/lib/trafego.ts`
- Test: `src/lib/trafego.test.ts`
- Create: `src/lib/constants.ts`
- Test: `src/lib/constants.test.ts`

**Interfaces:**
- Consumes: `TaskrowTask` type from `src/lib/taskrow.ts` (Task 2).
- Produces: `OWNER_LOGINS: readonly ['Deborah Klesl', 'Amanda Reis']`, `filterByOwners(tasks: TaskrowTask[], logins?: readonly string[]): TaskrowTask[]`, `filterByDay(tasks: TaskrowTask[], day: Date): TaskrowTask[]`, `ArrivalBlock = 'manha' | 'tarde'`, `getArrivalBlock(task: TaskrowTask): ArrivalBlock | null`, `sortByArrival(tasks: TaskrowTask[]): TaskrowTask[]` from `trafego.ts`; `ARRIVAL_BLOCK_LABEL: Record<ArrivalBlock, string>`, `ARRIVAL_BLOCK_COLOR: Record<ArrivalBlock, string>`, `formatTime(d: Date): string`, `toYMD(d: Date): string`, `fromYMD(s: string): Date` from `constants.ts` — all consumed by Task 4 (UI components and `TrafegoPage.tsx`).

- [ ] **Step 1: Write the failing tests for `trafego.ts`**

`src/lib/trafego.test.ts`:

```ts
import { describe, test, expect } from 'bun:test';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival, OWNER_LOGINS } from './trafego';
import type { TaskrowTask } from './taskrow';

function task(overrides: Partial<TaskrowTask>): TaskrowTask {
  return {
    TaskID: 1,
    TaskTitle: 'Tarefa de teste',
    ClientDisplayName: 'Cliente Teste',
    RequestTypeName: 'Campanha',
    OwnerUserLogin: 'Deborah Klesl',
    CreationDate: new Date(2026, 7, 19, 9, 0, 0),
    Closed: false,
    ...overrides,
  };
}

describe('filterByOwners', () => {
  test('keeps only tasks owned by Deborah Klesl or Amanda Reis by default', () => {
    const tasks = [
      task({ TaskID: 1, OwnerUserLogin: 'Deborah Klesl' }),
      task({ TaskID: 2, OwnerUserLogin: 'Amanda Reis' }),
      task({ TaskID: 3, OwnerUserLogin: 'Outra Pessoa' }),
    ];
    expect(filterByOwners(tasks).map((t) => t.TaskID)).toEqual([1, 2]);
  });

  test('accepts a custom login list', () => {
    const tasks = [task({ TaskID: 1, OwnerUserLogin: 'Amanda Reis' })];
    expect(filterByOwners(tasks, ['Amanda Reis']).map((t) => t.TaskID)).toEqual([1]);
    expect(filterByOwners(tasks, ['Deborah Klesl'])).toEqual([]);
  });

  test('OWNER_LOGINS is fixed to Deborah Klesl and Amanda Reis', () => {
    expect(OWNER_LOGINS).toEqual(['Deborah Klesl', 'Amanda Reis']);
  });
});

describe('filterByDay', () => {
  test('keeps only tasks created on the given local day', () => {
    const day = new Date(2026, 7, 19);
    const tasks = [
      task({ TaskID: 1, CreationDate: new Date(2026, 7, 19, 0, 0, 0) }),
      task({ TaskID: 2, CreationDate: new Date(2026, 7, 19, 23, 59, 59) }),
      task({ TaskID: 3, CreationDate: new Date(2026, 7, 18, 23, 59, 59) }),
      task({ TaskID: 4, CreationDate: new Date(2026, 7, 20, 0, 0, 0) }),
    ];
    expect(filterByDay(tasks, day).map((t) => t.TaskID)).toEqual([1, 2]);
  });

  test('drops tasks with no creation date', () => {
    const tasks = [task({ TaskID: 1, CreationDate: null })];
    expect(filterByDay(tasks, new Date(2026, 7, 19))).toEqual([]);
  });
});

describe('getArrivalBlock', () => {
  test('11:59:59 falls in "manha"', () => {
    expect(getArrivalBlock(task({ CreationDate: new Date(2026, 7, 19, 11, 59, 59) }))).toBe('manha');
  });

  test('12:00:00 falls in "tarde"', () => {
    expect(getArrivalBlock(task({ CreationDate: new Date(2026, 7, 19, 12, 0, 0) }))).toBe('tarde');
  });

  test('00:00:00 falls in "manha"', () => {
    expect(getArrivalBlock(task({ CreationDate: new Date(2026, 7, 19, 0, 0, 0) }))).toBe('manha');
  });

  test('returns null when there is no creation date', () => {
    expect(getArrivalBlock(task({ CreationDate: null }))).toBeNull();
  });
});

describe('sortByArrival', () => {
  test('sorts tasks ascending by CreationDate', () => {
    const tasks = [
      task({ TaskID: 1, CreationDate: new Date(2026, 7, 19, 14, 0, 0) }),
      task({ TaskID: 2, CreationDate: new Date(2026, 7, 19, 9, 0, 0) }),
      task({ TaskID: 3, CreationDate: new Date(2026, 7, 19, 11, 30, 0) }),
    ];
    expect(sortByArrival(tasks).map((t) => t.TaskID)).toEqual([2, 3, 1]);
  });

  test('does not mutate the input array', () => {
    const tasks = [
      task({ TaskID: 1, CreationDate: new Date(2026, 7, 19, 14, 0, 0) }),
      task({ TaskID: 2, CreationDate: new Date(2026, 7, 19, 9, 0, 0) }),
    ];
    sortByArrival(tasks);
    expect(tasks.map((t) => t.TaskID)).toEqual([1, 2]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/lib/trafego.test.ts`
Expected: FAIL — `src/lib/trafego.ts` does not exist yet.

- [ ] **Step 3: Write `src/lib/trafego.ts`**

```ts
import type { TaskrowTask } from './taskrow';

export const OWNER_LOGINS = ['Deborah Klesl', 'Amanda Reis'] as const;

export function filterByOwners(
  tasks: TaskrowTask[],
  logins: readonly string[] = OWNER_LOGINS
): TaskrowTask[] {
  const set = new Set(logins);
  return tasks.filter((t) => set.has(t.OwnerUserLogin));
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

export function filterByDay(tasks: TaskrowTask[], day: Date): TaskrowTask[] {
  return tasks.filter((t) => t.CreationDate !== null && isSameLocalDay(t.CreationDate, day));
}

export type ArrivalBlock = 'manha' | 'tarde';

export function getArrivalBlock(task: TaskrowTask): ArrivalBlock | null {
  if (!task.CreationDate) return null;
  return task.CreationDate.getHours() < 12 ? 'manha' : 'tarde';
}

export function sortByArrival(tasks: TaskrowTask[]): TaskrowTask[] {
  return [...tasks].sort((a, b) => {
    const at = a.CreationDate?.getTime() ?? 0;
    const bt = b.CreationDate?.getTime() ?? 0;
    return at - bt;
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/lib/trafego.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Write the failing tests for `constants.ts`**

`src/lib/constants.test.ts`:

```ts
import { describe, test, expect } from 'bun:test';
import { formatTime, toYMD, fromYMD } from './constants';

describe('formatTime', () => {
  test('zero-pads hours and minutes', () => {
    expect(formatTime(new Date(2026, 7, 19, 9, 5, 0))).toBe('09:05');
  });

  test('formats afternoon times', () => {
    expect(formatTime(new Date(2026, 7, 19, 14, 30, 0))).toBe('14:30');
  });
});

describe('toYMD / fromYMD', () => {
  test('round-trips a local date', () => {
    const d = new Date(2026, 7, 19);
    expect(toYMD(d)).toBe('2026-08-19');
    expect(fromYMD('2026-08-19').getTime()).toBe(d.getTime());
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `bun test src/lib/constants.test.ts`
Expected: FAIL — `src/lib/constants.ts` does not exist yet.

- [ ] **Step 7: Write `src/lib/constants.ts`**

```ts
import type { ArrivalBlock } from './trafego';

export const ARRIVAL_BLOCK_LABEL: Record<ArrivalBlock, string> = {
  manha: 'Até 12h — alocado para hoje',
  tarde: 'Depois de 12h — alocado para amanhã de manhã',
};

export const ARRIVAL_BLOCK_COLOR: Record<ArrivalBlock, string> = {
  manha: 'hsl(190 100% 50%)',
  tarde: 'hsl(244 94% 69%)',
};

export function formatTime(d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fromYMD(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `bun test src/lib/constants.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 9: Run the full test suite**

Run: `bun test`
Expected: PASS — all tests across `taskrow.test.ts`, `trafego.test.ts`, `constants.test.ts`.

- [ ] **Step 10: Commit**

```bash
git add src/lib/trafego.ts src/lib/trafego.test.ts src/lib/constants.ts src/lib/constants.test.ts
git commit -m "Add arrival-block business logic and formatting helpers"
```

---

### Task 4: UI — data hook, components and page

**Files:**
- Create: `src/hooks/useTaskrowData.ts`
- Create: `src/components/Header.tsx`
- Create: `src/components/DateControls.tsx`
- Create: `src/components/ArrivalBlockSection.tsx`
- Create: `src/pages/TrafegoPage.tsx`
- Modify: `src/App.tsx` (replace Task 1 placeholder)

**Interfaces:**
- Consumes: `fetchTaskrowTasks`, `TaskrowTask` (Task 2); `OWNER_LOGINS`, `filterByOwners`, `filterByDay`, `getArrivalBlock`, `sortByArrival`, `ArrivalBlock` (Task 3); `ARRIVAL_BLOCK_LABEL`, `ARRIVAL_BLOCK_COLOR`, `formatTime`, `toYMD`, `fromYMD` (Task 3); `cn` (Task 1).
- Produces: `useTaskrowData()` React Query hook returning `{ data: TaskrowTask[] | undefined, isLoading, isError, dataUpdatedAt }`. No further tasks depend on this — it's the final UI layer.

No dedicated unit tests for this task — matches the we-criacao convention of testing only `src/lib/`/pure hooks, not UI components or thin React Query wrappers (`useTaskrowData` has no test in we-criacao either). Verification is manual (dev server + build + lint), per Step 6 below.

- [ ] **Step 1: Write `src/hooks/useTaskrowData.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { fetchTaskrowTasks, type TaskrowTask } from '@/lib/taskrow';

export function useTaskrowData() {
  return useQuery<TaskrowTask[], Error>({
    queryKey: ['taskrow'],
    queryFn: fetchTaskrowTasks,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
}
```

- [ ] **Step 2: Write `src/components/Header.tsx`**

```tsx
import { RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTaskrowData } from '@/hooks/useTaskrowData';
import wetrackLogo from '@/assets/wetrack.jpg';

export default function Header() {
  const qc = useQueryClient();
  const { dataUpdatedAt } = useTaskrowData();

  return (
    <header className="flex items-center justify-between px-6 py-4 bg-[hsl(240_20%_7%)] border-b border-[hsl(var(--border))]">
      <div className="flex items-center gap-3">
        <img src={wetrackLogo} alt="WTrack" className="h-8 w-auto rounded" />
        <h1 className="text-lg font-semibold">WE Tráfego</h1>
      </div>
      <div className="flex flex-col items-end gap-1">
        <button
          onClick={() => qc.invalidateQueries({ queryKey: ['taskrow'] })}
          className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors"
        >
          <RefreshCw size={13} />
          Atualizar dados
        </button>
        {dataUpdatedAt > 0 && (
          <p className="text-[11px] text-muted-foreground/60">
            Última atualização às{' '}
            {new Date(dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Write `src/components/DateControls.tsx`**

```tsx
import { toYMD, fromYMD } from '@/lib/constants';
import { OWNER_LOGINS } from '@/lib/trafego';

interface DateControlsProps {
  date: Date;
  onDateChange: (d: Date) => void;
  owner: string | null;
  onOwnerChange: (login: string | null) => void;
}

export default function DateControls({ date, onDateChange, owner, onOwnerChange }: DateControlsProps) {
  const isToday = toYMD(date) === toYMD(new Date());

  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-4">
      <input
        type="date"
        value={toYMD(date)}
        onChange={(e) => onDateChange(fromYMD(e.target.value))}
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      />
      <button
        onClick={() => onDateChange(new Date())}
        disabled={isToday}
        className="text-sm px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-muted-foreground hover:text-foreground hover:bg-[hsl(0_0%_100%/0.04)] disabled:opacity-40 disabled:cursor-default transition-colors"
      >
        Hoje
      </button>
      <select
        value={owner ?? 'todas'}
        onChange={(e) => onOwnerChange(e.target.value === 'todas' ? null : e.target.value)}
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      >
        <option value="todas">Ambas</option>
        {OWNER_LOGINS.map((login) => (
          <option key={login} value={login}>{login}</option>
        ))}
      </select>
    </div>
  );
}
```

- [ ] **Step 4: Write `src/components/ArrivalBlockSection.tsx`**

```tsx
import type { TaskrowTask } from '@/lib/taskrow';
import { ARRIVAL_BLOCK_LABEL, ARRIVAL_BLOCK_COLOR, formatTime } from '@/lib/constants';
import type { ArrivalBlock } from '@/lib/trafego';
import { cn } from '@/lib/utils';

interface ArrivalBlockSectionProps {
  block: ArrivalBlock;
  tasks: TaskrowTask[];
}

export default function ArrivalBlockSection({ block, tasks }: ArrivalBlockSectionProps) {
  const color = ARRIVAL_BLOCK_COLOR[block];

  return (
    <section className="glass-card mx-6 mb-6 overflow-hidden">
      <div
        className="flex items-center gap-2 px-5 py-3 border-b border-[hsl(var(--border))]"
        style={{ borderLeft: `4px solid ${color}` }}
      >
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        <h2 className="text-sm font-semibold">{ARRIVAL_BLOCK_LABEL[block]}</h2>
        <span className="text-xs text-muted-foreground">({tasks.length})</span>
      </div>

      {tasks.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">Nenhum job chegou neste período.</p>
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))]">
          {tasks.map((t) => (
            <li key={t.TaskID} className="flex items-center gap-4 px-5 py-3 text-sm">
              <span className="w-14 shrink-0 font-mono text-muted-foreground">
                {t.CreationDate ? formatTime(t.CreationDate) : '--:--'}
              </span>
              <span className="flex-1 min-w-0 truncate font-medium">{t.TaskTitle}</span>
              <span className="w-40 shrink-0 truncate text-muted-foreground">{t.ClientDisplayName}</span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.RequestTypeName}</span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.OwnerUserLogin}</span>
              <span
                className={cn(
                  'w-20 shrink-0 text-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                  t.Closed
                    ? 'bg-[hsl(var(--success)/0.15)] text-[hsl(var(--success))]'
                    : 'bg-[hsl(var(--warning)/0.15)] text-[hsl(var(--warning))]'
                )}
              >
                {t.Closed ? 'Fechada' : 'Aberta'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
```

- [ ] **Step 5: Write `src/pages/TrafegoPage.tsx` and replace `src/App.tsx`**

`src/pages/TrafegoPage.tsx`:

```tsx
import { useMemo, useState } from 'react';
import { useTaskrowData } from '@/hooks/useTaskrowData';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival } from '@/lib/trafego';
import type { TaskrowTask } from '@/lib/taskrow';
import Header from '@/components/Header';
import DateControls from '@/components/DateControls';
import ArrivalBlockSection from '@/components/ArrivalBlockSection';

export default function TrafegoPage() {
  const { data, isLoading, isError } = useTaskrowData();
  const [date, setDate] = useState(new Date());
  const [owner, setOwner] = useState<string | null>(null);

  const { manha, tarde } = useMemo(() => {
    const tasks = data ?? [];
    const owned = filterByOwners(tasks, owner ? [owner] : undefined);
    const ofDay = sortByArrival(filterByDay(owned, date));

    const manha: TaskrowTask[] = [];
    const tarde: TaskrowTask[] = [];
    for (const t of ofDay) {
      const block = getArrivalBlock(t);
      if (block === 'manha') manha.push(t);
      else if (block === 'tarde') tarde.push(t);
    }
    return { manha, tarde };
  }, [data, date, owner]);

  return (
    <div className="min-h-screen">
      <Header />
      <DateControls date={date} onDateChange={setDate} owner={owner} onOwnerChange={setOwner} />

      {isLoading && <p className="px-6 py-6 text-sm text-muted-foreground">Carregando jobs…</p>}
      {isError && (
        <p className="px-6 py-6 text-sm text-[hsl(var(--destructive))]">
          Erro ao carregar dados do Taskrow.
        </p>
      )}

      {!isLoading && !isError && (
        <>
          <ArrivalBlockSection block="manha" tasks={manha} />
          <ArrivalBlockSection block="tarde" tasks={tarde} />
        </>
      )}
    </div>
  );
}
```

`src/App.tsx` (replace the Task 1 placeholder):

```tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TrafegoPage from '@/pages/TrafegoPage';

const qc = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <TrafegoPage />
    </QueryClientProvider>
  );
}
```

- [ ] **Step 6: Verify with typecheck, lint, and a manual smoke test**

```bash
cd /Users/user/antigravity/we-trafego && bun run build && bun run lint
```

Expected: both succeed with no errors.

Then start the dev server and check it in a browser before considering this task done (per this project's UI verification standard — type-checking is not the same as confirming the feature works):

```bash
bun run dev
```

Open `http://localhost:8083`, confirm: the page loads without console errors, today's date is selected by default, tasks for Deborah Klesl / Amanda Reis appear split into the two colored blocks in arrival order, switching the date picker to a past date updates the list, and the person filter narrows the list correctly. (This requires `.env` to be populated — done in Task 5 — otherwise requests will fail with a network error, which is expected until then.)

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useTaskrowData.ts src/components/Header.tsx src/components/DateControls.tsx src/components/ArrivalBlockSection.tsx src/pages/TrafegoPage.tsx src/App.tsx
git commit -m "Build we-trafego list UI: header, date/owner filters, arrival blocks"
```

---

### Task 5: Environment setup and full verification

**Files:**
- Create: `.env` (local only, gitignored — not committed)

**Interfaces:**
- Consumes: everything from Tasks 1–4.
- Produces: a working local dev environment, confirming the whole stack end-to-end before publishing.

- [ ] **Step 1: Copy Taskrow credentials from we-criacao**

Same Taskrow company/API key — this project just consumes it differently (fixed-owner filter instead of núcleo aggregation).

```bash
cp /Users/user/antigravity/we-criacao/.env /Users/user/antigravity/we-trafego/.env
```

- [ ] **Step 2: Run the full automated test suite**

```bash
cd /Users/user/antigravity/we-trafego && bun test
```

Expected: PASS — all tests from `taskrow.test.ts`, `trafego.test.ts`, `constants.test.ts` (14 tests total).

- [ ] **Step 3: Run build and lint**

```bash
bun run build && bun run lint
```

Expected: both succeed with no errors.

- [ ] **Step 4: Manual smoke test against the real Taskrow API**

```bash
bun run dev
```

Open `http://localhost:8083` and confirm real data loads: today's jobs for Deborah Klesl and Amanda Reis appear, correctly split at the 12h boundary, in arrival order. Try the date picker with a known past date and the owner filter dropdown.

- [ ] **Step 5: Commit (only if Step 1–4 required code fixes)**

If everything already passed with no code changes, skip this step — there's nothing to commit (`.env` is gitignored). Otherwise:

```bash
git add -A
git commit -m "Fix issues found during end-to-end verification"
```

---

### Task 6: Create the GitHub repository

**Files:** none (repository/infra operation only).

**Interfaces:** none — this task publishes the already-committed history from Tasks 1–5.

- [ ] **Step 1: Confirm GitHub CLI authentication**

```bash
gh auth status
```

Expected: shows an authenticated account. If it prints "You are not logged into any GitHub hosts", **stop and ask the user to run `gh auth login` interactively** (this requires a browser/device-code flow that cannot be completed non-interactively) — then re-run this step before continuing.

- [ ] **Step 2: Confirm there is nothing uncommitted**

```bash
cd /Users/user/antigravity/we-trafego && git status
```

Expected: `nothing to commit, working tree clean` (aside from the gitignored `.env` and `node_modules`/`dist`). If there are uncommitted changes, commit them first.

- [ ] **Step 3: Create the private repository and push**

Mirrors the other WE dashboards, all under the same personal account (`xandeoborges/we-criacao`, `xandeoborges/we-rtvc`, `xandeoborges/wedash-central`).

```bash
gh repo create xandeoborges/we-trafego --private --source=. --remote=origin --push
```

Expected: creates `https://github.com/xandeoborges/we-trafego`, adds it as `origin`, and pushes `main`.

- [ ] **Step 4: Verify**

```bash
git remote -v
gh repo view xandeoborges/we-trafego
```

Expected: `origin` points at `https://github.com/xandeoborges/we-trafego`, and `gh repo view` shows the pushed `main` branch with the commit history from Tasks 1–5.

---

### Task 7: Deploy to Vercel

**Files:** none (infra operation only).

**Interfaces:** none — this task deploys the repository published in Task 6.

- [ ] **Step 1: Confirm Vercel CLI authentication**

```bash
cd /Users/user/antigravity/we-trafego && npx vercel whoami
```

Expected: prints the logged-in account. If it errors asking you to log in, **stop and ask the user to run `npx vercel login` interactively** (browser/email OTP flow), then re-run this step.

- [ ] **Step 2: Link the project**

```bash
npx vercel link
```

When prompted: choose the `ale-borges-projects` team (same team hosting `we-criacao`), and create a new project named `we-trafego` (don't link to an existing project). This creates `.vercel/project.json` locally (already gitignored via the `.vercel` line in `.gitignore`).

- [ ] **Step 3: Connect the GitHub repo for auto-deploy**

```bash
npx vercel git connect
```

Expected: links the linked Vercel project to the `xandeoborges/we-trafego` GitHub repo pushed in Task 6, so future pushes to `main` auto-deploy (same as `we-criacao`).

- [ ] **Step 4: Set production environment variables**

Same values as `we-criacao`'s Vercel project — read from the local `.env` created in Task 5.

```bash
npx vercel env add VITE_TASKROW_URL production
npx vercel env add VITE_TASKROW_API_KEY production
```

Each command prompts for the value — paste the corresponding value from `.env`. Repeat both commands a second time targeting `preview` and a third time targeting `development`, so all three environments have the credentials (matches how `we-criacao` is configured per its `CLAUDE.md`).

- [ ] **Step 5: Trigger the first production deployment**

```bash
npx vercel --prod
```

Expected: builds and deploys successfully, printing a production URL (e.g. `https://we-trafego.vercel.app` or similar, depending on availability).

- [ ] **Step 6: Verify the live deployment**

```bash
curl -s -o /dev/null -w "%{http_code}\n" <production-url-from-step-5>
```

Expected: `200`. Then open the URL in a browser and confirm the same checks as Task 5 Step 4 (today's jobs for Deborah/Amanda, split into colored blocks, date picker and owner filter working) against the live deployment.
