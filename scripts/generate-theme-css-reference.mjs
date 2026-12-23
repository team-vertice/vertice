// Generates extensions/vertice-themes/lib/css-reference.json from the app's
// CSS. The VS Code extension uses it to suggest Vértice classes, custom
// properties and keyframes inside styles.vertice-theme.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceDir = join(root, "client", "src");
const target = join(
  root,
  "extensions",
  "vertice-themes",
  "lib",
  "css-reference.json",
);

function listCss(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) listCss(file, out);
    else if (entry.name.endsWith(".css")) out.push(file);
  }
  return out;
}

const classes = new Set();
const variables = new Map();
const keyframes = new Set();

const paletteVars = [
  "--lime",
  "--lime-text",
  "--lime-dark",
  "--brand-light",
  "--brand-mid",
  "--brand-dark",
  "--lime-hover",
  "--canvas",
  "--panel",
  "--panel-soft",
  "--ink",
  "--ink-light",
  "--ink-canvas",
  "--ink-panel",
  "--ink-panel-soft",
  "--ink-field",
  "--field",
  "--muted",
  "--faint",
  "--line",
  "--coral",
  "--yellow",
  "--erro",
  "--on-accent",
  "--status-online",
  "--status-away",
  "--status-busy",
  "--status-offline",
  "--avatar-a",
  "--avatar-b",
  "--avatar-c",
  "--avatar-d",
  "--avatar-a-ink",
  "--avatar-b-ink",
  "--avatar-c-ink",
  "--avatar-d-ink",
  "--bot",
  "--on-bot",
  "--mention",
  "--on-mention",
  "--link",
  "--command-prefix",
  "--command-name",
  "--attachment",
  "--preview",
];

const paletteDescriptions = {
  "--lime": "Cor de destaque (accent) do tema",
  "--lime-text": "Texto legível sobre o accent",
  "--lime-dark": "Accent escurecido",
  "--lime-hover": "Accent no estado hover",
  "--canvas": "Cor de fundo geral (canvas)",
  "--panel": "Cor dos painéis",
  "--panel-soft": "Painéis em tom suave/secundário",
  "--ink": "Cor do texto principal sobre o canvas",
  "--ink-light": "Texto principal em áreas claras",
  "--ink-canvas": "Texto calculado para o canvas",
  "--ink-panel": "Texto calculado para os painéis",
  "--muted": "Texto secundário/desabilitado",
  "--line": "Cor das linhas e bordas",
  "--danger": "Cor de perigo/erro",
  "--warning": "Cor de aviso",
  "--status-online": "Indicador de presença online",
  "--status-away": "Indicador de presença ausente",
  "--status-busy": "Indicador de presença ocupado",
  "--status-offline": "Indicador de presença offline",
  "--avatar-a": "Cor do avatar A",
  "--avatar-b": "Cor do avatar B",
  "--avatar-c": "Cor do avatar C",
  "--avatar-d": "Cor do avatar D",
  "--bot": "Cor de destaque de bots/APPs",
  "--mention": "Cor de menções em mensagens",
  "--link": "Cor de links",
  "--command-prefix": "Cor do prefixo de comandos",
  "--command-name": "Cor do nome de comandos",
  "--attachment": "Cor de anexos e cards",
  "--preview": "Cor de previews de links",
};

const backgroundDescriptions = {
  "--theme-bg-color": "Cor de fundo do tema (background)",
  "--theme-bg-gradient": "Gradiente de fundo do tema",
  "--theme-bg-image": "Imagem de fundo do tema",
  "--theme-bg-overlay": "Camada de overlay do fundo",
  "--theme-bg-position": "Posição do fundo (position)",
  "--theme-bg-fit": "Ajuste do fundo (cover/contain)",
  "--theme-bg-filter": "Filtro aplicado ao fundo (blur)",
  "--theme-bg-transform": "Transformação aplicada ao fundo",
  "--theme-motion-duration": "Duração das animações do tema",
  "--theme-motion-ease": "Curva das animações do tema",
  "--theme-motion-entry": "Animação de entrada dos painéis",
};

for (const file of listCss(sourceDir)) {
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // Classes from rule preludes (selectors). Values/URLs are inside blocks.
  for (const match of css.matchAll(/([^{}]+)\{/g)) {
    const prelude = match[1].trim();
    if (!prelude || prelude.startsWith("@")) continue;
    for (const token of prelude.matchAll(/\.(-?[A-Za-z_][\w-]*)/g))
      classes.add(token[1]);
  }
  for (const match of css.matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*([^;}{]+);/g)) {
    const name = match[1];
    const value = match[2].trim().replace(/\s+/g, " ").slice(0, 140);
    if (!variables.has(name))
      variables.set(name, {
        name,
        value,
        description: `Valor padrão no app: ${value}`,
      });
  }
  for (const match of css.matchAll(/@keyframes\s+([\w-]+)/g))
    keyframes.add(match[1]);
}

for (const name of paletteVars) {
  if (!variables.has(name))
    variables.set(name, {
      name,
      value: `var(${name.replace(/^--/, "--theme-")})`,
      description: paletteDescriptions[name] ?? "Variável do tema",
    });
  const themeAlias = name.replace(/^--/, "--theme-");
  if (!variables.has(themeAlias))
    variables.set(themeAlias, {
      name: themeAlias,
      value: `var(${name})`,
      description: `Alias por tema de ${name}`,
    });
}

for (const [name, description] of Object.entries(backgroundDescriptions)) {
  if (!variables.has(name))
    variables.set(name, {
      name,
      value: "",
      description,
    });
}

// Explicit classes that are central to advanced CSS even if added in the
// future in another stylesheet location.
classes.add("app-shell");
classes.add("sidebar");
classes.add("room-glyph");

const result = {
  version: 1,
  classes: [...classes].sort((a, b) => a.localeCompare(b)),
  variables: [...variables.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  ),
  keyframes: [...keyframes].sort((a, b) => a.localeCompare(b)),
};

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`);
console.log(
  `css reference: ${result.classes.length} classes, ${result.variables.length} variables, ${result.keyframes.length} keyframes -> ${target}`,
);
