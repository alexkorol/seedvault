# Seed Vault (Archived Legacy v1 Source)

This `main` branch holds the archived legacy v1 React source for the original [Seed Vault root archive](https://alexkorol.github.io/seedvault/).

The active **[Seed Vault v2 (Midjourney V9) catalogue](https://alexkorol.github.io/seedvault/v2/)** lives on the `gh-pages` branch under `v2/`.

## What This Legacy App Includes

- **Dark/Light Mode Switch**: Toggle between dark and light themes (`src/ThemeToggle.js`).
- **SREF Cards**: Displays the 96 legacy sample cards from `src/data/srefs.json` with preview images, descriptions, and tags.
- **Interactive Elements**:
  - Clicking a card copies its SREF parameter (` --sref <number>`) to the clipboard and displays a confirmation banner.
  - Clicking a tag filters the grid to cards containing that tag; clicking the active tag bubble clears the filter.

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

1. Clone this archived source branch:
   ```sh
   git clone -b main https://github.com/alexkorol/seedvault.git
   ```
2. Navigate to the project directory:
   ```sh
   cd seedvault
   ```
3. Install dependencies:
   ```sh
   npm install
   ```
4. Start the development server:
   ```sh
   npm start
   ```

## Available Scripts

- `npm start`: Runs the legacy v1 React app in development mode at [http://localhost:3000](http://localhost:3000).
- `npm test`: Runs the Jest + React Testing Library suite (`src/App.test.js`).
- `npm run build`: Builds the production bundle into `build/`.
- `npm run deploy`: Runs `scripts/deploy_safe.js`, which enforces additive deployment (`gh-pages -d build --add`), blocks any `build/v2` collision, and requires `ALLOW_LIVE_GH_PAGES_DEPLOY=1` before pushing so the live `gh-pages` `v2/` catalogue and renders cannot be wiped accidentally.

## Deployment Safety (`v2/` Preservation)

The `gh-pages` branch serves both the legacy v1 root (`/`) and the active v2 catalogue (`/v2/`). Running bare `gh-pages -d build` without `--add` would delete `v2/` and all published renders.

To test the additive deploy guard locally without pushing to GitHub:

```sh
node scripts/deploy_safe.js --dry-run-bare /path/to/local-bare-repo.git --build-dir /path/to/build
```

## Utility Scripts

- **`scripts/makefolder.py`**: Creates numbered folders from a text list of SREF codes.
- **`scripts/makegrid.py`**: Builds a 2x2 1024x1024 preview grid (PNG and JPEG) from a folder of images (requires `Pillow`).
- **`scripts/deploy_safe.js`**: Pre-deploy and local bare-repo dry-run guard ensuring `v2/` is preserved on `gh-pages`.
