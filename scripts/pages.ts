// Plugin Vite du site :
// - génère chaque page dans chaque langue (src/<langue>/…/index.html, src/404.html) à partir de
//   src/pages/_layout.html, des pages de src/pages/, des morceaux de src/partials/ et des textes
//   de src/i18n/<langue>.json ; Vite les compile ensuite ;
// - récupère au build les dépôts GitHub publics et les dernières versions des projets, pour les
//   écrire directement dans la page (visibles sans JavaScript) et dans dist/data/ ;
// - après le build : copies réduites des icônes (dist/icons/<nom>-<taille>.webp), plan du site, et
//   empreintes des scripts en ligne dans la CSP de dist/_headers.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import sharp from 'sharp';
import type { Plugin, ResolvedConfig } from 'vite';
import {
  featuredDownloadHtml,
  escapeHtml,
  filterChipsHtml,
  ICON_SIZES,
  iconSrcAttrs,
  isDownloadable,
  repoCardHtml,
  slimRepo,
  timeAgo,
  visibleRepos,
} from '../src/lib/repo-card.ts';
import { latestRelease, versionLabel } from '../src/lib/releases.ts';
import { repoCounts, repoSplit, repoTotal, type RepoCounts } from '../src/lib/repo-counts.ts';
import type { ClientDict, Repo } from '../src/types.ts';

type Dict = Record<string, unknown>;

/** Année où j'ai commencé à coder (statistique « années de code ») */
const CODING_SINCE = 2018;

interface Options {
  /** Dossier des sources (racine Vite) */
  src: string;
  /** Adresse publique du site, sans barre finale */
  site: string;
  /** Langue servie à la racine si la fonction de langue ne tourne pas */
  defaultLang: string;
  /** Compte GitHub dont on affiche les dépôts publics */
  githubUser: string;
  /** Dossier des icônes choisies à la main (servies sous /icons/) */
  iconsDir: string;
  /** Projets mis en avant : clé utilisée dans les pages → dépôt, et version affichée si GitHub ne répond pas.
      packageVersion : branche dont package.json donne la version quand le dépôt n'a pas de release
      (appli web déployée depuis cette branche) */
  featured: Record<string, { repo: string; fallback?: string; packageVersion?: string }>;
}

/* ---------- Pages ---------- */

interface PageDef {
  /** Fichier de src/pages/ et valeur de data-page */
  name: string;
  /** Chemin après /<langue>/ ('' pour l'accueil) */
  path: string;
  /** Textes de la balise <head> pris dans cette clé du dictionnaire (sinon « meta ») */
  meta?: string;
  /** Page unique (pas une par langue), écrite à la racine sous ce nom */
  single?: string;
  /** Absente du plan du site et des moteurs de recherche */
  noindex?: boolean;
}

export const PAGES: PageDef[] = [
  { name: 'home', path: '' },
  { name: 'legal', path: 'legal/', meta: 'legal.meta' },
  { name: '404', path: '', meta: 'notFound.meta', single: '404.html', noindex: true },
];

const get = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Dict)[k]), obj);

const partials = (src: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(join(src, 'partials'))
      .filter((f) => f.endsWith('.html'))
      .map((f) => [f.slice(0, -5), readFileSync(join(src, 'partials', f), 'utf8').replace(/\n$/, '')]),
  );

const fill = (template: string, ctx: Dict, where: string): string =>
  template
    .replace(/<!--[\s\S]*?-->\n?/, '') // commentaire d'en-tête du modèle
    .replace(/\{\{\s*json:([\w.]+)\s*\}\}/g, (_, key: string) =>
      JSON.stringify(get(ctx, key) ?? {}).replace(/</g, '\\u003c'),
    )
    .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key: string) => {
      const value = get(ctx, key);
      if (typeof value !== 'string') throw new Error(`Texte manquant « ${key} » (${where})`);
      return value;
    });

export const languages = (src: string): string[] =>
  readdirSync(join(src, 'i18n'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort();

/** Données calculées au build et écrites dans les pages */
interface BuildData {
  repos: Repo[] | null;
  /** Nombre de dépôts publics et privés */
  counts: RepoCounts | null;
  icons: Record<string, string>;
  featured: Options['featured'];
  /** Version lue dans package.json, pour les projets mis en avant qui le demandent (packageVersion) */
  versions: Record<string, string>;
  githubUser: string;
}

const buildContext = (data: BuildData, client: ClientDict, sourceLabel: string) => {
  const repos = data.repos ? visibleRepos(data.repos) : [];
  // Projets mis en avant : version publiée et lien « Télécharger » s'il y a des fichiers à télécharger ;
  // lien « Code source » seulement si le dépôt est public (pour les pages qui l'écrivent par {{ build.source.<clé> }})
  const release: Record<string, string> = {};
  const download: Record<string, string> = {};
  const source: Record<string, string> = {};
  for (const [key, { repo, fallback }] of Object.entries(data.featured)) {
    const r = data.repos?.find((x) => x.name === repo);
    release[key] = r?.release ? versionLabel(r.release.tag) : (data.versions[key] ?? fallback ?? '');
    download[key] = r && isDownloadable(r) ? featuredDownloadHtml(r, client.download) : '';
    source[key] = r
      ? `<a class="link-arrow" href="${escapeHtml(r.html_url)}" target="_blank" rel="noopener" data-i18n="featured.source">${escapeHtml(sourceLabel)}</a>`
      : '';
  }
  const skeleton = '<div class="repo card skeleton"></div>'.repeat(3);
  return {
    since: String(CODING_SINCE),
    years: String(new Date().getFullYear() - CODING_SINCE),
    lastPush: repos[0] ? timeAgo(repos[0].pushed_at, client.locale) : '…',
    repoTotal: repoTotal(data.counts),
    repoSplit: escapeHtml(repoSplit(data.counts, client)),
    cards: data.repos ? repos.map((r, i) => repoCardHtml(r, i, client, data.icons[r.name])).join('') : skeleton,
    chips: filterChipsHtml(repos, client),
    release,
    download,
    source,
  };
};

/** Écrit chaque page générée dans src/ et renvoie les entrées de Vite */
export const renderPages = (src: string, site: string, data: BuildData): Record<string, string> => {
  const layout = readFileSync(join(src, 'pages', '_layout.html'), 'utf8');
  const parts = partials(src);
  const langs = languages(src);
  const inputs: Record<string, string> = {};

  for (const page of PAGES) {
    const content = readFileSync(join(src, 'pages', `${page.name}.html`), 'utf8').replace(/\n$/, '');
    const blocks: Record<string, string> = {
      ...parts,
      content,
      seo: page.noindex ? '  <meta name="robots" content="noindex">' : parts.seo,
    };
    const template = layout.replace(/\{\{>\s*(\w+)\s*\}\}/g, (_, name: string) => {
      if (!(name in blocks)) throw new Error(`Morceau introuvable « ${name} »`);
      return blocks[name];
    });

    for (const lang of page.single ? [langs.includes('en') ? 'en' : langs[0]] : langs) {
      const dict = JSON.parse(readFileSync(join(src, 'i18n', `${lang}.json`), 'utf8')) as Dict;
      const home = page.name === 'home';
      const ctx: Dict = {
        ...dict,
        meta: { ...(dict.meta as Dict), ...((page.meta && (get(dict, page.meta) as Dict)) || {}) },
        lang,
        page: page.name,
        path: page.path,
        base: home ? '' : `/${lang}/`,
        homeHref: home ? '#top' : `/${lang}/`,
        xDefault: home ? `${site}/` : `${site}/en/${page.path}`,
        active: Object.fromEntries(langs.map((l) => [l, l === lang ? 'is-active' : ''])),
        build: buildContext(data, dict.client as ClientDict, String(get(dict, 'featured.source') ?? 'Source code')),
      };
      const file = page.single ? join(src, page.single) : join(src, lang, page.path, 'index.html');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, withIconSizes(fill(template, ctx, `${page.name}, ${lang}`), data.icons));
      inputs[page.single ? page.name : `${lang}/${page.path}`.replace(/\/$/, '')] = file;
    }
  }
  return inputs;
};

/* ---------- Icônes ---------- */

/** Icônes écrites en dur dans les pages (projets principaux) : <img src="/icons/<fichier>" width="N">
    devient la copie réduite à N px (et 2 × N px en srcset), à la même adresse versionnée que dans les cartes */
const withIconSizes = (html: string, icons: Record<string, string>): string => {
  const byPath = new Map(Object.values(icons).map((url) => [url.split('?')[0], url]));
  return html.replace(/<img\b[^>]*>/g, (tag) => {
    const src = /\ssrc="([^"]+)"/.exec(tag);
    const width = /\swidth="(\d+)"/.exec(tag);
    const url = src && byPath.get(src[1]);
    return url && width ? tag.replace(src[0], ` ${iconSrcAttrs(url, Number(width[1]))}`) : tag;
  });
};

/** Copies réduites d'une icône, en WebP carré (l'original reste tel quel) */
const resizeIcon = (input: Buffer, size: number): Promise<Buffer> =>
  sharp(input).resize(size, size, { fit: 'cover' }).webp({ quality: 85, effort: 6 }).toBuffer();

/** Écrit <dossier>/<nom>-<taille>.webp pour chaque taille de ICON_SIZES ; renvoie le poids gagné à 40 px et 120 px */
const writeResizedIcons = async (dir: string, file: string, input: Buffer, log: (msg: string) => void) => {
  const name = file.replace(/\.\w+$/, '');
  for (const size of ICON_SIZES) {
    let out: Buffer;
    try {
      out = await resizeIcon(input, size);
    } catch (err) {
      // Image illisible par sharp : l'original sous le nom attendu, pour que srcset ne mène pas à une erreur 404
      log(`Icône ${file} non réduite (${(err as Error).message}) : original recopié`);
      out = input;
    }
    await writeFile(join(dir, `${name}-${size}.webp`), out);
  }
};

/* ---------- Données GitHub ---------- */

// Emplacements courants d'une icône dans un dépôt
const ICON_CANDIDATES = [
  'build/icon.png',
  'app/build/icon.png',
  'branding/icon.svg',
  'icon.png',
  'icon.svg',
  'logo.png',
  'logo.svg',
  'assets/icon.png',
  'assets/logo.png',
  'resources/icon.png',
  'public/icon.png',
  'public/logo.png',
  'src/assets/icon.png',
  '.github/icon.png',
  'docs/icon.png',
];

const githubHeaders = (): Record<string, string> => ({
  Accept: 'application/vnd.github+json',
  'User-Agent': 'romainpiau.dev-build',
  // Jeton facultatif (variable GITHUB_TOKEN du build Cloudflare) : évite la limite de 60 requêtes / heure
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
});

const getJson = async <T>(url: string, headers: Record<string, string> = {}): Promise<T> => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
};

/** Icônes trouvées dans les dépôts eux-mêmes, à écrire dans dist/data/icons/ */
const repoIconFiles = new Map<string, Buffer>();

const findRepoIcon = async (repo: Repo): Promise<string | null> => {
  for (const path of ICON_CANDIDATES) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${repo.full_name}/HEAD/${path}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 1_500_000) continue; // trop lourd pour une vignette
      const file = `${repo.name}.${path.split('.').pop()}`;
      repoIconFiles.set(file, buf);
      return `/data/icons/${file}`;
    } catch {
      /* emplacement suivant */
    }
  }
  return null;
};

const loadBuildData = async (
  { githubUser, iconsDir, featured, site }: Options,
  build: boolean,
  log: (msg: string) => void,
): Promise<BuildData> => {
  // 1. icônes choisies à la main (prioritaires)
  const icons: Record<string, string> = {};
  for (const file of existsSync(iconsDir) ? readdirSync(iconsDir) : []) {
    const m = /^(.+)\.(webp|png|svg)$/.exec(file);
    // ?v=<empreinte> : une icône remplacée s'affiche tout de suite malgré le cache (une semaine) de /icons/
    if (m)
      icons[m[1]] = `/icons/${file}?v=${createHash('sha256')
        .update(readFileSync(join(iconsDir, file)))
        .digest('hex')
        .slice(0, 8)}`;
  }

  // 2. dépôts publics : API GitHub, sinon la liste du site en ligne (dernier build réussi)
  let repos: Repo[] | null = null;
  try {
    const all = await getJson<Repo[]>(
      `https://api.github.com/users/${githubUser}/repos?per_page=100&sort=pushed`,
      githubHeaders(),
    );
    repos = all.filter((r) => !r.fork && !r.private && !r.archived).map(slimRepo);
    if (build)
      await Promise.all(
        repos.map(async (r) => {
          r.icon = icons[r.name] || (await findRepoIcon(r));
        }),
      );
    else
      repos.forEach((r) => {
        r.icon = icons[r.name] || null;
      });
    log(
      `Dépôts GitHub : ${repos.length} (icônes : ${
        repos
          .filter((r) => r.icon)
          .map((r) => r.name)
          .join(', ') || 'aucune'
      })`,
    );
  } catch (err) {
    try {
      // /api/repos (liste et releases à jour à l'heure près), sinon la liste figée du dernier build.
      // Les icônes trouvées par l'ancien build ne seront pas republiées : on ne garde que les nôtres
      const online = await getJson<Repo[]>(`${site}/api/repos`).catch(() => getJson<Repo[]>(`${site}/data/repos.json`));
      if (!Array.isArray(online) || !online.length) throw new Error('liste vide', { cause: err });
      repos = online.map((r) => ({
        ...slimRepo(r),
        icon: icons[r.name] || null,
      }));
      log(
        `API GitHub indisponible (${(err as Error).message}) : liste reprise du site en ligne (${repos.length} dépôts).`,
      );
    } catch {
      log(`API GitHub indisponible (${(err as Error).message}) : la page chargera les dépôts depuis le navigateur.`);
    }
  }

  // 3. dernière release de chaque dépôt (bouton « Télécharger » quand elle a des fichiers)
  if (repos) {
    await Promise.all(
      repos.map(async (r) => {
        const release = await latestRelease(r.full_name, process.env.GITHUB_TOKEN);
        if (release !== undefined) r.release = release;
      }),
    );
    const unknown = repos.filter((r) => r.release === undefined).length;
    const downloads = repos.filter(isDownloadable).map((r) => `${r.name} ${r.release!.tag}`);
    log(
      `Releases téléchargeables : ${downloads.join(', ') || 'aucune'}${unknown ? ` (${unknown} dépôt(s) sans réponse de GitHub)` : ''}`,
    );
  }

  // 4. nombre de dépôts (privés compris avec le jeton du compte), sinon ceux du site en ligne
  let counts = await repoCounts(githubUser, process.env.GITHUB_TOKEN);
  if (!counts) {
    try {
      counts = (await getJson<{ repos: RepoCounts | null }>(`${site}/data/profile.json`)).repos;
    } catch {
      /* inconnu */
    }
  }
  log(
    `Nombre de dépôts : ${counts ? `${counts.public} publics, ${counts.private ?? '?'} privés (jeton : ${counts.auth ?? '?'})` : 'inconnu'}`,
  );

  // 5. version des projets sans release (applis web) : package.json de leur branche déployée.
  // Dépôt privé sans jeton qui le voit : la version de secours (fallback)
  const versions: Record<string, string> = {};
  await Promise.all(
    Object.entries(featured).map(async ([key, { repo, packageVersion: branch }]) => {
      if (!branch) return;
      const fullName = `${githubUser}/${repo}`;
      try {
        const pkg = await getJson<{ version?: string }>(
          process.env.GITHUB_TOKEN
            ? `https://api.github.com/repos/${fullName}/contents/package.json?ref=${encodeURIComponent(branch)}`
            : `https://raw.githubusercontent.com/${fullName}/${encodeURIComponent(branch)}/package.json`,
          process.env.GITHUB_TOKEN ? { ...githubHeaders(), Accept: 'application/vnd.github.raw+json' } : {},
        );
        if (pkg.version) versions[key] = versionLabel(pkg.version);
      } catch (err) {
        log(`Version de ${repo} (package.json, ${branch}) inconnue (${(err as Error).message}) : version de secours`);
      }
    }),
  );
  if (Object.keys(versions).length)
    log(
      `Versions lues dans package.json : ${Object.entries(versions)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ')}`,
    );

  return { repos, counts, icons, featured, versions, githubUser };
};

/* ---------- Après le build ---------- */

const htmlFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : [],
  );

/** Empreintes SHA-256 des scripts écrits dans les pages (hors données JSON) */
const inlineScriptHashes = (out: string): string[] => {
  const hashes = new Set<string>();
  for (const file of htmlFiles(out)) {
    for (const [, attrs, body] of readFileSync(file, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\bsrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs) || !body.trim()) continue;
      hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
    }
  }
  return [...hashes];
};

const sitemap = (site: string, langs: string[]) => {
  const today = new Date().toISOString().slice(0, 10);
  const urls = PAGES.filter((p) => !p.single && !p.noindex).flatMap((p) =>
    langs.map(
      (lang) => `  <url>
    <loc>${site}/${lang}/${p.path}</loc>
    <lastmod>${today}</lastmod>
${langs.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${site}/${l}/${p.path}"/>`).join('\n')}
    <xhtml:link rel="alternate" hreflang="x-default" href="${p.path ? `${site}/en/${p.path}` : `${site}/`}"/>
  </url>`,
    ),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
};

/* ---------- Plugin ---------- */

export default function sitePages(options: Options): Plugin {
  const src = resolve(options.src);
  let config: ResolvedConfig;
  let data: BuildData;

  return {
    name: 'site-pages',

    async config(_, { command }) {
      data = await loadBuildData(options, command === 'build', (msg) => console.log(`[site] ${msg}`));
      const inputs = renderPages(src, options.site, data);
      return { build: { rolldownOptions: { input: inputs } } };
    },

    configResolved(resolved) {
      config = resolved;
    },

    // Précharge les polices du titre et du texte (alphabet latin) pour un affichage sans saut
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (!ctx.bundle) return;
        return Object.keys(ctx.bundle)
          .filter((file) => /\/(inter|space-grotesk)-latin-wght-normal-[\w-]+\.woff2$/.test(file))
          .map((file) => ({
            tag: 'link',
            attrs: { rel: 'preload', href: `/${file}`, as: 'font', type: 'font/woff2', crossorigin: '' },
            injectTo: 'head' as const,
          }));
      },
    },

    // Développement : pages régénérées à chaque modification d'une page, d'un morceau ou des textes ;
    // « / » → langue par défaut
    configureServer(server) {
      const watched = ['pages', 'partials', 'i18n'].map((d) => join(src, d));
      server.watcher.add(watched);
      server.watcher.on('change', (file) => {
        if (watched.some((dir) => !relative(dir, file).startsWith('..'))) {
          renderPages(src, options.site, data);
          server.ws.send({ type: 'full-reload' });
        }
      });
      // Copies réduites des icônes, générées à la demande (au build, elles sont écrites dans dist/)
      server.middlewares.use((req, res, next) => {
        const m = /^\/icons\/([\w.-]+)-(\d+)\.webp(?:\?|$)/.exec(req.url ?? '');
        const original =
          m && ICON_SIZES.includes(Number(m[2]))
            ? readdirSync(options.iconsDir).find((f) => f.replace(/\.(webp|png|jpe?g)$/, '') === m[1])
            : undefined;
        if (!m || !original) return next();
        resizeIcon(readFileSync(join(options.iconsDir, original)), Number(m[2])).then(
          (buf) => {
            res.setHeader('Content-Type', 'image/webp');
            res.end(buf);
          },
          (err: Error) => next(err),
        );
      });
      server.middlewares.use((req, _res, next) => {
        if (req.url === '/' || req.url?.startsWith('/?')) req.url = `/${options.defaultLang}/${req.url.slice(1)}`;
        next();
      });
    },

    async closeBundle() {
      if (config.command !== 'build') return;
      const out = resolve(config.root, config.build.outDir);
      const log = (msg: string) => config.logger.info(msg);

      // Repli si la fonction de langue (functions/index.ts) ne tourne pas
      copyFileSync(join(out, options.defaultLang, 'index.html'), join(out, 'index.html'));

      // Dépôts et icônes, pour la mise à jour dans le navigateur et la Function /api/repos
      await mkdir(join(out, 'data', 'icons'), { recursive: true });
      await writeFile(join(out, 'data', 'icons.json'), JSON.stringify(data.icons));
      if (data.repos) await writeFile(join(out, 'data', 'repos.json'), JSON.stringify(data.repos));
      await writeFile(
        join(out, 'data', 'profile.json'),
        JSON.stringify({ repos: data.counts, at: new Date().toISOString() }),
      );
      for (const [file, buf] of repoIconFiles) await writeFile(join(out, 'data', 'icons', file), buf);

      // Copies réduites des icônes d'image (choisies à la main et trouvées dans les dépôts) ; les originaux
      // restent servis tels quels
      const rasters: [string, string, Buffer][] = [
        ...readdirSync(options.iconsDir)
          .filter((f) => /\.(webp|png|jpe?g)$/.test(f))
          .map((f): [string, string, Buffer] => [join(out, 'icons'), f, readFileSync(join(options.iconsDir, f))]),
        ...[...repoIconFiles]
          .filter(([f]) => /\.(webp|png|jpe?g)$/.test(f))
          .map(([f, buf]): [string, string, Buffer] => [join(out, 'data', 'icons'), f, buf]),
      ];
      await Promise.all(rasters.map(([dir, file, buf]) => writeResizedIcons(dir, file, buf, log)));
      log(`Icônes réduites (${ICON_SIZES.join(', ')} px) : ${rasters.length}`);

      await writeFile(join(out, 'sitemap.xml'), sitemap(options.site, languages(src)));

      // CSP : seuls les scripts en ligne écrits par nous sont autorisés, par leur empreinte
      const headersFile = join(out, '_headers');
      const hashes = inlineScriptHashes(out);
      const headers = readFileSync(headersFile, 'utf8');
      if (!headers.includes('__CSP_SCRIPT_HASHES__'))
        throw new Error('_headers : marqueur __CSP_SCRIPT_HASHES__ introuvable');
      writeFileSync(headersFile, headers.replace('__CSP_SCRIPT_HASHES__', hashes.join(' ')));
      log(`CSP : ${hashes.length} script(s) en ligne autorisé(s)`);
    },
  };
}
