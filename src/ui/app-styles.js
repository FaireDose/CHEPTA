// Styles for the workbench (CHEPTA.app): navigation bar, toolbar, Inputs / canvas / Results,
// drawer, status bar. Scoped under .fug-app; the base tokens and the
// view styles come from styles.js. Light and dark follow the host page, as in styles.js:
// prefers-color-scheme, overridden by data-theme="light|dark" on <html>.
import { injectPropertiesStyles } from "./styles.js";

const LIGHT = `
  --fa-bar:#1f2d3b; --fa-bar-fg:#b6c3d0; --fa-bar-strong:#ffffff; --fa-bar-accent:#8ab9f1;
  --fa-ribbon:#f6f7f9; --fa-edge:#d9dee4; --fa-canvas:#ffffff; --fa-panel:#f3f5f7; --fa-status:#e9edf1;
  --fa-hover:rgba(28,92,171,.08); --fa-pressed:#dbe7f6; --fa-pressed-fg:#113b70; --fa-pressed-edge:rgba(28,92,171,.28);
  --fa-ok:#1a9d6e; --fa-busy:#d99100; --fa-bad:#c93434; --fa-mark:#d9822b; --fa-energy:#c0392b;
  --fa-t-fitted-bg:#e1f3ea; --fa-t-fitted:#0c6443; --fa-t-standard-bg:#e1ebf8; --fa-t-standard:#174f94;
  --fa-t-databank-bg:#eceff2; --fa-t-databank:#46505a; --fa-t-none-bg:#fbe9e9; --fa-t-none:#8a1c1c;
  --fa-t-predicted-bg:#fff2d6; --fa-t-predicted:#6b4a00; --fa-t-user-bg:#f1e6fa; --fa-t-user:#5b2a86;
  --fug-s1:#2a78d6; --fug-s2:#eb6834; --fug-s3:#1baf7a; --fug-s4:#eda100; --fug-s5:#e87ba4; --fug-s6:#4a3aa7;`;
const DARK = `
  --fa-bar:#0d1216; --fa-bar-fg:#8d99a5; --fa-bar-strong:#eef1f3; --fa-bar-accent:#6da7ec;
  --fa-ribbon:#20262c; --fa-edge:#323a42; --fa-canvas:#1a1e22; --fa-panel:#1d2227; --fa-status:#14181c;
  --fa-hover:rgba(109,167,236,.10); --fa-pressed:#21344a; --fa-pressed-fg:#d3e5fb; --fa-pressed-edge:rgba(109,167,236,.35);
  --fa-ok:#2bb582; --fa-busy:#e0a526; --fa-bad:#ef6b6b; --fa-mark:#e39a4c; --fa-energy:#f07a6e;
  --fa-t-fitted-bg:#16352a; --fa-t-fitted:#8fdcbc; --fa-t-standard-bg:#1b2e45; --fa-t-standard:#a9cbf5;
  --fa-t-databank-bg:#2a3036; --fa-t-databank:#b3bbc2; --fa-t-none-bg:#3a1c1c; --fa-t-none:#f3b0b0;
  --fa-t-predicted-bg:#3a2e12; --fa-t-predicted:#f2d48a; --fa-t-user-bg:#33233f; --fa-t-user:#dbbdf3;
  --fug-s1:#3987e5; --fug-s2:#d95926; --fug-s3:#199e70; --fug-s4:#c98500; --fug-s5:#d55181; --fug-s6:#9085e9;`;

export const APP_CSS = `
.fug.fug-app{${LIGHT} padding:0; gap:0; max-width:none; width:100%; display:flex; flex-direction:column; overflow:hidden; overflow:clip;
  font-size:13px; line-height:1.45; background:var(--fa-canvas); border-radius:10px; min-width:0}
@media (prefers-color-scheme: dark){ :root:not([data-theme="light"]) .fug.fug-app{${DARK}} }
:root[data-theme="dark"] .fug.fug-app{${DARK}}
.fug-app button{font-family:inherit}
.fug-app .fug-ico .a{stroke:var(--fug-accent)}
.fug-app input[type=text],.fug-app input[type=search],.fug-app select{font:inherit; font-size:12.5px; padding:3px 7px; border:1px solid var(--fug-rule);
  border-radius:5px; background:var(--fug-bg); color:var(--fug-fg); min-width:0; max-width:100%}
.fug-app input[type=text]{font-variant-numeric:tabular-nums}
.fug-app input:focus-visible,.fug-app select:focus-visible,.fug-app button:focus-visible{outline:2px solid var(--fug-accent); outline-offset:1px}

/* navigation bar: workspaces (tasks), then the supporting utilities */
.fa-titlebar{margin:0; max-width:none; align-self:stretch; flex-wrap:nowrap; display:flex; align-items:stretch; gap:18px; background:var(--fa-bar); color:var(--fa-bar-fg); padding:0 6px 0 14px; min-height:44px}
.fa-brand{display:flex; align-items:center; gap:8px; color:var(--fa-bar-strong); font-weight:600; font-size:14px; letter-spacing:.01em}
.fa-brand .chepta-logo{display:block; width:84px; height:auto; flex:none}
.fa-nav{display:flex; align-items:flex-end; gap:2px; min-width:0}
.fa-nav-btn{display:flex; align-items:center; gap:7px; border:0; background:transparent; color:inherit; font-size:13px; font-weight:500;
  padding:9px 14px 10px; border-radius:7px 7px 0 0; cursor:pointer; white-space:nowrap; position:relative}
.fa-nav-btn .fug-ico .a{stroke:currentColor}
.fa-nav-btn:hover{color:var(--fa-bar-strong); background:rgba(255,255,255,.07)}
.fa-nav-btn[aria-current="page"]{background:var(--fa-ribbon); color:var(--fug-fg); font-weight:600}
.fa-nav-btn[aria-current="page"] .fug-ico{color:var(--fug-accent)}
.fa-nav-btn[aria-current="page"] .fug-ico .a{stroke:var(--fug-accent)}
.fa-nav-btn[aria-current="page"]::before{content:""; position:absolute; left:10px; right:10px; top:0; height:2px; border-radius:0 0 2px 2px; background:var(--fug-accent)}
.fa-ribbon-closed .fa-nav-btn[aria-current="page"]{background:var(--fa-canvas)}
.fa-nav-short{display:none}
.fa-file-btn{margin-right:8px; border-right:1px solid rgba(255,255,255,.12) !important}
.fa-file-btn[aria-expanded="true"]{color:var(--fa-bar-strong); background:rgba(255,255,255,.1)}
.fa-subnav{display:flex; flex-wrap:wrap; align-items:center; gap:2px 4px; padding:4px 10px 0; background:var(--fa-ribbon); border-bottom:1px solid var(--fug-rule)}
.fa-subnav[hidden]{display:none}
.fa-sub-btn{display:inline-flex; align-items:center; gap:6px; border:0; background:transparent; color:var(--fug-fg2); font:inherit; font-size:12.5px; padding:6px 10px 7px; border-bottom:2px solid transparent; cursor:pointer}
.fa-sub-btn:hover{color:var(--fug-fg)}
.fa-sub-btn[aria-current="page"]{color:var(--fug-fg); font-weight:600; border-bottom-color:var(--fug-accent)}
.fa-sub-btn[aria-current="page"] .fug-ico{color:var(--fug-accent)}
.fa-sub-btn.is-locked{opacity:.55; cursor:not-allowed}
.fa-sub-btn.is-locked small{font-size:10.5px; color:var(--fug-muted)}
.fa-utils{display:flex; align-items:center; gap:2px; margin-left:auto; padding-left:12px; border-left:1px solid rgba(255,255,255,.12); align-self:center; min-height:28px}
.fa-util-btn{display:flex; align-items:center; gap:6px; border:1px solid transparent; background:transparent; color:var(--fa-bar-fg); font-size:12.5px;
  padding:4px 9px; border-radius:6px; cursor:pointer; white-space:nowrap}
.fa-util-btn .fug-ico .a{stroke:var(--fa-bar-accent)}
.fa-util-btn:hover{color:var(--fa-bar-strong); background:rgba(255,255,255,.08)}
.fa-util-btn[aria-expanded="true"]{color:var(--fa-bar-strong); background:rgba(255,255,255,.12); border-color:rgba(255,255,255,.18)}
.fa-titlebar .fa-icon-btn{color:var(--fa-bar-fg); align-self:center}
.fa-titlebar .fa-icon-btn:hover{color:var(--fa-bar-strong); background:rgba(255,255,255,.08)}
.fug-app .fa-titlebar button:focus-visible{outline:2px solid var(--fa-bar-accent); outline-offset:-2px}
.fug-app .fa-titlebar .fa-nav-btn[aria-current="page"]:focus-visible{outline-color:var(--fug-accent)}
.fa-visually-hidden{position:absolute !important; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap}

/* ribbon */
.fa-ribbon{display:flex; flex-wrap:wrap; row-gap:6px; align-items:stretch; background:var(--fa-ribbon); border-bottom:1px solid var(--fa-edge); padding:6px 4px 0; min-height:104px}
.fa-group{display:flex; flex-direction:column; padding:0 10px; border-right:1px solid var(--fa-edge); flex:0 0 auto}
.fa-group:last-child{border-right:0}
.fa-group-body{display:flex; align-items:center; gap:3px; flex:1}
.fa-group-label{font-size:11px; color:var(--fug-muted); text-align:center; padding:3px 0 5px; white-space:nowrap}
.fa-btn{border:1px solid transparent; background:transparent; color:var(--fug-fg); border-radius:6px; cursor:pointer; font-size:12px}
.fa-btn .fug-ico{color:var(--fug-fg2); flex:none}
.fa-big{display:flex; flex-direction:column; align-items:center; gap:4px; padding:7px 8px 5px; min-width:66px; line-height:1.2}
.fa-small{display:flex; align-items:center; gap:7px; padding:3px 8px 3px 6px; white-space:nowrap; text-align:left; line-height:1.3}
.fa-btn:hover:not(:disabled){background:var(--fa-hover)}
.fa-btn[aria-pressed="true"]{background:var(--fa-pressed); color:var(--fa-pressed-fg); border-color:var(--fa-pressed-edge)}
.fa-btn[aria-pressed="true"] .fug-ico{color:var(--fa-pressed-fg)}
.fa-btn:disabled{opacity:.4; cursor:default}
/* a locked block (on the roadmap): small and muted, as "not available yet" in the workspace tabs */
.fa-btn.fa-small.is-locked{font-size:11px; gap:4px; color:var(--fug-muted); opacity:.8}
.fa-btn.fa-small.is-locked .fug-ico{width:14px; height:14px}
.fa-glyph{font-family:"Cambria Math",Cambria,"STIX Two Math","Times New Roman",serif; font-style:italic; font-size:15px; font-weight:500; color:var(--fug-accent);
  min-width:26px; text-align:center; line-height:1}
.fa-glyph sub,.fa-glyph sup{font-size:.62em; font-style:normal}
.fa-stack{display:flex; flex-direction:column; gap:4px; justify-content:center; min-height:72px}
.fa-rows2{display:grid; grid-template-rows:repeat(2, auto); grid-auto-flow:column; gap:2px 2px; align-content:center}
.fa-tools{grid-template-columns:repeat(3, auto) auto}
.fa-icon-only{padding:4px 6px}
.fa-rows2 .fa-small{gap:5px; padding:3px 6px 3px 4px}
.fa-ribbon .fa-group:has(.fa-rows2){padding:0 7px}
.fa-icon-only span{display:none}
.fa-group.fa-push{margin-left:auto}
.fa-cols{display:grid; grid-template-rows:repeat(3, auto); grid-auto-flow:column; gap:1px 2px}
.fug-app .fa-field{display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12px; color:var(--fug-fg2)}
.fug-app .fa-field-wide{justify-content:flex-start; margin-bottom:4px} .fug-app .fa-field-wide input{flex:1; min-width:0}
.fa-hint{font-size:11px; color:var(--fug-muted); padding:0 2px}
.fa-seg button{font-size:12px; padding:4px 10px}
.fa-models{gap:3px}
.fa-canvas-foot{padding:10px 0 4px; border-top:1px solid var(--fug-rule); margin-top:10px}
.fa-canvas-foot[hidden]{display:none}
.fug-app .fa-model-picker{display:grid; grid-template-columns:auto minmax(9.5em,13em); align-items:center; gap:3px 8px}
.fug-app .fa-model-field{display:contents}
.fug-app .fa-model-field > span{font-size:11px; color:var(--fug-muted); text-align:right}
.fug-app .fa-model-field select{width:100%}
.fug-app .fa-in-body .fa-model-picker,.fug-app .fa-left .fa-model-picker{grid-template-columns:auto 1fr; margin:6px 0}
.fa-model-row{display:flex; align-items:center; gap:6px}
.fa-model-cap{font-size:11px; color:var(--fug-muted); min-width:4.4em; text-align:right}
.fa-model-family{display:flex; flex-direction:column; gap:2px; padding-left:6px; border-left:2px solid transparent; border-radius:1px}
.fa-model-family.is-on{border-left-color:var(--fug-accent)}
.fa-model-sub .fa-model-cap{font-size:10.5px}
.fa-model-sub .fa-seg button{font-size:11px; padding:1px 8px}
.fa-model-sub.is-off{opacity:.45}
.fa-seg button:disabled{cursor:not-allowed}
.fa-units{display:grid; grid-template-columns:auto auto auto auto; gap:5px 10px; align-items:center; font-size:12px; color:var(--fug-fg2)}
.fa-units .fug-seg{justify-self:start}
.fa-about{font-size:12px; max-width:220px}
.fa-theme{display:flex; align-items:center; gap:8px; color:var(--fug-fg)}

/* body */
.fa-body{display:flex; align-items:stretch; min-height:560px; flex:1}
.fa-left{flex:0 0 252px; background:var(--fa-panel); border-right:1px solid var(--fug-rule); padding-bottom:12px; min-width:0}
.fa-right{flex:0 0 312px; background:var(--fa-panel); border-left:1px solid var(--fug-rule); min-width:0}
.fa-canvas{flex:1 1 auto; min-width:0; padding:14px 20px 20px; display:flex; flex-direction:column; gap:12px; background:var(--fa-canvas)}
.fa-panel-head{display:flex; justify-content:space-between; align-items:center; padding:11px 12px 6px; font-size:12px; font-weight:600; color:var(--fug-fg)}
.fa-panel-sub{font-size:12px; font-weight:600; color:var(--fug-fg); padding:12px 12px 5px}
.fa-panel-toggle{width:100%; border:0; background:transparent; cursor:pointer; font-family:inherit; text-align:left}
.fa-panel-toggle:hover{color:var(--fug-accent)}
.fa-panel-toggle .fa-count{display:inline-flex; align-items:center; gap:4px}
.fa-count{font-weight:500; color:var(--fug-muted); font-variant-numeric:tabular-nums}
.fa-empty{font-size:12px; color:var(--fug-fg2); padding:2px 12px}
.fa-chips{list-style:none; margin:0; padding:0 8px; display:grid; gap:4px}
.fa-chip{display:grid; grid-template-columns:18px minmax(0,1fr) auto 22px; align-items:center; gap:7px; background:var(--fug-bg);
  border:1px solid var(--fug-rule); border-radius:6px; padding:4px 3px 4px 6px; font-size:12.5px}
.fa-chip-n{width:18px; height:18px; border-radius:50%; background:var(--fug-accent); color:var(--fug-on-accent); font-size:10.5px; font-weight:600;
  display:grid; place-items:center; font-variant-numeric:tabular-nums}
.fa-chip-name{overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
.fa-chip-f,.fa-lib-f{font-size:11px; color:var(--fug-muted)}
.fa-x{border:0; background:transparent; color:var(--fug-muted); width:22px; height:22px; border-radius:4px; display:grid; place-items:center; cursor:pointer; padding:0}
.fa-x:hover{background:var(--fa-hover); color:var(--fug-fg)}
.fa-pairs ul{list-style:none; margin:0; padding:0 12px; display:grid; gap:4px; font-size:12px}
.fa-pairs li{display:flex; justify-content:space-between; align-items:center; gap:8px; color:var(--fug-fg2)}
.fa-search{margin:0 8px 6px; display:flex; align-items:center; gap:6px; border:1px solid var(--fug-rule); background:var(--fug-bg); border-radius:6px; padding:0 8px; color:var(--fug-muted)}
.fa-search:focus-within{outline:2px solid var(--fug-accent); outline-offset:1px}
.fug-app .fa-search input{border:0; background:transparent; flex:1; padding:5px 0; outline:none}
.fa-lib{padding:0 6px; display:grid; gap:1px}
.fa-lib-head{font-size:11px; color:var(--fug-muted); padding:7px 6px 2px}
.fa-lib-row{display:grid; grid-template-columns:16px minmax(0,1fr) auto; gap:8px; align-items:center; border:0; background:transparent; text-align:left;
  padding:4px 6px; border-radius:5px; cursor:pointer; color:var(--fug-fg); font-size:12.5px}
.fa-lib-row:hover:not(:disabled){background:var(--fa-hover)}
.fa-lib-row:disabled{opacity:.45; cursor:default}
.fa-check{width:15px; height:15px; border:1.5px solid var(--fug-muted); border-radius:4px; display:grid; place-items:center; color:var(--fug-on-accent)}
.fa-lib-row[aria-pressed="true"] .fa-check{background:var(--fug-accent); border-color:var(--fug-accent)}
.fa-lib-row[aria-pressed="true"] .fa-check .fug-ico{stroke-width:2.6}

/* canvas */
.fa-canvas-bar{display:flex; justify-content:space-between; align-items:flex-start; gap:12px}
.fa-canvas-title{min-width:0}
.fa-canvas-title h2{font-size:17px; font-weight:600; margin:0; line-height:1.3; text-wrap:balance}
.fa-sub{font-size:12px; color:var(--fug-fg2); margin-top:1px}
.fa-canvas-tools{display:flex; gap:2px; border:1px solid var(--fug-rule); border-radius:7px; padding:2px; background:var(--fug-bg); flex:none}
.fa-icon-btn{border:0; background:transparent; color:var(--fug-muted); width:30px; height:28px; border-radius:5px; display:grid; place-items:center; cursor:pointer; padding:0}
.fa-icon-btn:hover{background:var(--fa-hover); color:var(--fug-fg)}
.fa-canvas-tools .fa-icon-btn[aria-pressed="true"]{color:var(--fug-accent)}
.fa-canvas-tools .fa-icon-btn[aria-pressed="false"] .fug-ico .a{stroke:currentColor}
.fa-notes{display:grid; gap:8px}
.fa-notes:empty{display:none}
.fa-plot{width:100%; max-width:780px; margin:0 auto; transition:opacity .15s}
.fa-plot:has(>.fs-wrap){max-width:none}
.fa-plot[data-view="ternary"]{max-width:620px}
/* a button inside the canvas (.fug-plot sizes its charts to the width): its icon keeps its own size */
.fa-plot button svg{width:auto; display:inline-block}
.fa-plot[data-view="azeotropes"],.fa-plot[data-view="properties"]{max-width:none}
.fa-busy .fa-plot{opacity:.5}
.fa-nobg .fug-bg-layer{display:none !important}
.fa-below:empty{display:none}
.fa-gaps{font-size:11.5px; color:var(--fug-fg2); margin-top:8px; display:grid; gap:2px; overflow-wrap:anywhere}
.fa-gaps strong{font-weight:600; color:var(--fug-fg)}
.fug-app .fug-props{border:0; padding:0; max-width:none; background:transparent; border-radius:0}
.fug-app .sw{display:inline-block; width:14px; border-top:2px solid; margin-right:6px; vertical-align:middle}
.fug-app .fa-plain{margin:4px 0 8px; padding-left:18px; font-size:13px; line-height:1.45}
.fug-app .fa-plain li{margin:2px 0}
.fug-app .fa-leg{white-space:nowrap}
.fa-cards{display:grid; grid-template-columns:repeat(auto-fill, minmax(250px, 1fr)); gap:12px}
.fa-card{border:1px solid var(--fug-rule); border-radius:8px; padding:10px 12px 12px; display:grid; gap:6px; align-content:start; background:var(--fug-bg)}
.fa-card svg{width:100%; height:auto; display:block}
.fa-card-head{display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:13px}
.fa-card-text{font-size:12px; color:var(--fug-fg2)}
.fa-card.is-missing{border-style:dashed}
.fa-link-btn{justify-self:start; border:0; background:none; color:var(--fug-accent); padding:0; font-size:12px; cursor:pointer; text-decoration:underline; text-underline-offset:2px}
.fa-table{font-size:12.5px}
.fug-app .fa-table th,.fug-app .fa-table td{text-align:left; padding:5px 8px 5px 0}
.fug-app .fa-table th.fa-th2{vertical-align:bottom; line-height:1.25; max-width:9em}
.fug-app .fa-th-unit{display:block; font-weight:400; color:var(--fug-fg2)}
.fug-app .fa-num-table th,.fug-app .fa-num-table td{text-align:right; padding:4px 8px; white-space:nowrap}
.fug-app .fa-num-table th:first-child,.fug-app .fa-num-table td:first-child{text-align:right}
.fug-app th .u{display:block; font-weight:400; font-size:.7rem}
.fug-app .fug-scroll{overflow-x:auto; max-width:100%}
/* a table wider than its box: a shadow at the edge that has more columns (scroll-linked backgrounds, no script) */
.fug-app .fug-scroll{background:linear-gradient(to right, var(--fa-canvas) 30%, transparent) left / 24px 100% no-repeat local,
  linear-gradient(to left, var(--fa-canvas) 30%, transparent) right / 24px 100% no-repeat local,
  radial-gradient(farthest-side at 0 50%, color-mix(in srgb, var(--fug-fg) 32%, transparent), transparent) left / 14px 100% no-repeat scroll,
  radial-gradient(farthest-side at 100% 50%, color-mix(in srgb, var(--fug-fg) 32%, transparent), transparent) right / 14px 100% no-repeat scroll}
/* nothing computed yet: the Results panel says where the results will be */
.fa-right:has(> .fa-readout:empty):has(> .fa-inspector-extra:empty) > .fa-readout::before{content:"The results appear here once the inputs are complete.";
  font-size:12px; color:var(--fug-muted)}

/* inspector: readouts from the existing renderers in the workbench's type */
.fug-app .fug-eyebrow{text-transform:none; letter-spacing:0; font-size:11.5px; font-weight:600; color:var(--fug-fg2)}
.fug-app .fa-right .fug-num,.fug-app .fa-right table{font-family:inherit; font-variant-numeric:tabular-nums; font-size:12.5px}
.fug-app .fa-right .fug-big{font-size:26px}
.fug-app .fa-right .fug-foot{font-size:11.5px}
.fa-right .fug-side{background:transparent; border-radius:0; padding:2px 14px 12px; gap:10px}
.fa-inspector-extra{padding:0 14px 16px; display:grid; gap:4px}
.fa-sec h3{font-size:12px; font-weight:600; margin:0 0 8px; padding-top:12px; border-top:1px solid var(--fug-rule)}
.fa-below .fa-sec h3{font-size:13px; border-top:0; padding-top:4px}
.fa-sources{list-style:none; margin:0; padding:0; display:grid; gap:9px}
/* the lines of a property chart, each with its CSV buttons (charts-view.js linesSection) */
.fa-lines{list-style:none; margin:0; padding:0; display:grid; gap:2px}
.fa-lines li{display:flex; align-items:center; gap:4px}
.fa-lines li>span{flex:1; min-width:0}
.fa-lines small{color:var(--fug-fg2)}
.fa-src-head{display:flex; justify-content:space-between; align-items:flex-start; gap:8px; font-size:12px; font-weight:500}
.fa-src-text{font-size:11.5px; color:var(--fug-fg2); overflow-wrap:anywhere; line-height:1.4; margin-top:1px}
.fa-src-text.is-clamped{display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; cursor:pointer}
.fa-tier{font-size:10.5px; font-weight:500; padding:1px 7px; border-radius:999px; white-space:nowrap; background:var(--fa-t-databank-bg); color:var(--fa-t-databank)}
.fa-tier-fitted{background:var(--fa-t-fitted-bg); color:var(--fa-t-fitted)}
.fa-tier-standard{background:var(--fa-t-standard-bg); color:var(--fa-t-standard)}
.fa-tier-none{background:var(--fa-t-none-bg); color:var(--fa-t-none)}
.fa-tier-predicted{background:var(--fa-t-predicted-bg); color:var(--fa-t-predicted)}
.fa-userdata-row{display:flex; flex-wrap:wrap; align-items:center; gap:4px 10px; margin:4px 0}
.fa-tier-user{background:var(--fa-t-user-bg); color:var(--fa-t-user)}

/* the library: set selectors, source lists, the source browser */
.fa-pairs li.has-sets{display:grid; grid-template-columns:minmax(0,1fr) auto; row-gap:3px}
.fa-pair-name{overflow:hidden; text-overflow:ellipsis}
.fug-app select.fa-set-sel{grid-column:1/-1; width:100%; font-size:11.5px; padding:2px 5px}
.fa-pair-note{grid-column:1/-1; font-size:11px; color:var(--fug-muted); line-height:1.35; overflow-wrap:anywhere}
.fa-src-set{font-size:11px; color:var(--fug-muted); margin-top:1px}
.fa-src-note{font-size:11px; color:var(--fug-fg2); margin-top:2px}
.fa-kij{font-weight:400; color:var(--fug-muted)}
.fa-libsrc{list-style:none; margin:4px 0 2px; padding:0; display:grid; gap:5px}
.fa-libsrc li{font-size:11.5px; line-height:1.35; padding-left:9px; border-left:2px solid var(--fug-rule); overflow-wrap:anywhere}
.fa-libsrc a,.fa-src-card a{color:var(--fug-accent); text-decoration:none}
.fa-libsrc a:hover,.fa-src-card a:hover{text-decoration:underline}
.fa-libsrc-meta{font-size:11px; color:var(--fug-muted)}
.fa-libsrc-why{font-size:11px; color:var(--fug-fg2)}
.fa-src-tools{display:flex; flex-wrap:wrap; align-items:center; gap:8px 12px; margin-bottom:12px}
.fa-src-tools .fa-src-search{margin:0; flex:1 1 260px; min-width:0}
.fug-app .fa-src-tools svg.fug-ico{width:16px; height:16px; flex:none; display:inline-block; touch-action:auto}
.fa-check-label{display:flex; align-items:center; gap:6px; font-size:12px; color:var(--fug-fg2)}
.fa-feed{display:flex; flex-direction:column; gap:6px}
.fa-row-fields{display:flex; flex-wrap:wrap; align-items:flex-end; gap:6px}
.fa-pipe-fit{display:flex; flex-direction:column; gap:6px; padding:8px 0; border-bottom:1px solid var(--fug-rule)}
.fa-pipe-fit select{max-width:100%}
.fa-flow{display:flex; flex-direction:column; gap:4px; margin-bottom:8px}
.fa-flow .fa-seg{align-self:flex-end}
.fa-plot[data-view="flash"]{max-width:none}
.fa-flash{display:flex; flex-direction:column; gap:10px}
.fa-split{display:flex; height:30px; border-radius:6px; overflow:hidden; border:1px solid var(--fug-rule)}
.fa-split-part{background:color-mix(in srgb, var(--c) 30%, var(--fug-bg)); border-left:3px solid var(--c); display:flex; align-items:center; padding:0 8px; min-width:0}
.fa-split-part.is-next{border-left-width:3px}
.fa-split-part span{font-size:12px; color:var(--fug-fg); white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
.fug-app .fa-stream th,.fug-app .fa-stream td{padding:4px 12px 4px 0; white-space:nowrap}
.fug-app [data-fk="fs-column-table"] td.fug-num{white-space:nowrap}
.fug-app .fa-stream td.fug-num,.fug-app .fa-stream th.fug-num{text-align:right}
.fa-stream tbody th{font-weight:500; color:var(--fug-fg2)}
.fa-csv-text{width:100%; font:12px/1.4 ui-monospace,monospace}
.fa-flash .fa-in-actions svg.fug-ico{width:15px; height:15px; max-width:15px; flex:none}
.fa-srcs{display:grid; grid-template-columns:repeat(auto-fill, minmax(320px, 1fr)); gap:12px; align-items:start}
.fa-src-card{border:1px solid var(--fug-rule); border-radius:8px; padding:10px 12px; background:var(--fug-bg); display:grid; gap:5px; align-content:start; min-width:0}
.fa-src-card-head{display:flex; justify-content:space-between; align-items:flex-start; gap:10px}
.fa-src-title{font-weight:600; font-size:13px; line-height:1.35; overflow-wrap:anywhere}
.fa-kind{font-size:10.5px; padding:1px 7px; border-radius:999px; white-space:nowrap; background:var(--fa-t-databank-bg); color:var(--fa-t-databank); flex:none}
.fa-kind-thermoml,.fa-kind-open-access-article{background:var(--fa-t-fitted-bg); color:var(--fa-t-fitted)}
.fa-kind-standard{background:var(--fa-t-standard-bg); color:var(--fa-t-standard)}
.fa-kind-handbook-via-open-compilation{background:var(--fa-t-predicted-bg); color:var(--fa-t-predicted)}
.fa-kind-user{background:var(--fa-t-user-bg); color:var(--fa-t-user)}
.fa-src-dl{display:grid; grid-template-columns:auto minmax(0,1fr); gap:2px 10px; margin:2px 0 0; font-size:11.5px}
.fa-src-dl dt{color:var(--fug-muted)}
.fa-src-dl dd{margin:0; color:var(--fug-fg2); overflow-wrap:anywhere}
.fa-src-uses{font-size:11.5px; color:var(--fug-fg2)}
.fa-src-uses summary{cursor:pointer; color:var(--fug-fg); font-weight:500}
.fa-src-uses ul{margin:4px 0 0; padding-left:16px; display:grid; gap:3px; overflow-wrap:anywhere}
.fa-src-uses b{font-weight:600; color:var(--fug-fg)}
.fa-src-id{font-size:10.5px; color:var(--fug-muted)}
.fa-src-id code{font-size:inherit}
.fa-sets-cell{color:var(--fug-accent)}
.fa-plot[data-view="sources"]{max-width:none}
.fug-app[data-size="narrow"] .fa-srcs{grid-template-columns:minmax(0,1fr)}
.fa-plot-switch{display:flex; margin:0 0 8px}
.fa-meas{margin-top:12px; padding-top:10px; border-top:1px solid var(--fug-rule); font-size:12px; color:var(--fug-fg2); display:grid; gap:6px; max-width:640px}
.fa-meas-head{font-size:12px; font-weight:600; color:var(--fug-fg)}
.fa-meas-none{color:var(--fug-fg2)}
.fa-meas ul{list-style:none; margin:0; padding:0; display:grid; gap:8px}
.fa-meas-list li{display:grid; grid-template-columns:12px minmax(0,1fr); gap:8px; align-items:start}
.fa-meas-mark{flex:none; margin-top:3px; overflow:visible}
.fug-key .fa-meas-mark{margin-top:0}
.fa-meas-src{color:var(--fug-fg); overflow-wrap:anywhere}
.fa-meas-src a{color:var(--fug-accent)}
.fa-meas-what{font-size:11.5px; line-height:1.45; overflow-wrap:anywhere}
.fa-meas-else li{display:flex; flex-wrap:wrap; gap:4px 8px; align-items:baseline}
.fa-meas-cond{font-variant-numeric:tabular-nums}
.fa-read{display:grid; gap:5px}
.fa-row{display:flex; justify-content:space-between; align-items:baseline; gap:8px; font-size:12.5px; font-family:inherit}
.fa-row b{font-weight:600; font-variant-numeric:tabular-nums; white-space:nowrap}
.fa-row small{color:var(--fug-muted)}
.fa-comp-name{font-size:18px; font-weight:600; line-height:1.2}
.fa-kv{width:100%; border-collapse:collapse; font-size:12.5px}
.fug-app .fa-kv th{font-weight:400; color:var(--fug-fg2); font-size:12px; text-align:left; padding:4px 0}
.fug-app .fa-kv td{text-align:right; padding:4px 0; white-space:nowrap}
.fug-app .fa-heat-kv th.fug-num{text-align:right; white-space:nowrap}
.fa-kv td small{color:var(--fug-muted); font-family:system-ui,sans-serif}
.fa-form{display:grid; grid-template-columns:repeat(auto-fill, minmax(118px, 1fr)); gap:8px; margin-bottom:6px}
.fug-app .fa-form label{display:flex; flex-direction:column; gap:2px; font-size:11.5px; color:var(--fug-fg2); align-items:stretch}
.fa-form label span{overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
.fa-form input,.fa-form select{width:100%}
.fa-calc-out{display:grid; gap:2px}
.fa-result{padding:6px 0; border-bottom:1px solid var(--fug-rule); display:grid; gap:2px}
.fa-result:last-child{border-bottom:0}
.fa-result-head{display:flex; justify-content:space-between; align-items:baseline; gap:8px; font-size:12.5px}
.fa-result-head small{color:var(--fug-muted)}
.fa-result-head b{white-space:nowrap}
.fa-result.is-err b{color:var(--fug-muted); font-weight:500}
.fa-result .fug-sub{overflow-wrap:anywhere}
.fa-phase{font-size:15px; font-weight:600}
.fa-phase small{font-weight:400; color:var(--fug-muted); font-size:12px}

/* panel headings */
.fa-panel-head h2{font-size:12.5px; font-weight:600; margin:0; color:var(--fug-fg)}
.fa-left .fa-panel-head .fa-count{font-size:11.5px}

/* Inputs panel: the components of the current view, each with its role; conditions; pairs */
.fa-in-sec{padding:4px 12px 10px}
.fa-in-sec + .fa-in-sec{border-top:1px solid var(--fug-rule); padding-top:10px}
.fa-in-sec h3{font-size:12px; font-weight:600; margin:0 0 6px; color:var(--fug-fg)}
.fa-in-sec h4.fa-in-sub{font-size:12px; font-weight:600; margin:12px 0 4px; color:var(--fug-fg2)}
.fa-in-hint{font-size:11.5px; color:var(--fug-fg2); margin:0 0 8px; line-height:1.4}
.fa-in-sec .fa-in-hint:last-child{margin-bottom:0}
/* the line of a running solve: the time and the place change in it once a second, Stop stays where it is */
.fa-solving{display:flex; flex-wrap:wrap; align-items:center; gap:4px 10px}
.fa-solving .fa-mini{order:1}
.fa-solving-now{order:2; display:inline-flex; flex-wrap:wrap; gap:0 10px; color:var(--fug-fg); font-variant-numeric:tabular-nums}
.fa-solving-time{min-width:3em; font-weight:600}
.fa-slots{display:grid; gap:8px}
.fa-slot{display:grid; gap:3px; background:var(--fug-bg); border:1px solid var(--fug-rule); border-radius:7px; padding:6px 7px 7px}
.fa-slot label{display:flex; align-items:center; gap:7px; font-size:12px; color:var(--fug-fg); font-weight:500}
.fa-slot-role{margin-left:auto; font-weight:400; font-size:11px; color:var(--fug-muted); text-align:right}
.fug-app .fa-slot select,.fug-app .fa-slot .fug-pick-in{width:100%; font-size:13px; padding:4px 6px}
.fa-slot.is-bad{border-color:var(--fa-bad)}
.fa-slot.is-bad label{color:var(--fa-bad)}
.fug-app .fa-slot.is-bad select{border-color:var(--fa-bad)}
.fa-problems .fa-warn{margin-top:8px}
.fa-in-actions{display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; align-items:center}
.fug-app .fa-examples{flex:1 1 120px; font-size:12px}
.fa-mini{display:inline-flex; align-items:center; gap:5px; border:1px solid var(--fug-rule); background:var(--fug-bg); color:var(--fug-fg); border-radius:6px;
  padding:3px 9px 3px 7px; font-size:12px; cursor:pointer}
.fa-mini:hover:not(:disabled){border-color:var(--fug-accent); color:var(--fug-accent)}
a.fa-mini{text-decoration:none}
.fa-mini:disabled{opacity:.45; cursor:default}
.fa-mini .fug-ico{flex:none}
.fa-list .fa-chips{padding:0}
.fa-add{display:block; margin-top:6px}
.fug-app .fa-add select{width:100%}
.fa-left .fa-field{display:grid; grid-template-columns:minmax(0,1fr) auto; margin-bottom:6px}
/* a field whose input takes the whole width (a list of values) puts its label above it, not under it */
.fa-left .fa-field:has(> input[style*="100%"]){grid-template-columns:minmax(0,1fr); gap:3px}
.fa-left .fa-field small{display:block; color:var(--fug-muted)}
.fa-fixed{display:flex; align-items:baseline; gap:8px; font-size:13px; margin-bottom:4px}
.fa-pairs ul{padding:0; margin-top:6px}
.fa-pairs summary{font-size:12px; font-weight:600; cursor:pointer; color:var(--fug-fg)}
.fa-pairs summary .fa-count{font-weight:400}
.fa-pairs .fa-in-hint{margin-top:6px}

/* canvas title */
.fa-crumb{font-size:11.5px; color:var(--fug-muted); margin-bottom:1px}
.fa-role-tag{display:inline-block; vertical-align:3px; font-size:11px; font-weight:500; color:var(--fa-pressed-fg); background:var(--fa-pressed);
  border:1px solid var(--fa-pressed-edge); border-radius:999px; padding:0 8px; margin-right:8px}
/* Flowsheet workspace (flowsheet-view.js) */
.fs-wrap{position:relative; overflow:auto; min-height:320px; max-height:max(620px, 75vh); background:
  radial-gradient(circle, var(--fug-rule) 1px, transparent 1.2px) 0 0/20px 20px; background-attachment:local}
.fug-plot svg.fs-canvas,.fa-card svg.fs-canvas,.fs-canvas{display:block; width:auto; height:auto; max-width:none; touch-action:none; user-select:none; cursor:grab}
.fs-canvas.is-panning{cursor:grabbing}
.fs-wrap:focus{outline:none}
.fs-shape{fill:var(--fug-bg); stroke:var(--fug-fg); stroke-width:1.6}
.fs-detail{fill:none; stroke:var(--fug-fg); stroke-width:1.3; opacity:.7}
.fs-block{cursor:move}
.fs-block:focus{outline:none}
.fs-block:focus-visible .fs-shape,.fs-block.is-sel .fs-shape{stroke:var(--fug-accent); stroke-width:2.6}
.fs-block.is-incomplete .fs-shape{stroke-dasharray:5 3}
.fs-warn-dot{fill:var(--fa-mark); stroke:var(--fug-bg); stroke-width:1.5}
.fs-source{fill:var(--fug-accent); stroke:var(--fug-bg); stroke-width:1.2; cursor:move}
.fs-source.is-incomplete{fill:var(--fug-bg); stroke:var(--fa-mark); stroke-width:1.8; stroke-dasharray:3 2}
.fs-stream.is-sel .fs-source,.fs-source:hover{stroke:var(--fug-accent); stroke-width:5; stroke-opacity:.35}
.fa-in-sec>.fa-cost-fold{border-top:0; padding-top:0}
.fs-own-method rect{fill:var(--fug-bg); stroke:var(--fug-accent); stroke-width:1.4}
.fs-own-method text{font-size:11px; font-weight:600; fill:var(--fug-accent)}
.fs-name{font-size:12px; font-weight:600; fill:var(--fug-fg)}
.fs-line{fill:none; stroke:var(--fug-fg2, #555); stroke-width:1.6}
.fs-hit{fill:none; stroke:transparent; stroke-width:12; cursor:pointer}
.fs-stream.is-sel .fs-line{stroke:var(--fug-accent); stroke-width:2.6}
.fs-cut{fill:none; stroke:var(--fug-fg2, #555); stroke-width:1.6}
.fs-cut-hover{fill:transparent; stroke:none; cursor:pointer}
.fs-stream.is-sel .fs-cut{stroke:var(--fug-accent); stroke-width:2.6}
.fs-stream.is-broken .fs-cut{stroke:var(--fa-bad)}
.fs-stream.is-broken .fs-line{stroke:var(--fa-bad); stroke-dasharray:4 3}
.fs-label.fs-broken{fill:var(--fa-bad)}
.fs-arrow{fill:var(--fug-fg2, #555)}
.fs-label{font-size:11px; fill:var(--fug-fg2, #555); paint-order:stroke; stroke:var(--fug-halo); stroke-width:3px}
.fs-handle{fill:var(--fug-bg); stroke:var(--fug-accent); stroke-width:1.6; cursor:crosshair}
.fs-handle.is-end{fill:var(--fug-bg); stroke:var(--fug-fg2); stroke-width:1.3}
.fs-handle:hover{fill:var(--fug-accent)}
.fa-field.fa-field-stack{display:grid; grid-template-columns:1fr; gap:4px}
.fa-field.fa-field-stack select{width:100%}
.fs-block.is-failed .fs-shape{stroke:var(--fa-bad); stroke-width:2.6}
.fa-btn.is-locked{opacity:.5}
.fug-app .fa-locked-chip{display:inline-flex; align-items:center; gap:3px; padding:2px 7px; border:1px dashed var(--fug-rule); border-radius:6px; font-size:11.5px; color:var(--fug-muted); cursor:not-allowed; white-space:nowrap}
.fug-app .fa-model-later{flex-wrap:wrap; gap:4px}
.fug-app .fa-locked-row{display:flex; flex-wrap:wrap; gap:4px}
.fug-app .fa-fs-later{margin-top:10px; padding-top:8px; border-top:1px solid var(--fug-rule)}
.fa-canvas-grid{display:grid; grid-template-columns:repeat(2, auto); gap:2px 4px}
.fa-soon-grid{display:grid; grid-template-columns:repeat(3, auto); gap:2px 4px}
.fs-port-in{fill:var(--fug-bg); stroke:var(--fug-fg2); stroke-width:1.4}
.fs-port-in.is-open{stroke:var(--fug-accent)}
.fs-canvas.is-connecting .fs-port-in{opacity:.35}
.fs-canvas.is-connecting .fs-port-in.is-target{opacity:1; fill:var(--fug-accent); stroke:var(--fug-accent); stroke-width:7; stroke-opacity:.25}
.fs-port-out{fill:var(--fug-accent); stroke:var(--fug-bg); stroke-width:1.2; cursor:crosshair}
.fs-port-out:hover{stroke:var(--fug-accent); stroke-width:6; stroke-opacity:.3}
.fs-port-label{font-size:9.5px; fill:var(--fug-muted); pointer-events:none}
.fs-q{fill:none; stroke:var(--fa-energy); stroke-width:1.4; stroke-dasharray:4 3}
.fs-qarrow{fill:var(--fa-energy)}
.fs-qlabel{font-size:11px; fill:var(--fa-energy); paint-order:stroke; stroke:var(--fug-halo); stroke-width:3px}
.fs-qstub,.fs-qfeed{cursor:pointer}
.fs-qfeed{cursor:move}
.fs-qsource{fill:var(--fug-bg); stroke:var(--fa-energy); stroke-width:1.4}
.fs-qbolt{fill:var(--fa-energy)}
.fs-qfeed.is-incomplete .fs-qsource{stroke-dasharray:3 2}
.fs-qstub.is-sel .fs-q,.fs-qfeed.is-sel .fs-q{stroke-width:2.4}
.fs-qfeed.is-sel .fs-qsource,.fs-qfeed:focus-visible .fs-qsource,.fs-qstub:focus-visible .fs-q{stroke-width:2.6}
.fs-drag{pointer-events:none; fill:none; stroke:var(--fug-accent); stroke-width:1.6; stroke-dasharray:4 3}
.fs-empty-hint{position:absolute; inset:auto 0 45% 0; text-align:center; color:var(--fug-fg2); font-size:13px; pointer-events:none}
.fs-tables h3{font-size:13px; margin:14px 0 6px}
.fa-dof{font-size:12px; border-radius:6px; padding:6px 8px; margin:6px 0; display:flex; gap:6px; align-items:flex-start}
.fa-dof.is-ok{background:color-mix(in srgb, var(--fa-ok) 14%, transparent); color:inherit}
.fa-dof.is-bad{background:color-mix(in srgb, var(--fa-mark) 16%, transparent); color:inherit}
/* the flowsheet's Cost page, a main view (cost-view.js; decision 2026-12-27-01) */
.fa-cost{padding:4px 2px 12px; max-width:1180px; min-width:0; display:flex; flex-direction:column; gap:12px; container-type:inline-size; font-size:12.5px}
.fa-cost:focus{outline:none}
.fa-cost>*{min-width:0; margin:0}
.fa-cost h3{font-size:12.5px; font-weight:600; margin:0; display:flex; align-items:center; gap:6px}
.fa-cost h4{font-size:11.5px; font-weight:600; color:var(--fug-fg2); margin:8px 0 2px}
.fa-cost p{margin:0}
.fa-cost a{color:var(--fug-accent)}
.fa-cost-none{border:1px dashed var(--fug-rule); border-radius:8px; padding:14px 16px; display:grid; gap:6px; justify-items:start}
.fa-cost-top{display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:12px}
.fa-cost-total{border:1px solid var(--fug-rule); border-radius:8px; padding:10px 14px; min-width:0}
.fa-cost-total h3{color:var(--fug-fg2)}
.fa-cost-big{font-size:1.7rem; font-weight:600; line-height:1.25; font-variant-numeric:tabular-nums}
.fa-cost-range{font-size:14px; margin-bottom:6px !important}
.fa-cost-total .fa-in-hint{margin-top:6px}
.fa-cost-ways{margin:4px 0 0; display:grid; gap:0 10px; font-variant-numeric:tabular-nums}
.fa-cost-ways dt{color:var(--fug-fg2); font-size:12px}
.fa-cost-ways dd{margin:0 0 4px; display:flex; flex-wrap:wrap; gap:0 10px; align-items:baseline}
.fa-cost-ways dd b{font-size:14px}
.fa-cost-missing{background:var(--fug-warn-bg); color:var(--fug-warn-fg); border-radius:8px; padding:10px 14px; display:grid; gap:4px}
.fa-cost-missing ul{margin:0; padding-left:20px; display:grid; gap:3px}
.fa-cost-missing .fa-link{color:inherit; font-weight:600}
.fa-cost .fa-link{border:0; background:none; padding:0; font:inherit; font-weight:500; cursor:pointer; text-decoration:underline; text-underline-offset:2px}
.fa-cost-table .fa-link{color:var(--fug-accent)}
.fug-app .fa-cost-missing .fa-link{color:inherit; font-weight:600}
.fa-cost-propose{display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px}
.fa-cost-bar{display:flex; flex-wrap:wrap; align-items:center; gap:8px}
.fa-cost-order{margin-left:auto; display:flex; align-items:center; gap:6px; color:var(--fug-fg2); font-size:12px}
.fa-cost .fa-mini[aria-pressed="true"]{border-color:var(--fug-accent); color:var(--fug-accent)}
.fug-app .fa-cost-table{width:100%; border-collapse:collapse}
.fug-app .fa-cost-table th,.fug-app .fa-cost-table td{padding:6px; font-size:12.5px; vertical-align:top; border-bottom:1px solid var(--fug-rule); text-align:left}
.fug-app .fa-cost-table .fug-num{text-align:right; font-family:inherit; font-variant-numeric:tabular-nums; white-space:nowrap}
.fug-app .fa-cost-table .c-range{white-space:normal; min-width:6.5em}
.fug-app .fa-cost-table .c-size{min-width:5.5em}
.fug-app .fa-cost-table thead th{color:var(--fug-fg2); font-weight:500; font-size:11.5px; vertical-align:bottom}
.fa-cost-table thead small{display:block; font-weight:400; font-size:11px}
.fug-app .fa-cost-table th:first-child,.fug-app .fa-cost-table td:first-child{padding-left:4px}
.fa-cost-row{cursor:pointer}
.fa-cost-row:hover{background:color-mix(in srgb, var(--fug-accent) 6%, transparent)}
.fa-cost-row.is-open{background:var(--fa-panel)}
.fug-app .fa-cost-table .fa-cost-row.is-open>*{border-bottom-color:transparent}
.fa-cost-row th{font-weight:400}
.fa-cost-open{display:inline-flex; align-items:center; gap:4px; border:0; background:none; color:var(--fug-fg); font-size:12.5px; font-weight:600; padding:0; cursor:pointer; text-align:left; overflow-wrap:anywhere}
.fa-cost-open .fug-ico{flex:none; color:var(--fug-fg2)}
.fa-cost-what{display:block; padding-left:17px; font-size:11.5px; color:var(--fug-fg2)}
.fa-cost-what b{font-weight:500; color:var(--fug-fg)}
.fa-cost-table .c-mat .fa-link{display:block; font-size:11.5px; margin-top:1px}
.fug-app .fa-cost-table .c-bar{white-space:normal; max-width:9em}
.fa-cost-table .c-bar small{display:block; font-size:11px; color:var(--fug-fg2)}
.fa-cost-share{display:flex; align-items:center; justify-content:flex-end; gap:5px; margin-top:3px}
.fa-cost-share i{display:block; width:40px; height:5px; border-radius:2px; background:color-mix(in srgb, var(--fug-muted) 22%, transparent); overflow:hidden}
.fa-cost-share b{display:block; height:100%; border-radius:2px; background:var(--fug-muted); opacity:.55}
.fa-cost-share.is-large b{background:var(--fug-accent); opacity:1}
.fa-cost-share em{font-style:normal; font-size:11px; color:var(--fug-fg2); min-width:2.6em}
.fa-cost .fa-tier{font-size:11px}
.fa-cost-l-tested{background:var(--fa-t-fitted-bg); color:var(--fa-t-fitted)}
.fa-cost-l-provisional{background:var(--fa-t-standard-bg); color:var(--fa-t-standard)}
.fa-cost-l-rough{background:var(--fa-t-predicted-bg); color:var(--fa-t-predicted)}
.fa-cost-l-user{background:var(--fa-t-user-bg); color:var(--fa-t-user)}
.fug-app .fa-cost-table .fa-cost-detail>td{background:var(--fa-panel); padding:4px 14px 14px; white-space:normal}
.fa-cost-two{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:10px 24px}
.fa-cost-two>section{min-width:0; display:flex; flex-direction:column; gap:6px}
.fa-cost-why{grid-column:1 / -1; background:var(--fug-warn-bg); color:var(--fug-warn-fg); border-radius:6px; padding:8px 10px}
.fa-cost-fields{display:grid; gap:6px; max-width:560px}
.fa-cost-field{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,13em); align-items:center; gap:2px 10px; font-size:12px}
.fa-cost-fold>.fa-cost-foldbody>.fa-cost-fields,.fa-cost-add>.fa-cost-fields{max-width:440px}
.fug-app .fa-cost-field label,.fa-cost-lab{display:block; font-size:12px; font-weight:400; color:var(--fug-fg2)}
.fa-cost-field small{color:var(--fug-fg2); font-size:11px}
.fug-app .fa-cost-field.is-mine label{color:var(--fug-fg); font-weight:500}
.fa-cost-mine{display:inline-block; margin-left:6px; font-size:11px; font-weight:500; padding:0 6px; border-radius:8px; background:var(--fa-t-user-bg); color:var(--fa-t-user)}
.fa-cost-in .fa-seg{flex:none}
.fa-cost-field>.fa-mini,.fa-cost-fields>.fa-mini{justify-self:start}
.fug-app .fa-cost-table .c-size span{white-space:nowrap}
.fa-cost-in{display:flex; align-items:center; gap:4px; min-width:0}
.fa-cost-in>input,.fa-cost-in>select{flex:1; width:0; min-width:0 !important}
.fa-cost-in .fa-x{border:0; background:none; color:var(--fug-fg2); cursor:pointer; padding:2px; display:inline-flex}
.fug-app .fa-cost input[aria-invalid="true"]{border-color:var(--fa-bad)}
.fa-cost-wrong{color:var(--fa-bad); font-size:12px}
.fa-cost-field>.fa-cost-wrong,.fa-cost-field>.fa-in-hint{grid-column:1 / -1}
.fa-cost .fa-in-hint{margin:0}
.fug-app .fa-cost-field .fa-cost-check{display:flex; align-items:center; gap:6px; color:var(--fug-fg) !important; cursor:pointer}
.fa-cost-origin{margin:0; display:grid; grid-template-columns:7.5em minmax(0,1fr); gap:4px 10px; font-size:12px}
.fa-cost-origin dt{color:var(--fug-fg2)}
.fa-cost-origin dd{margin:0; overflow-wrap:anywhere}
.fa-cost-beside{list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr)); gap:10px 24px}
.fa-cost-beside li{display:grid; align-content:start; gap:2px; min-width:0; padding-left:8px; border-left:3px solid var(--fug-rule)}
.fug-app .fa-cost-beside .fa-cost-field{grid-template-columns:minmax(0,1fr) 15em}
.fa-cost-beside li.is-out{border-left-color:var(--fug-warn-fg)}
.fa-cost-says{margin:0; padding-left:16px; display:grid; gap:3px; font-size:12px; overflow-wrap:anywhere}
.fa-cost-fold{border-top:1px solid var(--fug-rule); padding-top:8px}
.fa-tubes-box{display:grid; grid-template-columns:minmax(0,1fr); gap:6px; margin-top:12px}
.fa-tubes-box h4{margin:6px 0 0; font-size:12.5px; font-weight:600}
.fug-app .fa-tubes{width:100%; border-collapse:collapse}
.fug-app .fa-tubes th,.fug-app .fa-tubes td{font-size:12px; font-weight:400; vertical-align:top; padding:4px 8px 4px 0}
.fug-app .fa-tubes tbody th{color:var(--fug-fg)}
.fug-app .fa-tubes tr:has(+.fa-tubes-help)>*{border-bottom:0; padding-bottom:0}
.fug-app .fa-tubes td.fug-num,.fug-app .fa-tubes th.fug-num{text-align:right; padding-right:0; padding-left:8px; white-space:nowrap}
.fug-app .fa-tubes thead th{color:var(--fug-fg2); font-size:11.5px}
.fa-tubes th small{display:block; color:var(--fug-fg2); font-size:11px}
.fug-app .fa-tubes .is-largest th,.fug-app .fa-tubes .is-largest td{font-weight:600}
.fa-tubes .is-largest small{font-weight:400}
.fug-app .fa-tubes .fa-tubes-help td{color:var(--fug-fg2); font-size:11.5px; padding-top:0; padding-bottom:6px; border-top:0}
.fa-cost-detail .fa-cost-fold{border-top:0; padding-top:4px}
.fa-cost-fold>summary{cursor:pointer; font-weight:600; font-size:12.5px}
.fa-cost-fold>summary:focus-visible{outline:2px solid var(--fug-accent); outline-offset:2px; border-radius:4px}
.fa-cost-foldbody{display:grid; grid-template-columns:minmax(0,1fr); gap:8px; padding:10px 0 4px}
.fa-cost-add{border:1px solid var(--fug-accent); border-radius:8px; padding:12px 14px; display:grid; grid-template-columns:minmax(0,1fr); gap:8px}
.fa-cost-go{border-color:var(--fug-accent); color:var(--fug-accent)}
.fa-cost-note{background:var(--fa-panel); border-radius:6px; padding:6px 10px; font-size:12px}
.fug-app .fa-cost-filetable th,.fug-app .fa-cost-filetable td{padding:4px 12px 4px 0}
.fug-app .fa-cost-filetable .fug-num{text-align:right; font-family:inherit; font-variant-numeric:tabular-nums}
.fa-cost-out{display:grid; gap:8px}
/* the two parts of the Cost tab, and running the plant */
.fa-cost-parts{display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:8px}
.fug-app .fa-cost-parts button{display:grid; gap:2px; justify-items:start; text-align:left; padding:8px 14px; border:1px solid var(--fug-rule); border-radius:8px; background:var(--fa-panel); color:var(--fug-fg2); font:inherit; font-size:12.5px; cursor:pointer; min-width:0}
.fug-app .fa-cost-parts button b{font-weight:600; font-size:14px}
.fug-app .fa-cost-parts button[aria-pressed="true"]{border-color:var(--fug-accent); background:var(--fa-canvas); color:var(--fug-fg); box-shadow:inset 0 -2px 0 var(--fug-accent)}
.fug-app .fa-cost-parts button[aria-pressed="true"] b{color:var(--fug-accent)}
.fa-cost-big small{font-size:14px; font-weight:500; color:var(--fug-fg2)}
.fa-run-note{font-size:12px; color:var(--fug-fg2)}
.fa-run-make{display:grid; gap:8px}
.fa-run-f{display:grid; gap:4px; min-width:0}
.fug-app .fa-run-f label,.fa-run-lab{font-size:12px; font-weight:400; color:var(--fug-fg2); margin:0}
.fug-app .fa-run-f select{width:100%; min-width:0}
.fa-run-price{display:grid; gap:4px; min-width:0}
.fa-run-in{display:flex; gap:4px; min-width:0}
.fug-app .fa-run-in input{flex:1 1 5em; width:0; min-width:4.5em; text-align:right; font-variant-numeric:tabular-nums}
.fug-app .fa-run-in input[readonly]{background:var(--fa-panel)}
.fug-app .fa-run-in select{flex:0 1 auto; width:auto; min-width:0}
.fug-app .fa-run-official{width:100%; min-width:0; font-size:11.5px}
.fa-energy{display:grid; gap:8px} .fa-energy ul{margin:0; padding-left:18px; display:grid; gap:2px}
.fug-app .fa-energy-link{justify-self:start; font-size:11.5px; margin-top:4px}
.fa-energy-choice{display:flex; flex-wrap:wrap; gap:8px 12px; align-items:center}
.fa-energy-scroll{max-height:360px; overflow:auto; border:1px solid var(--fug-rule); border-radius:4px}
.fug-app .fa-energy-table{width:100%; font-size:12.5px}
.fug-app .fa-energy-table thead th{position:sticky; top:0; background:var(--fa-panel); z-index:1}
.fug-app .fa-energy-table small{display:block; font-size:11px; font-weight:400; color:var(--fug-fg2)}
.fug-app .fa-energy-table th,.fug-app .fa-energy-table td{padding:5px 10px; font-family:inherit; color:var(--fug-fg)}
.fug-app .fa-energy-table .fug-num{text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap}
.fug-app .fa-energy-table tbody th{font-weight:400; text-align:left} .fug-app .fa-energy-table sup{font-size:9px; line-height:0; margin-left:1px}
.fa-energy-table .is-chosen{background:var(--fa-panel)} .fug-app .fa-energy-table .is-chosen th{font-weight:600}
.fug-app .fa-run-role{width:auto; max-width:100%; margin:4px 0 0 17px; font-size:12px}
.fa-run-lacks{color:var(--fug-warn-fg); background:var(--fug-warn-bg); border-radius:4px; padding:2px 6px}
.fug-app .fa-run-table .c-pay{width:15em; min-width:13em}
.fug-app .fa-run-table td>small,.fug-app .fa-run-table thead small{display:block; font-size:11px; color:var(--fug-fg2)}
.fa-run-name{display:block; font-weight:600; padding-left:17px; color:var(--fug-fg)}
.fug-app .fa-run-table .fa-run-sum>th{color:var(--fug-fg); font-size:12.5px}
.fug-app .fa-run-table .fa-run-group>*{padding-top:14px; font-size:12px; font-weight:600; color:var(--fug-fg2); border-bottom-color:var(--fug-fg2)}
.fug-app .fa-run-table .fa-run-row.is-open>*{border-bottom-color:transparent}
.fa-run-row.is-open{background:var(--fa-panel)}
.fug-app .fa-run-table .fa-run-row>th{font-weight:400; min-width:11em}
.fug-app .fa-run-table .fa-run-sum>*{border-top:2px solid var(--fug-fg2); border-bottom:0; font-weight:600}
.fa-run-people{display:grid; gap:4px; padding:4px 0 0 17px}
.fug-app .fa-run-small{display:flex; flex-wrap:wrap; align-items:center; gap:6px; font-size:11.5px; font-weight:400; color:var(--fug-fg2); margin:0}
.fug-app .fa-run-small input{width:5em; flex:none; text-align:right}
.fa-run-small span{flex:1 1 8em; min-width:0}
.fa-run-replaced{list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr)); gap:12px 24px}
.fa-run-replaced li{border:1px solid var(--fug-rule); border-radius:8px; padding:10px 12px; display:grid; gap:8px; justify-items:start}
.fa-run-replaced .fa-cost-fields{width:100%}
.fa-cost-top>section{display:flex; flex-direction:column; gap:4px; min-width:0}
.fa-run-values{display:grid; gap:8px}
.fa-run-way{display:grid; gap:8px; justify-items:start}
.fug-app .fa-run-steps{width:auto; min-width:min(100%, 26em); justify-self:start}
.fug-app .fa-run-steps th{font-weight:400; text-align:left} .fug-app .fa-run-steps .fug-num{font-family:inherit; font-variant-numeric:tabular-nums; text-align:right}
.fa-run-top{display:grid; grid-template-columns:minmax(0,5fr) minmax(0,6fr); gap:16px 32px; align-items:start}
.fa-run-left,.fa-run-right,.fa-run-result{display:grid; gap:12px; min-width:0} .fa-run-result{gap:2px} .fa-run-result .fa-cost-big{font-size:2.2rem}
.fa-run-make .fa-cost-field{grid-template-columns:minmax(0,1fr) 7.5em} .fa-run-left .fa-run-way{display:flex; flex-wrap:wrap}
.fug-app .fa-run-answer{width:100%} .fug-app .fa-run-answer .fug-num{white-space:nowrap} .fug-app .fa-run-answer td,.fug-app .fa-run-answer th{font-size:13px; padding:6px 0 6px 10px} .fug-app .fa-run-answer tr>:first-child{padding-left:0}
.fug-app .fa-run-answer .is-sum>*{border-top:2px solid var(--fug-fg2); font-weight:600; color:var(--fug-fg)} .fug-app .fa-run-answer .is-range>*{color:var(--fug-fg2); font-size:12px}
.fug-app .fa-run-most{width:100%; max-width:640px} .fa-run-most td{white-space:nowrap} .fa-run-folds{display:grid; gap:10px}
.fa-run-notes{margin:0; padding-left:18px; display:grid; gap:4px; font-size:12px; color:var(--fug-fg2); line-height:1.45; max-width:80ch}
.fa-run-grid{display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:12px 24px; align-items:start}
.fa-run-grid .fa-cost-field{grid-template-columns:minmax(0,1fr) 7.5em; align-items:start}
.fa-run-grid .fa-cost-field:has(select){grid-template-columns:minmax(0,1fr) 13em}
/* a narrow page: each machine is a small card, nothing scrolls sideways */
@container (max-width: 620px){
  .fa-cost-top,.fa-cost-two{grid-template-columns:minmax(0,1fr)}
  .fa-cost-table thead{position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%)}
  .fug-app .fa-cost-table,.fa-cost-table tbody{display:block}
  .fug-app .fa-cost-table tr.fa-cost-row{display:grid; grid-template-columns:minmax(0,1fr) auto; gap:2px 12px; padding:8px 4px; border-bottom:1px solid var(--fug-rule)}
  .fug-app .fa-cost-table .fa-cost-row>*{border:0; padding:0 !important}
  .fa-cost-row>th{grid-area:1 / 1 / 3 / 2} .fa-cost-row>.c-price{grid-area:1 / 2} .fa-cost-row>.c-range{grid-area:2 / 2}
  .fa-cost-row>.c-size,.fa-cost-row>.c-mat,.fa-cost-row>.c-bar,.fa-cost-row>.c-units{grid-column:1; margin-left:17px}
  .fug-app .fa-cost-table .fa-cost-row>.c-bar,.fug-app .fa-cost-table .fa-cost-row>.c-units{text-align:left}
  .fa-cost-row>.c-label{grid-area:3 / 2; text-align:right !important}
  .fa-cost-row>.c-mat .fa-link{display:inline; margin-left:6px}
  .fa-cost-row.is-missing>.c-range,.fa-cost-row.is-missing>.c-price{display:none !important} .fa-cost-row.is-missing>.c-label{grid-area:1 / 2}
  .fug-app .fa-cost-table .c-range{white-space:nowrap}
  .fa-cost-row>.c-bar::before,.fa-cost-row>.c-units::before{content:attr(data-name) " "; color:var(--fug-fg2)}
  .fug-app .fa-cost-table .fa-cost-detail,.fug-app .fa-cost-table .fa-cost-detail>td{display:block}
  .fug-app .fa-cost-table .fa-cost-detail>td{padding:4px 10px 12px}
  .fug-app .fa-energy-table .c-old{display:none}
  .fa-cost-scroll{background:none !important; overflow:visible !important}
  .fa-run-top,.fa-run-grid{grid-template-columns:minmax(0,1fr)}
  .fa-run-grid .fa-cost-field{grid-template-columns:minmax(0,1fr) 7.5em} .fa-run-grid .fa-cost-field:has(select){grid-template-columns:minmax(0,1fr) 11em}
  .fug-app .fa-run-table tr{display:grid; grid-template-columns:minmax(0,1fr) auto; gap:4px 12px; padding:8px 4px; border-bottom:1px solid var(--fug-rule)}
  .fug-app .fa-run-table tr>*{border:0 !important; padding:0 !important}
  .fug-app .fa-run-table tr>td:empty,.fa-run-group>td[colspan]{display:none}
  .fa-run-row>th{grid-area:1 / 1 / 4 / 2} .fa-run-row>.c-year{grid-area:1 / 2} .fa-run-row>.c-kg{grid-area:2 / 2} .fa-run-row>.c-share{grid-area:3 / 2}
  .fa-run-row>.c-kg:not(:empty)::after{content:" per kg"; color:var(--fug-fg2); font-size:11px}
  .fug-app .fa-run-table .fa-run-row>.c-amount{grid-column:1 / -1; text-align:left; margin-left:17px} .fa-run-row>.c-amount small{display:inline !important; margin-left:8px}
  .fug-app .fa-run-table .fa-run-row>.c-pay{grid-column:1 / -1; width:auto; margin-left:17px}
  .fug-app .fa-run-table tr.fa-run-group{border-bottom:1px solid var(--fug-fg2); margin-top:10px}
  .fug-app .fa-run-table tr.fa-run-sum{border-top:2px solid var(--fug-fg2); border-bottom:0} .fa-run-sum>.c-kg{grid-column:2}
}
@container (max-width: 420px){ .fa-cost-field{grid-template-columns:minmax(0,1fr)} .fa-cost-field>span:empty{display:none} .fa-cost-origin{grid-template-columns:minmax(0,1fr); gap:0} .fa-cost-origin dd{margin-bottom:6px} }

/* the flowsheet's Energy page (energy-view.js; decision 2026-12-29-05), on the styles of the Cost page */
.fa-heat-top{display:grid; grid-template-columns:minmax(0,1fr) auto; gap:10px 24px; align-items:start}
.fa-heat-top .fa-in-hint{font-size:12.5px}
.fug-app .fa-heat-dt{grid-template-columns:auto 5em; padding-top:8px} .fa-heat-dt input{text-align:right}
.fa-heat-part{display:grid; grid-template-columns:minmax(0,1fr); gap:6px; justify-items:start} .fa-heat-part>.fug-scroll{width:100%}
.fug-app .fa-heat-table{width:100%; max-width:760px; border-collapse:collapse}
.fug-app .fa-heat-table th,.fug-app .fa-heat-table td{font-size:12.5px; padding:6px 0 6px 12px; vertical-align:top; border-bottom:1px solid var(--fug-rule); color:var(--fug-fg); font-family:inherit; font-weight:400; white-space:normal}
.fug-app .fa-heat-table tr>:first-child{padding-left:0}
.fug-app .fa-heat-table thead th{color:var(--fug-fg2); font-weight:500; font-size:11.5px; vertical-align:bottom}
.fug-app .fa-heat-table .fug-num{text-align:right; font-variant-numeric:tabular-nums}
.fug-app .fa-heat-table td.fug-num{white-space:nowrap}
.fug-app .fa-heat-table tbody th{font-weight:500} .fug-app .fa-heat-table .is-sum>*{border-top:2px solid var(--fug-fg2); border-bottom:0; font-weight:600}
.fug-app .fa-heat-table small{display:block; font-size:11px; font-weight:400; color:var(--fug-fg2)}
.fug-app .fa-heat-box{display:flex; align-items:flex-start; gap:8px; cursor:pointer; color:var(--fug-fg); font-size:12.5px; font-weight:500; margin:0} .fa-heat-box input{margin:2px 0 0; flex:none; accent-color:var(--fug-accent)}
.fug-app .fa-heat-table .is-out td{color:var(--fug-fg2)}
.fa-heat-charts{display:grid; grid-template-columns:repeat(2, minmax(0,420px)); gap:16px 24px}
.fa-heat-chart{margin:0; min-width:0; display:grid; grid-template-columns:minmax(0,1fr); gap:4px; align-content:start}
.fa-heat-plot{border-radius:4px; touch-action:pan-y} .fa-heat-plot svg{display:block; width:100%; height:auto}
.fa-heat-plot:focus-visible{outline:2px solid var(--fug-accent); outline-offset:2px}
.fa-heat-legend{display:flex; flex-wrap:wrap; gap:2px 14px; font-size:12px} .fa-heat-legend span{display:inline-flex; align-items:center; gap:6px} .fa-heat-legend i{width:16px; height:3px; border-radius:2px}
.fa-heat-read{font-size:12px; color:var(--fug-fg2); min-height:1.5em; font-variant-numeric:tabular-nums}
.fa-heat-points{display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%,220px),1fr)); gap:10px 24px} .fa-heat-points .fa-tab-scroll{max-height:320px}
.fa-heat-points .fa-tab-scroll:focus-visible{outline:2px solid var(--fug-accent)}
.fug-app .fa-heat-words{grid-template-columns:12em minmax(0,1fr); max-width:80ch}
@container (max-width: 620px){ .fa-heat-top,.fa-heat-charts{grid-template-columns:minmax(0,1fr)} .fug-app .fa-heat-dt{justify-content:start; padding-top:0} .fug-app .fa-heat-words{grid-template-columns:minmax(0,1fr); gap:0} .fa-heat-words dd{margin-bottom:6px} }

/* "Try heat exchangers" on the Energy page (heat-network-view.js; decision 2026-12-30-02) */
.fug-app .fa-net{border-top:2px solid var(--fug-rule); padding-top:14px; gap:10px} .fa-net>*{min-width:0; max-width:100%} .fa-net h4{font-size:13px; font-weight:600; margin:6px 0 0}
.fa-net>.fa-warn,.fa-net>.fa-run-folds,.fa-net>.fa-net-form{width:100%; box-sizing:border-box}
.fa-net-form{background:var(--fa-panel); border-radius:8px; padding:10px 12px; display:grid; grid-template-columns:minmax(0,1fr); gap:8px} .fa-net-form h4{margin:0}
.fa-net-fields{display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%,220px),1fr)); gap:8px 14px; align-items:end}
.fug-app .fa-net-field{display:grid; gap:4px; margin:0; font-size:12px; color:var(--fug-fg); min-width:0} .fug-app .fa-net-field>select,.fug-app .fa-net-field>input{width:100%; min-width:0; box-sizing:border-box; height:30px}
.fug-app .fa-net-field.is-kw>input{max-width:9em}
.fug-app .fa-net-main{border-color:var(--fug-accent); color:var(--fug-accent); font-weight:600}
.fa-net-said:empty{display:none}
.fa-net-draw{overflow-x:auto; width:100%; border:1px solid var(--fug-rule); border-radius:6px; padding:4px; box-sizing:border-box} .fa-net-draw>svg{display:block; max-width:none}
.fa-net-draw:focus-visible{outline:2px solid var(--fug-accent); outline-offset:2px}
.fa-net-line,.fa-net-x[role],.fa-net-band{cursor:pointer} .fa-net-line:hover line{stroke-width:4}
.fa-net-x:focus,.fa-net-band:focus{outline:none} .fa-net-x:focus-visible rect[rx],.fa-net-x.is-on:focus-visible rect[rx]{stroke:var(--fug-accent); stroke-width:4}
.fa-net-x.is-on line:not(.is-room){stroke-width:4} .fa-net-x.is-on rect[rx]{fill:var(--fug-fg); stroke:var(--fug-fg)} .fa-net-x.is-on .is-name{fill:var(--fug-bg)}
.fa-net-band.is-on path{fill-opacity:1; stroke:var(--fug-fg); stroke-width:2; stroke-dasharray:none} .fa-net-band.is-on text{font-weight:700}
.fug-app .fa-net-table tr.is-on{background:color-mix(in srgb, var(--fug-accent) 12%, transparent)}
.fa-net-curves{width:100%; max-width:860px}
.fa-heat-legend i.is-shared{background:none; height:9px; border:1px dashed var(--fug-fg2); box-sizing:border-box; flex:none}
.fug-app .fa-heat-table small.fa-net-near{color:var(--fug-warn-fg); white-space:normal}
.fa-net-scroll{width:100%} .fug-app .fa-net-table{max-width:none} .fug-app .fa-net-table tbody th button{font-weight:600}
.fa-net-lost{display:grid; gap:6px}
.fa-site-line{font-size:13px} .fug-app .fa-site .fa-heat-table{max-width:none} .fa-site-two{display:inline-flex; align-items:center; gap:4px; white-space:nowrap}
.fug-app .fa-site input.is-num{width:4.4em; height:28px; text-align:right; box-sizing:border-box; font-variant-numeric:tabular-nums} .fug-app .fa-site td select{height:28px; max-width:9em} .fug-app .fa-site-table tbody>tr>*{vertical-align:middle}
.fug-app .fa-site small.fa-cost-wrong{color:var(--fug-err-fg); white-space:normal; max-width:22em; margin-left:auto}
.fa-site-energy{display:flex; flex-wrap:wrap; gap:8px 14px; align-items:end} .fug-app .fa-site-energy label{font-size:12px; color:var(--fug-fg); margin:0}
@container (max-width: 620px){
  .fug-app .fa-site-table table,.fug-app .fa-site-table tbody{display:block} .fug-app .fa-site-table thead{display:none}
  .fug-app .fa-site-table tr{display:grid; grid-template-columns:minmax(0,1fr) auto; gap:4px 12px; padding:8px 0; border-bottom:1px solid var(--fug-rule)}
  .fug-app .fa-site-table tr>*{border:0; padding:0} .fug-app .fa-site-table tr>th{grid-area:1 / 1; text-align:left} .fug-app .fa-site-table tr>td:last-child{grid-area:1 / 2}
  .fug-app .fa-site-table td[data-name]{grid-column:1 / -1; display:flex; justify-content:space-between; align-items:center; gap:10px} .fug-app .fa-site-table td[data-name]::before{content:attr(data-name); font-size:12px; color:var(--fug-fg2)}
}
@media (pointer: coarse){ .fug-app .fa-site .fa-mini{min-height:36px; min-width:36px; justify-content:center} .fug-app .fa-site input.is-num,.fug-app .fa-site select{height:36px} }
@media (pointer: coarse){ .fug-app .fa-net .fa-mini{min-height:36px; min-width:36px; justify-content:center} .fug-app .fa-net-field>select,.fug-app .fa-net-field>input{height:38px} }
@container (max-width: 620px){
  .fug-app .fa-net-table,.fug-app .fa-net-table tbody{display:block} .fug-app .fa-net-table thead{display:none}
  .fug-app .fa-net-table tr{display:grid; grid-template-columns:minmax(0,1fr) auto; gap:3px 12px; padding:8px 6px; border-bottom:1px solid var(--fug-rule)}
  .fug-app .fa-net-table tr>*{border:0; padding:0; text-align:left} .fug-app .fa-net-table tr>th{grid-area:1 / 1} .fug-app .fa-net-table tr>td:last-child{grid-area:1 / 2}
  .fug-app .fa-net-table td[data-name]{grid-column:1 / -1; display:grid; grid-template-columns:9em minmax(0,1fr); gap:8px} .fa-net-table td[data-name]::before{content:attr(data-name); color:var(--fug-fg2)}
  .fug-app .fa-net-table td.fug-num[data-name]{text-align:left} .fug-app .fa-net-table td[data-name] small{grid-column:2}
}

/* the flowsheet's Design specs page, a main view (design-specs-view.js; decision 2026-12-02-02) */
.fa-ds{padding:4px 2px 12px; max-width:1040px; min-width:0}
.fa-ds-head{display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; margin:0 0 12px}
.fa-ds-head h2{font-size:14px; font-weight:600; margin:0; display:flex; align-items:center; gap:8px}
.fa-ds-count{font-size:11.5px; font-weight:600; min-width:20px; text-align:center; padding:1px 6px; border-radius:10px; background:var(--fa-panel); color:var(--fug-fg2); border:1px solid var(--fug-rule)}
.fa-ds-manual{margin-left:auto; font-size:12px; color:var(--fug-accent)}
.fa-ds-list{display:grid; grid-template-columns:minmax(0,1fr); gap:12px}
.fa-ds-card{border:1px solid var(--fug-rule); border-radius:8px; background:var(--fug-bg); padding:10px 12px 8px; min-width:0}
.fa-ds-card-head{display:flex; align-items:center; gap:8px; margin-bottom:6px}
.fa-ds-id{font-size:13px; font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.fa-ds-name{flex:1; min-width:0; max-width:24em; font:inherit; font-size:13px; padding:3px 6px; border:1px solid transparent; border-radius:4px; background:transparent; color:var(--fug-fg)}
.fa-ds-name:hover,.fa-ds-name:focus{border-color:var(--fug-rule); background:var(--fug-bg)}
.fa-ds-status{margin-left:auto; font-size:11.5px; font-weight:600; padding:2px 8px; border-radius:10px; color:var(--fug-fg2); background:var(--fa-panel); white-space:nowrap}
.fa-ds-status.is-ok{background:color-mix(in srgb, var(--fa-ok) 18%, transparent); color:var(--fug-fg)}
.fa-ds-status.is-bad{background:color-mix(in srgb, var(--fa-mark) 20%, transparent); color:var(--fug-fg)}
.fa-ds-cols{display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:4px 20px}
.fug-app[data-size="narrow"] .fa-ds-cols{grid-template-columns:minmax(0,1fr)}
.fa-ds-col{border:0; margin:0; padding:0; min-width:0}
.fa-ds-col legend{font-size:11.5px; font-weight:600; text-transform:none; color:var(--fug-muted); padding:0; margin:6px 0 6px}
.fa-ds .fa-field,.fa-ds .fa-field.fa-field-stack{display:grid; grid-template-columns:minmax(0,9em) minmax(0,1fr); align-items:center; gap:8px; margin-bottom:6px}
.fa-ds .fa-field > span small{display:block; color:var(--fug-muted); font-size:11px}
.fa-ds .fa-field > input,.fa-ds .fa-field > select{width:100% !important; min-width:0; box-sizing:border-box}
.fa-ds .fa-seg{margin:2px 0 8px calc(min(9em, 40%) + 8px)}
.fug-app[data-size="narrow"] .fa-ds .fa-seg{margin-left:0}
.fa-ds .fa-dof{margin:8px 0 2px}
.fa-dof-list{margin:4px 0 0; padding-left:18px; font-size:12px; display:grid; gap:3px}
.fa-link{background:none; border:0; padding:0; color:var(--fug-accent); text-decoration:underline; cursor:pointer; font:inherit}
.fa-frac-row{display:flex; flex-wrap:wrap; gap:6px; margin:4px 0}
.fa-frac{display:flex; align-items:center; gap:4px; font-size:12px}
.fa-frac-name{font-size:12px; font-weight:600; margin-top:6px}
.fa-fs-model{display:grid; gap:3px; margin:6px 0}
.fa-paste{margin-top:8px}
.fa-paste summary{cursor:pointer; font-size:12.5px; color:var(--fug-fg2)}
.fa-restore{display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; font-size:12.5px; padding:8px 10px; margin:0 0 12px; border-radius:8px; background:color-mix(in srgb, var(--fug-accent) 10%, transparent)}
.fa-dgrid.fa-mydata{grid-template-columns:minmax(0,1fr)}
.fa-window{min-height:100vh}
.fa-side2{display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; margin:8px 0}
.fa-side-col{min-width:0; padding:8px 10px; border:1px solid var(--fug-rule); border-radius:8px}
.fa-side-col h4,.fa-mydata h4{font-size:12.5px; font-weight:600; margin:0 0 6px}
.fa-mydata table{border-collapse:collapse; font-size:12px; width:100%}
.fa-mydata th,.fa-mydata td{padding:3px 6px; border-bottom:1px solid var(--fug-rule); text-align:left; vertical-align:middle}
.fa-mydata td.fug-num{text-align:right; font-variant-numeric:tabular-nums}
.fa-mydata .fa-mine-col{background:color-mix(in srgb, var(--fug-accent) 7%, transparent)}
.fa-side-table{margin:6px 0}
.fa-sub-main{display:block; color:var(--fug-muted); font-size:10.5px}
.fa-window-body{padding:16px 20px 32px; max-width:760px; margin:0 auto}
.fa-window-title{display:flex; align-items:center; gap:8px; font-size:17px; font-weight:600; margin:0 0 12px}
.fa-window-bar{margin:0}
.fa-mydata select,.fa-mydata textarea,.fa-mydata input{max-width:100%; min-width:0}
.fa-mydata .fa-field{flex-direction:column; align-items:stretch; justify-content:flex-start; gap:3px}
.fa-mydata>*,.fa-mydata .fa-field{min-width:0; max-width:100%}
.fa-mydata .fa-field select,.fa-mydata .fa-field textarea{max-width:100%}
.fa-in-row{display:flex; flex-wrap:wrap; gap:8px 12px; align-items:flex-end; margin:6px 0}
.fa-mydata-list{list-style:none; margin:0; padding:0; display:grid; gap:8px}
.fa-mydata-item{padding:8px 10px; border:1px solid var(--fug-rule); border-radius:8px}
.fa-mydata-head{display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; font-size:12.5px}
.fa-mydata-actions{margin-left:auto; display:flex; gap:6px; flex-wrap:wrap}
.fa-mydata-draft:not(:empty){margin-top:8px}
.fa-mydata-fig{margin:8px 0}
.fa-mydata-plot{width:100%; max-width:420px; height:auto; display:block; color:var(--fug-fg)}
.fa-mydata-conflicts ul{list-style:none; padding:0; margin:6px 0; display:grid; gap:10px}
.fa-radio{display:flex; gap:6px; align-items:flex-start; font-size:12.5px; margin:4px 0}
.fa-tier-user{background:color-mix(in srgb, var(--fug-accent) 14%, transparent); color:var(--fug-accent)}
.fa-store-list{list-style:none; margin:6px 0 0; padding:0; display:grid; gap:4px}
.fa-store-list li{display:flex; align-items:center; gap:8px; font-size:12.5px}
.fa-store-list .fa-store-name{font-weight:600}
.fa-store-list small{color:var(--fug-muted); margin-right:auto}
.fa-rx-eq{display:flex; flex-wrap:wrap; align-items:center; gap:4px; margin:6px 0}
.fa-rx-chip{display:inline-block; padding:2px 8px; border-radius:999px; background:var(--fug-bg); border:1px solid var(--fug-rule); font-size:12px}
.fa-rx-arrow{font-weight:600; padding:0 2px}
.fa-rx-coefs{display:grid; gap:2px; margin:6px 0}
.fa-rx-given{margin:6px 0}
.fa-rx-given summary{cursor:pointer; font-size:12px; color:var(--fug-muted)}
.fa-rx-use{border-top:1px solid var(--fug-rule); padding:6px 0}
.fa-rx-use-head{display:flex; gap:6px; align-items:flex-start; cursor:pointer}
.fa-rx-use-row{display:grid; gap:4px; margin:4px 0 0 22px}
.fa-menu-wrap{position:relative}
.fa-menu{position:absolute; z-index:30; top:calc(100% + 4px); left:0; min-width:260px; display:grid; padding:4px; background:var(--fug-bg); border:1px solid var(--fug-rule); border-radius:8px; box-shadow:0 6px 20px rgba(0,0,0,.14)}
.fa-menu-item{display:grid; gap:1px; text-align:left; padding:6px 8px; border:0; border-radius:6px; background:none; color:var(--fug-fg); font:inherit; cursor:pointer}
.fa-menu-item span{color:var(--fug-muted); font-size:12px}
.fa-menu-item:hover,.fa-menu-item:focus-visible{background:color-mix(in srgb, var(--fug-accent) 10%, transparent)}
.fa-rx-kin{display:grid; gap:6px}
.fa-rx-const{display:grid; grid-template-columns:minmax(0,1fr); gap:0}
.fa-rx-ads{display:grid; gap:4px; border-top:1px dashed var(--fug-rule); padding-top:4px}
.fa-rx-kin textarea{width:100%; font-family:ui-monospace,monospace; font-size:12px; box-sizing:border-box}
.fa-rx-profile{display:grid; gap:8px}
.fa-rx-chart .fug-plot{max-width:640px}
.fa-rx-props{display:grid; gap:2px; margin:6px 0; font-size:12.5px}
.fa-rx-list{margin:6px 0; padding-left:16px; font-size:12.5px; display:grid; gap:3px}
.fa-chip-x{background:none; border:0; cursor:pointer; font-size:14px; line-height:1; padding:0 2px; color:inherit}
.fa-field-name{margin:8px 0 3px; font-size:12px; color:var(--fug-fg2)}
.fa-sol-row{display:flex; align-items:center; gap:4px} .fa-sol-row>.fa-field{flex:1; min-width:0}
.fa-sol{display:grid; gap:16px; min-width:0} .fa-sol .fa-table td,.fa-sol .fa-table th{text-align:left} .fa-sol .fa-table .fug-num{text-align:right}
.fa-need-start{max-width:520px; margin:32px auto}
.fa-need{max-width:520px; margin:32px auto; border:1px dashed var(--fug-rule); border-radius:10px; padding:18px 20px; background:var(--fa-panel); font-size:13px}
.fa-need h3{margin:0 0 8px; font-size:14px; font-weight:600}
.fa-need ul{margin:0 0 10px; padding-left:18px; display:grid; gap:4px; color:var(--fug-fg)}
.fa-need p{margin:0 0 10px; color:var(--fug-fg2); font-size:12.5px}
/* inputs still missing: a small warning, its details when pressed (warning.js) */
.fa-need.is-compact{border:0; background:none; padding:0; margin:16px auto}
.fa-need.is-compact .fa-warn-body p, .fa-need.is-compact .fa-warn-body ul{color:inherit; font-size:12px}

/* results */
.fa-result-card{display:grid; gap:6px; padding-bottom:10px; border-bottom:1px solid var(--fug-rule)}
.fa-result-main{display:flex; justify-content:space-between; align-items:baseline; gap:10px; font-size:12.5px; color:var(--fug-fg2)}
.fa-provenance .fa-mini{font-size:11.5px; padding:2px 8px 2px 6px}
.fa-slot-name{white-space:nowrap}

/* drawer: Library, Sources, Settings over the workspace; the navigation bar stays live */
.fa-stage{position:relative; display:flex; flex-direction:column; flex:1; min-height:0}
.fa-layer{position:absolute; inset:0; z-index:40}
.fa-scrim{position:absolute; inset:0; background:rgba(14,22,31,.36)}
.fa-drawer{position:sticky; top:0; margin-left:auto; width:min(640px, 100%); height:min(100%, 100vh); display:flex; flex-direction:column;
  background:var(--fug-bg); border-left:1px solid var(--fug-rule); box-shadow:-14px 0 36px rgba(8,16,24,.22); outline:none}
.fa-drawer-head{display:flex; align-items:flex-start; justify-content:space-between; gap:14px; padding:14px 16px 12px; border-bottom:1px solid var(--fug-rule); background:var(--fa-panel)}
.fa-drawer-head h2{display:flex; align-items:center; gap:8px; margin:0; font-size:16px; font-weight:600}
.fa-drawer-head h2 .fug-ico{color:var(--fug-accent)}
.fa-drawer-head p{margin:3px 0 0; font-size:12.5px; color:var(--fug-fg2)}
.fa-drawer-head .fa-back-note{font-size:11.5px; color:var(--fug-muted)}
.fa-close{display:inline-flex; align-items:center; gap:6px; flex:none; border:1px solid var(--fug-rule); background:var(--fug-bg); color:var(--fug-fg);
  border-radius:7px; padding:5px 12px 5px 9px; font-size:12.5px; font-weight:500; cursor:pointer}
.fa-close:hover{border-color:var(--fug-accent); color:var(--fug-accent)}
.fa-drawer-body{flex:1; overflow:auto; padding:14px 16px 20px; overscroll-behavior:contain}
.fa-drawer .fa-srcs{grid-template-columns:minmax(0,1fr)}
.fa-src-summary{margin:0 0 12px; font-size:12.5px; color:var(--fug-fg2)}
.fa-dev{margin-top:14px; font-size:12px}
.fa-dev summary{cursor:pointer; font-weight:500}
.fa-dgrid{display:grid; gap:18px}
.fa-feedback{list-style:none; margin:0; padding:0; display:grid; gap:10px}
.fa-feedback a{font-weight:600}
.fa-feedback .fa-in-hint{margin:2px 0 0}
.fa-canvas-tools .fa-excel[hidden]{display:none}
.fa-dsec h3{font-size:12.5px; font-weight:600; margin:0 0 8px}
.fa-dsec p{margin:0 0 8px; font-size:12.5px; color:var(--fug-fg2)}
.fa-rules{display:grid; gap:6px}
.fa-rule{display:grid; gap:1px; text-align:left; border:1px solid var(--fug-rule); background:var(--fug-bg); color:var(--fug-fg); border-radius:7px; padding:8px 11px; cursor:pointer; font-size:12.5px}
.fa-rule span{font-size:11.5px; color:var(--fug-fg2)}
.fa-rule:hover{border-color:var(--fug-accent)}
.fa-rule[aria-pressed="true"]{background:var(--fa-pressed); border-color:var(--fa-pressed-edge); color:var(--fa-pressed-fg)}
.fa-rule[aria-pressed="true"] span{color:var(--fa-pressed-fg)}
@media (prefers-reduced-motion: no-preference){
  .fa-layer:not([hidden]) .fa-drawer{animation:fa-in .16s ease-out}
  .fa-layer:not([hidden]) .fa-scrim{animation:fa-fade .16s ease-out}
}
@keyframes fa-in{from{transform:translateX(24px); opacity:.6}}
@keyframes fa-fade{from{opacity:0}}

/* status bar */
.fa-status{display:flex; align-items:stretch; background:var(--fa-status); border-top:1px solid var(--fug-rule); font-size:11.5px; color:var(--fug-fg2); min-height:26px}
.fa-cell{padding:4px 11px; border-right:1px solid var(--fug-rule); white-space:nowrap; display:flex; align-items:center; gap:6px}
.fa-cell:last-child{border-right:0}
.fa-grow{flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; display:block; line-height:18px}
.fa-state i{display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--fa-ok)}
.fa-state.is-busy i{background:var(--fa-busy)}
.fa-state.is-err i{background:var(--fa-bad)}
.fa-state.is-wait i{background:transparent; border:1.5px solid var(--fa-busy)}

/* a title bar that overflows (app.js fitTitle): icon-only utilities, then the short section names */
.fug-app[data-tight] .fa-titlebar{gap:10px}
.fug-app[data-tight] .fa-nav-btn{padding-left:10px; padding-right:10px}
.fug-app[data-tight] .fa-util-btn{padding-left:6px; padding-right:6px}
.fug-app[data-tight] .fa-util-btn.is-icon .fa-util-label{display:none}
.fug-app:is([data-tight="3"],[data-tight="4"]) .fa-nav-long{display:none}
.fug-app:is([data-tight="3"],[data-tight="4"]) .fa-nav-short{display:inline}
.fug-app[data-tight="4"] .fa-titlebar{flex-wrap:wrap}
.fug-app[data-tight="4"] .fa-utils{order:3; flex:1 1 100%; border-left:0; padding:0 0 4px; margin-left:0}

/* mid width: short workspace names, icon-only utilities, the results move under the canvas */
.fug-app[data-size="mid"] .fa-nav-long,.fug-app[data-size="narrow"] .fa-nav-long{display:none}
.fug-app[data-size="mid"] .fa-nav-short,.fug-app[data-size="narrow"] .fa-nav-short{display:inline}
.fug-app[data-size="mid"] .fa-util-label,.fug-app[data-size="narrow"] .fa-util-label{display:none}
.fug-app[data-size="mid"] .fa-titlebar{gap:12px}
.fug-app[data-size="mid"] .fa-body{flex-wrap:wrap}
.fug-app[data-size="mid"] .fa-canvas{flex-basis:calc(100% - 253px)}
.fug-app[data-size="mid"].fa-no-left .fa-canvas{flex-basis:100%}
.fug-app[data-size="mid"] .fa-right{flex:1 1 100%; border-left:0; border-top:1px solid var(--fug-rule); display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); align-items:start}
.fug-app[data-size="mid"] .fa-right>.fa-panel-head{grid-column:1/-1}
.fug-app[data-size="mid"] .fa-inspector-extra{padding-top:0}

.fug-app[data-size="mid"] .fa-ribbon{flex-wrap:wrap; row-gap:6px; overflow-x:visible}
.fug-app[data-size="mid"] .fa-group{border-right:0; border-left:1px solid var(--fa-edge); margin-left:-1px}

/* narrow (phones): the workspaces get their own row of four, toolbar groups and panels stack */
.fug-app[data-size="narrow"]{border-radius:0; border-left:0; border-right:0}
.fug-app[data-size="narrow"] .fa-titlebar{flex-wrap:wrap; gap:0 6px; padding:0}
.fug-app[data-size="narrow"] .fa-brand{padding:8px 0 6px 12px}
.fug-app[data-size="narrow"] .fa-utils{border-left:0; padding-left:0}
.fug-app[data-size="narrow"] .fa-util-btn{padding:6px 8px}
.fug-app[data-size="narrow"] .fa-collapse{margin-right:4px}
.fug-app[data-size="narrow"] .fa-nav{order:3; flex:1 1 100%; display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:2px; padding:0 4px}
.fug-app[data-size="narrow"] .fa-nav-btn{flex-direction:column; gap:2px; padding:6px 2px 7px; font-size:11.5px; justify-content:center; min-width:0}
.fug-app[data-size="narrow"] .fa-nav-short{overflow:hidden; text-overflow:ellipsis; max-width:100%}
.fug-app[data-size="narrow"] .fa-ribbon{flex-direction:column; overflow:visible; min-height:0; padding:4px 10px}
.fug-app[data-size="narrow"] .fa-group{border-right:0; border-bottom:1px solid var(--fa-edge); padding:6px 0; flex-direction:column-reverse}
.fug-app[data-size="narrow"] .fa-group:last-child{border-bottom:0}
.fug-app[data-size="narrow"] .fa-group-label{text-align:left; padding:0 2px 4px; font-weight:600; color:var(--fug-fg2)}
.fug-app[data-size="narrow"] .fa-group-body{flex-wrap:wrap}
.fug-app[data-size="narrow"] .fa-cols{grid-template-rows:none; grid-auto-flow:row; grid-template-columns:repeat(2, minmax(0,1fr)); width:100%}
.fug-app[data-size="narrow"] .fa-cols .fa-small{white-space:normal}
.fug-app[data-size="narrow"] .fa-rows2{grid-template-rows:none; grid-auto-flow:row; grid-template-columns:repeat(2, minmax(0,1fr)); width:100%}
.fug-app[data-size="narrow"] .fa-rows2 .fa-small{white-space:normal}
.fug-app[data-size="narrow"] .fa-group.fa-push{margin-left:0}
.fug-app[data-size="narrow"] .fa-stack{min-height:0; flex-direction:row; flex-wrap:wrap; align-items:flex-end; gap:6px}
.fug-app[data-size="narrow"] .fa-big{flex-direction:row; min-width:0; padding:5px 10px 5px 6px; gap:7px}
.fug-app[data-size="narrow"] .fa-big .fug-ico{width:20px; height:20px}
.fug-app[data-size="narrow"] .fa-body{flex-direction:column; min-height:0}
.fug-app[data-size="narrow"] .fa-left,.fug-app[data-size="narrow"] .fa-right{flex:none; border:0; border-top:1px solid var(--fug-rule)}
.fug-app[data-size="narrow"] .fa-left{order:0; border-top:0}
.fug-app[data-size="narrow"] .fa-canvas{order:1; padding:12px}
.fug-app[data-size="narrow"] .fa-canvas-bar{flex-wrap:wrap}
.fug-app[data-size="narrow"] .fa-right{order:2}
.fug-app[data-size="narrow"] .fa-status{flex-wrap:wrap}
.fug-app[data-size="narrow"] .fa-hide-narrow,.fug-app[data-size="narrow"] .fa-grow{display:none}
.fug-app[data-size="narrow"] .fa-units{grid-template-columns:auto auto}
.fug-app[data-size="narrow"] .fa-field{justify-content:flex-start}
.fug-app[data-size="narrow"] .fa-drawer{width:100%; border-left:0}
.fug-app[data-size="narrow"] .fa-status>.fa-cell:last-child{display:none}
/* the chart box keeps its desktop height basis (420 px) in the stacked canvas: let it be as tall as the chart */
.fug-app[data-size="narrow"] .fa-canvas>.fa-plot{flex:none}
.fug-app[data-size="narrow"] .fa-drawer-head{flex-direction:column-reverse; gap:8px}
.fug-app[data-size="narrow"] .fa-close{align-self:flex-end}
@media (prefers-reduced-motion: reduce){ .fa-plot{transition:none} }
`;

/** Inject the base, property-explorer and workbench styles (once per document). */
export function injectAppStyles(doc = document) {
  injectPropertiesStyles(doc);
  if (doc.getElementById("chepta-styles-app")) return;
  const el = doc.createElement("style");
  el.id = "chepta-styles-app";
  el.textContent = APP_CSS;
  doc.head.appendChild(el);
}
