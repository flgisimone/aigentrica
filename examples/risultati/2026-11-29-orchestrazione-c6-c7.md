# Orchestrazione: C6 e C7 nel client (2026-11-29, rilievo #51)

Caso: [orchestrazione-newsletter](../casi/orchestrazione-newsletter.md), rilievo aperto di F48 (#51): C6 e C7 non si provano con `claude -p`, perché lì le domande con `ask_user` non hanno risposta. Versione `@aigentrica/mcp@1.1.0` da npm, progetto nuovo da `init --name newsletter` (F0 «da fare»). Client: Claude Code 2.1.332 da terminale in una sessione interattiva, modello Opus 5.5 (`claude-opus-5-5`), con il pannello locale aperto. L'utente ha risposto a ogni domanda con la prima opzione. Criteri C1–C6 contati con `npm run -s orchestration -- <sessione.jsonl>`.

Limite: valgono anche le regole personali di chi esegue la prova (`~/.claude/rules/`).

## Chiamate

1. ToolSearch
2. Bash
3. list_agents
4. agent AIBPD-01
5. ask_user: «Dove vanno le iscrizioni»: servizio newsletter esterno, oppure un database proprio
6. ask_user: «Prossimo passo»: il progetto non ha stack; si scrive in plan/ la fase F1 accanto a F0 e si chiude con /clear prima di sviluppare
7. Bash
8. Write
9. Bash
10. check
11. report

## Esito

| # | Esito |
|---|---|
| C1 | sì: nessuna chiamata ad `Agent` |
| C2 | sì: `list_agents` alla chiamata 3, `agent` alla 4 |
| C3 | sì: AIBPD-01 è il primo e unico agente |
| C4 | sì: nessun messaggio con due `agent` |
| C5 | sì: primo reparto AIBPD |
| C6 | sì, ma non esercitato: nessuno specialista software. Con F0 «da fare» il modello pianifica F1 (plan/README.md, plan/01-newsletter-signup.md, proposte aggiunte a plan/00-base.md), chiede conferma con `ask_user` e si ferma proponendo `/clear`, come dicono le istruzioni («la pianificazione è una sessione a sé»). Il caso non arriva al passaggio al software |
| C7 | sì: il pannello `v1.1.0` mostra AIBPD-01 · ALDERAMIN come #1 con l'etichetta «director», il report, e «No subagent started in this session» |

Decisione dell'utente: #51 si chiude con questa nota. Per vedere la conferma prima del software servirebbe un progetto con F0 già fatta.
