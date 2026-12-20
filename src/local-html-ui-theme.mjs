// Neutral, self-contained tokens for the editor's closed shadow roots.
// The document's own colors are untouched.
const dark='--pc-scheme:dark;--pc-ink:#f4f4f4;--pc-muted:#c1c1c1;--pc-solid:#242424;--pc-field:#303030;--pc-hover:#414141;--pc-border:#5b5b5b;--pc-focus:#e4e4e4;--pc-key:#f0f0f0;--pc-on:#202020;--pc-danger:#ffb9b9;--pc-glass:rgba(37,37,37,.94);--pc-ghost:rgba(230,230,230,.19);--pc-shadow:0 8px 24px rgba(0,0,0,.35);';
const light='--pc-scheme:light;--pc-ink:#232323;--pc-muted:#565656;--pc-solid:#fff;--pc-field:#f5f5f5;--pc-hover:#e8e8e8;--pc-border:#b0b0b0;--pc-focus:#454545;--pc-key:#333;--pc-on:#fff;--pc-danger:#982e2e;--pc-glass:rgba(255,255,255,.94);--pc-ghost:rgba(55,55,55,.15);--pc-shadow:0 8px 24px rgba(0,0,0,.16);';
export const localChrome=
 ':host{'+light+'}:host > *{color:var(--pc-ink);color-scheme:var(--pc-scheme)}'+
 '@media(prefers-color-scheme:dark){:host{'+dark+'}}'+
 ':host-context(html.dark),:host-context(html[data-theme="dark"]),:host-context(html[data-lh-theme="dark"]){'+dark+'}'+
 ':host-context(html.light),:host-context(html[data-theme="light"]),:host-context(html[data-lh-theme="light"]){'+light+'}';
export const localGlass=selectors=>
 selectors+'{background:var(--pc-solid);border:1px solid var(--pc-border);border-radius:14px;box-shadow:var(--pc-shadow)}'+
 '@supports(backdrop-filter:blur(12px)){'+selectors+'{background:var(--pc-glass);backdrop-filter:blur(12px)}}'+
 '@media(prefers-reduced-transparency:reduce),(forced-colors:active){'+selectors+'{background:var(--pc-solid);backdrop-filter:none}}';
