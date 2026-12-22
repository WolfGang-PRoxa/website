// Mise en page du site construit (dist/), dans un vrai navigateur, du téléphone au très grand écran :
// rien ne déborde, rien n'est coupé ni superposé, et le contenu occupe la largeur disponible.
// Lancer « npm run build » avant. Navigateur : Chrome installé sur la machine, ou CHROMIUM_PATH.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { preview, type PreviewServer } from 'vite';
import type { Repo } from '../src/types.ts';

const WIDTHS = [390, 1100, 1600, 2560];
const PAGES = ['/en/', '/fr/', '/en/legal/', '/fr/legal/', '/404.html'];

/* ---------- Données fixes à la place de /api/ (le test ne dépend pas de GitHub) ---------- */

const repo = (name: string, extra: Partial<Repo> = {}): Repo => ({
  name,
  full_name: `WolfGang-PRoxa/${name}`,
  html_url: `https://github.com/WolfGang-PRoxa/${name}`,
  description: null,
  language: 'TypeScript',
  stargazers_count: 0,
  pushed_at: '2026-12-01T12:00:00Z',
  fork: false,
  private: false,
  archived: false,
  icon: null,
  ...extra,
});

const REPOS: Repo[] = [
  repo('cv-studio', { icon: '/icons/cv-studio.webp', release: { tag: 'v0.12.0', assets: 3 } }),
  repo('minecraft-modding-manager', { stargazers_count: 128, release: { tag: 'v12.10.10', assets: 3 } }),
  repo('undercover-app', { language: 'JavaScript' }),
  repo('a-repository-with-quite-a-long-name-to-wrap', {
    description: 'A long description that has to wrap on several lines without ever pushing its card wider. '.repeat(3),
    language: 'Jupyter Notebook',
  }),
  repo('website', { language: null }),
];

const CONTRIBUTIONS = {
  total: 1574,
  days: Array.from({ length: 365 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 11, 23 + i)).toISOString().slice(0, 10),
    count: i % 5,
    level: i % 5,
  })),
};

const API: Record<string, unknown> = {
  '/api/repos': REPOS,
  '/api/contributions': CONTRIBUTIONS,
  '/api/profile': { repos: { public: 8, private: 11 } },
};

/* ---------- Site et navigateur ---------- */

let server: PreviewServer;
let browser: Browser;
let origin = '';

before(async () => {
  assert.ok(existsSync('dist/en/index.html'), 'dist/ absent : lancer « npm run build » avant ce test');
  server = await preview({
    configFile: false,
    root: 'src',
    build: { outDir: '../dist' },
    preview: { port: 4180, host: '127.0.0.1' },
    logLevel: 'warn',
  });
  origin = new URL(server.resolvedUrls!.local[0]).origin;
  const executablePath = process.env.CHROMIUM_PATH;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

const withPage = async (path: string, width: number, run: (page: Page) => Promise<void>) => {
  const page = await browser.newPage({
    viewport: { width, height: width < 768 ? 844 : 900 },
    reducedMotion: 'reduce', // tout est affiché tout de suite, sans animation d'entrée
  });
  try {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      return url.pathname in API ? route.fulfill({ json: API[url.pathname] }) : route.continue();
    });
    await page.goto(origin + path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await run(page);
  } finally {
    await page.close();
  }
};

/* ---------- Contrôles communs à toutes les pages ---------- */

/** Éléments qui sortent de l'écran, textes coupés, éléments voisins superposés */
const findProblems = (page: Page) =>
  page.evaluate(() => {
    const DECOR = '.bg, .marquee, .scrollbar, .skip-link, .sr-only, .feature__visual, .cta__glow, .contrib__tip, svg *';
    const root = document.documentElement;
    const width = root.clientWidth;
    const problems: string[] = [];
    const label = (el: Element) => {
      const classes = [...el.classList].map((c) => `.${c}`).join('');
      return `${el.tagName.toLowerCase()}${classes} « ${el.textContent!.trim().replace(/\s+/g, ' ').slice(0, 30)} »`;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden';
    };

    if (root.scrollWidth > width) problems.push(`la page défile en largeur : ${root.scrollWidth} px pour ${width}`);

    const elements = [...document.body.querySelectorAll('*')].filter((el) => !el.closest(DECOR) && visible(el));
    for (const el of elements) {
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > width + 1) problems.push(`hors de l'écran : ${label(el)}`);
      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if (hasText && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1)
        problems.push(`texte plus large que sa boîte : ${label(el)}`);
    }

    // Voisins d'un même bloc (cartes, boutons, éléments de la barre et du pied de page)
    const GROUPS =
      '.nav__inner, .nav__actions, .hero__cta, .stats, .featured, .feature, .tags, .feature__links, .filters, .repos, .pillars, .footer, .footer__social';
    for (const group of document.querySelectorAll(GROUPS)) {
      // Étendue réelle du contenu : un descendant peut dépasser de la boîte de son parent
      // (sauf s'il est posé par-dessus, comme l'infobulle du calendrier)
      const boxes = [...group.children]
        .filter((el) => visible(el) && getComputedStyle(el).position !== 'absolute')
        .map((el) => {
          const parts = [el, ...el.querySelectorAll('*')].filter(
            (e) => !e.closest('svg *, .feature__visual *, .contrib__tip') && visible(e),
          );
          const rects = parts.map((e) => e.getBoundingClientRect());
          return {
            el,
            left: Math.min(...rects.map((r) => r.left)),
            right: Math.max(...rects.map((r) => r.right)),
            top: rects[0].top,
            bottom: rects[0].bottom,
          };
        });
      boxes.forEach((a, i) =>
        boxes.slice(i + 1).forEach((b) => {
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (x > 1 && y > 1) problems.push(`superposés : ${label(a.el)} et ${label(b.el)}`);
        }),
      );
    }
    return problems;
  });

/** Part de la largeur de l'écran entre le bord gauche et le bord droit des éléments trouvés */
const spread = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const boxes = [...document.querySelectorAll(sel)].map((el) => el.getBoundingClientRect()).filter((r) => r.width);
    if (!boxes.length) return 0;
    const left = Math.min(...boxes.map((r) => r.left));
    const right = Math.max(...boxes.map((r) => r.right));
    return (right - left) / document.documentElement.clientWidth;
  }, selector);

/** Nombre de colonnes : bords gauches différents */
const columns = (page: Page, selector: string) =>
  page.evaluate(
    (sel) =>
      new Set(
        [...document.querySelectorAll(sel)].flatMap((el) =>
          [...el.getClientRects()].map((r) => Math.round(r.left / 8)),
        ),
      ).size,
    selector,
  );

for (const path of PAGES)
  for (const width of WIDTHS)
    test(`${path} à ${width} px : rien ne déborde, n'est coupé ni superposé`, () =>
      withPage(path, width, async (page) => {
        assert.deepEqual(await findProblems(page), []);
      }));

/* ---------- Occupation de la largeur ---------- */

for (const width of WIDTHS)
  test(`accueil à ${width} px : les sections occupent la largeur`, () =>
    withPage('/fr/', width, async (page) => {
      for (const selector of ['.feature', '.repo', '.pillar', '.cta', '.stats'])
        assert.ok((await spread(page, selector)) > 0.9, `${selector} n'occupe pas la largeur`);
      assert.equal(await columns(page, '.feature'), width >= 2560 ? 2 : 1, 'colonnes des projets principaux');
      assert.ok((await columns(page, '.repo')) >= { 390: 1, 1100: 3, 1600: 4, 2560: 5 }[width]!, 'colonnes des dépôts');
      const calendar = await page.evaluate(() => {
        const grid = document.querySelector('#contrib')!;
        const last = grid.lastElementChild?.getBoundingClientRect();
        return last ? last.right / grid.getBoundingClientRect().right : 0;
      });
      assert.ok(calendar > 0.9 && calendar < 1.01, 'le calendrier des contributions occupe sa colonne');
    }));

for (const width of WIDTHS)
  test(`mentions légales à ${width} px : le texte se répartit en colonnes`, () =>
    withPage('/fr/legal/', width, async (page) => {
      assert.ok((await spread(page, '.legal__body')) > 0.9, 'le texte n’occupe pas la largeur');
      assert.equal(
        await columns(page, '.legal__body > p, .legal__body > h2'),
        { 390: 1, 1100: 1, 1600: 2, 2560: 3 }[width],
      );
    }));

/* ---------- Barre du haut ---------- */

test('barre du haut : au moins 10 px entre le nom du site et les boutons, de 320 à 1100 px', () =>
  withPage('/fr/', 320, async (page) => {
    const tight: string[] = [];
    for (let width = 320; width <= 1100; width += width < 440 ? 3 : 20) {
      await page.setViewportSize({ width, height: 844 });
      const gap = await page.evaluate(() => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('.nav__brand')!);
        const next = [...document.querySelectorAll('.nav__links, .nav__actions')]
          .filter((el) => getComputedStyle(el).position !== 'absolute')
          .map((el) => el.getBoundingClientRect().left);
        return Math.min(...next) - range.getBoundingClientRect().right;
      });
      if (gap < 10) tight.push(`${width} px : ${gap.toFixed(1)}`);
    }
    assert.deepEqual(tight, []);
  }));
