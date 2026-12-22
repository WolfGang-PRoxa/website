# Changelog

[Français](CHANGELOG.fr.md)

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Prettier and ESLint, with `npm run format`, `npm run lint` and `npm run check` (Prettier, ESLint and TypeScript checks).
- Continuous integration: GitHub Actions runs `npm run check` and `npm run build` on every push and pull request.
- Lantern among the main projects (English and French), with its icon, and in `llms.txt`.
- Undercover (web) among the main projects (English and French), with its icon, a "Play in the browser" link to undercover.romainpiau.dev, and in `llms.txt`. Its version comes from `package.json` on its `main` branch (it has no releases); its "Source code" link only shows once the repository is public.
- "Buy Me a Coffee" link in the footer.
- The site icon as a 1024 px PNG (`public/icon-1024.png`), made from `favicon.svg`; the pages do not load it.
- Layout tests (`npm run test:layout`, run by the CI): every page, in English and French, is opened in Chrome at 390, 1100, 1600 and 2560 px to check that nothing overflows, is cut off or overlaps, and that the content fills the width.

### Changed

- TypeScript 6.0 instead of 7.0, because typescript-eslint does not support TypeScript 7 yet.
- Lighter app icons: the build makes WebP copies at 40, 80, 120 and 240 px (with `sharp`), served at display size with `srcset`; the originals in `public/icons/` are unchanged.
- Large screens: the main projects are laid out in two columns when there is room, and the legal notice fills the width in columns instead of a narrow one in the middle.
- The script no longer forces the browser to compute the layout while the page loads.
- The package is named `website`, like the repository (it was `romainpiau.dev`).

### Fixed

- The scrolling stack banner no longer jumps sideways while the light / dark theme animation plays: it pauses during the animation.
- The hidden "Skip to content" link no longer shows at the top of the page on iPhone.
- The main projects' versions follow the latest releases: they are refreshed in the browser along with the repository list, without waiting for a new deployment. If the GitHub API does not answer during the build, the list and versions come from the live site's `/api/repos` instead of the last build.
- On phones about 390 px wide, the site name no longer touches the FR / EN switch.
- CV Studio has its icon, name and description back in the repository list (its repository was renamed `cv-studio`).

## [2.0.0] - 2026-11-22

Complete redesign of the site, rebuilt from scratch with Vite and TypeScript.

### Added

- New modern design with scroll animations, a light / dark theme and a layout that adapts from phones to large screens.
- Main projects section: Minecraft Modding Manager, Universal Learn Academy and Interactive Music Player, with their icons, latest version and a Download button for each project that has a release.
- List of all public GitHub repositories, written into the page at build time and refreshed live (`/api/repos`).
- Hero with years of coding and the number of public and private repositories (`/api/profile`), plus the GitHub contribution calendar (`/api/contributions`).
- English and French versions: `/` picks the language from the visitor's country (English by default), and a FR / EN switch changes it instantly without reloading. `/en/` and `/fr/` remain real pre-rendered pages.
- Stack and contact sections, legal notice page and 404 page.
- SEO: sitemap, social images, `robots.txt` and `llms.txt`; `www.romainpiau.dev` and `romainpiau.pages.dev` redirect to `romainpiau.dev`.
- Strict security headers (HSTS, and a CSP with the hashes of inline scripts computed at build time).

### Changed

- Hosting moved from Netlify to Cloudflare Pages, with Pages Functions.
- Fonts are self-hosted and every built file has a content hash in its name, so it can be cached for a year.
- Accessibility improvements (skip link, labels, keyboard navigation, reduced motion).

### Removed

- The previous design and its code.
