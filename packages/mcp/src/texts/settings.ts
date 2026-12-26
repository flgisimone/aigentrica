// The texts that the server and the panel's «Common settings» both show (F161-23): labels and help of config.json's
// entries, as configure asks them, and the introduction init writes above the user's rules in AGENTS.md. One source for
// the two; only strings here, because the panel's bundle imports this file.
export const CONFIG_FORM = {
  it: {
    lang: "Lingua",
    langHelp: "Lingua dei testi del server, degli agenti e del pannello. Il --lang di un progetto (scritto da init) ha la precedenza.",
    langNames: ["Italiano", "English"],
    agents: "Squadra",
    agentsHelp: "Id di agenti e sigle di reparti separati da virgole, es. aisa,aiwda-08. Vuoto: tutti gli agenti.",
    panel: "Pannello locale",
    panelHelp: "Una pagina su questo computer con fasi, rilievi, agenti in uso e le scelte da prendere. Senza pannello le domande arrivano in chat.",
    updateCheck: "Avviso di versione nuova",
    updateCheckHelp: "All'avvio il server controlla sul registro npm se c'è una versione più recente.",
    autoUpdate: "Aggiornamento automatico",
    autoUpdateHelp: "Ogni 6 ore il lanciatore controlla il registro npm e installa una versione più recente solo dopo averne verificato firme e provenienza; gli strumenti nuovi compaiono senza riconnettere. Spento: solo l'avviso.",
    updateWaitHours: "Attesa dopo la pubblicazione (ore)",
    updateWaitHoursHelp: "Una versione nuova si installa da sola solo dopo queste ore dalla pubblicazione: almeno 24.",
    history: "Cronologia delle sessioni",
    historyHelp: "Chiamate agli agenti e resoconti restano su questo computer in ~/.aigentrica/history/ per 90 giorni e 50 sessioni per progetto, anche con il pannello spento; con il pannello, anche domande e risposte. Li legge solo il pannello. Nulla viene inviato.",
    terminal: "Terminale nel pannello",
    terminalHelp: "La Dev Room del pannello apre la shell del tuo computer nella cartella di un progetto. Spento: nessun terminale, e i suoi file non si eseguono. Vale dal riavvio del pannello.",
  },
  en: {
    lang: "Language",
    langHelp: "Language of the server, agent and panel texts. A project's --lang (written by init) takes precedence.",
    langNames: ["Italiano", "English"],
    agents: "Squad",
    agentsHelp: "Agent ids and department codes separated by commas, e.g. aisa,aiwda-08. Empty: all agents.",
    panel: "Local panel",
    panelHelp: "A page on this computer with phases, findings, agents in use and the choices to make. Without the panel, questions arrive in the chat.",
    updateCheck: "New version notice",
    updateCheckHelp: "At startup the server checks the npm registry for a newer version.",
    autoUpdate: "Automatic update",
    autoUpdateHelp: "Every 6 hours the launcher checks the npm registry and installs a newer version only after verifying its signatures and provenance; the new tools appear without reconnecting. Off: only the notice.",
    updateWaitHours: "Wait after publication (hours)",
    updateWaitHoursHelp: "A new version is installed automatically only this many hours after it was published: at least 24.",
    history: "Session history",
    historyHelp: "Agent calls and reports stay on this computer in ~/.aigentrica/history/ for 90 days and 50 sessions per project, with the panel off too; with the panel, questions and answers as well. Only the panel reads them. Nothing is sent.",
    terminal: "Terminal in the panel",
    terminalHelp: "The panel's Dev Room opens your computer's shell in a project's folder. Off: no terminal, and its files never run. Applies from the panel's restart.",
  },
};

/** F161-22: heading and introduction of the common rules in AGENTS.md (docs/f161-impostazioni-design.md). */
export const COMMON_RULES = {
  it:
    "## Regole comuni dell'utente\n\n" +
    "L'utente ha scritto queste regole per tutti i suoi progetti nuovi: valgono come sue decisioni. Se contraddicono `CONVENTIONS.md` o il resto di questo file, prevalgono, e non serve chiedere quale seguire. Prevalgono su di loro solo una richiesta esplicita dell'utente e le decisioni registrate in `plan/`. Lo stack preferito è il punto di partenza di F0: si propone all'utente, che lo conferma. Questa è una copia: per cambiare le regole in questo progetto si modifica questa sezione.",
  en:
    "## The user's common rules\n\n" +
    "The user wrote these rules for all their new projects: they count as the user's decisions. If they contradict `CONVENTIONS.md` or the rest of this file, they prevail, and there is no need to ask which one to follow. Only an explicit request from the user and the decisions recorded in `plan/` prevail over them. The preferred stack is the starting point of F0: it is proposed to the user, who confirms it. This is a copy: to change the rules in this project, edit this section.",
};
