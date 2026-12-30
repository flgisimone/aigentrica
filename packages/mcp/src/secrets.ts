// F177-10: the forms of the secrets the panel recognises, for the common settings' rules, which refuse them
// (common-settings.ts, SEC-161-16), and for what the Dev Room shows of a conversation or a file, where they are masked
// (SEC-177-08). A password without a known form passes: the page says so.

/** The known forms of the services' tokens (SEC-161-16); a password or an unknown form passes. */
export const TOKENS: readonly [service: string, form: RegExp][] = [
  ["GitHub", /github_pat_\w{22,}|gh[pousr]_[0-9A-Za-z]{36}/],
  ["GitLab", /glpat-[\w-]{20}/],
  ["Anthropic", /sk-ant-[\w-]{20,}/],
  ["OpenAI", /sk-(?:proj|svcacct|admin)-[\w-]{20,}|sk-[0-9A-Za-z]{20}T3BlbkFJ[0-9A-Za-z]{20}/],
  ["AWS", /\b(?:AKIA|ASIA)[A-Z2-7]{16}\b/],
  ["Slack", /xox[abprs]-[\w-]{10,}/],
  ["Stripe", /\b[sr]k_(?:live|test)_[0-9A-Za-z]{10,}/],
  ["npm", /\bnpm_[0-9A-Za-z]{36}/],
  ["Google", /\bAIza[\w-]{35}/],
];
export const PRIVATE_KEY = /-----BEGIN[ A-Z0-9]*PRIVATE KEY/;
/** Characters that do not show, or that turn the text around them. */
export const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]/u;

/** What takes a secret's place: a private-use character, which the page draws as «hidden». mask() lets no other through. */
export const MASKED = "\u{E000}";

// The whole token: some services make them longer than the form that recognises them.
const ANY_TOKEN = new RegExp(`(?:${TOKENS.map(([, form]) => form.source).join("|")})[\\w-]*`, "g");
/** To its end, or to the text's when that is cut. */
const KEY_BLOCK = new RegExp(`${PRIVATE_KEY.source}[\\s\\S]*?(?:-----END[ A-Z0-9]*PRIVATE KEY-----|$)`, "g");
/** API_KEY=… as in a .env file or a command. The name's length is bounded, so a long word costs nothing. */
const ASSIGNED = /\b([A-Z][A-Z0-9_]{0,60})=("[^"\n]*"|'[^'\n]*'|[^\s"']+)/g;
const SECRET_NAME = /KEY|TOKEN|SECRET|PASSW|CREDENTIAL/;

/** The text with MASKED in place of every secret of a known form. */
export const mask = (text: string): string =>
  text
    .replaceAll(MASKED, "")
    .replace(KEY_BLOCK, MASKED)
    .replace(ANY_TOKEN, MASKED)
    .replace(ASSIGNED, (all, name: string) => (SECRET_NAME.test(name) ? `${name}=${MASKED}` : all));

// Emoji are made of joiners and selectors too: kept whole.
const HIDDEN_OR_EMOJI = new RegExp(`\\p{RGI_Emoji}|${HIDDEN.source}`, "gv");
/** The text with `by` in place of each of those characters; tabs and line breaks stay. */
export const replaceHidden = (text: string, by: (char: string) => string): string =>
  text.replaceAll("\r\n", "\n").replace(HIDDEN_OR_EMOJI, (found) => (found === "\n" || found === "\t" || !HIDDEN.test(found) || /\p{RGI_Emoji}/v.test(found) ? found : by(found)));
/** SEC-177-10: commands, paths and outputs with those characters written as ⟨U+202E⟩. */
export const visible = (text: string): string => replaceHidden(text, (char) => `⟨U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟩`);
