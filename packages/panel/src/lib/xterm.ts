// F153-07: xterm and its addons, loaded with import() at the first terminal: a page that never opens one does not
// download them (about 500 kB), as the server never loads node-pty (f153-architettura.md §3).
import "@xterm/xterm/css/xterm.css";

export { FitAddon } from "@xterm/addon-fit";
export { WebglAddon } from "@xterm/addon-webgl";
export { Terminal } from "@xterm/xterm";
