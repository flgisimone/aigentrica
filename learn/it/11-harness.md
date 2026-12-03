# Modello, harness e metodo

Slug: modello-harness-metodo · Descrizione: Cos'è l'harness di un agente, quali sue parti ti dà già il client e cosa aggiunge sopra uno strato di metodo come AIgentrica.

## In breve
Un [agente](glossario.md#agent) è un modello più un [harness](glossario.md#harness): il software intorno al modello che fa girare il suo ciclo, gli dà gli strumenti e decide cosa può fare. In Claude Code l'harness è Claude Code stesso. AIgentrica non è un harness: è uno strato di metodo e governance sopra, con ruoli, un ordine, un piano e le tue conferme.

## L'idea
Un [modello linguistico](glossario.md#language-model) da solo risponde e basta. Per agire serve qualcosa che faccia girare un ciclo intorno a lui: il modello ragiona, chiede un'azione, il software la esegue, il modello legge il risultato e decide il passo dopo, finché il compito è finito. Databricks chiama questo software harness e lo descrive come lo strato che collega il modello a strumenti, memoria, ambienti di esecuzione e guardrail ([What is an AI Agent Harness?](https://www.databricks.com/blog/ai-harness), Databricks, letto il 2 dicembre 2026). La formula breve è «agente = modello + harness».

L'articolo elenca le parti di cui è fatto un harness. Raccolte in otto blocchi:

- **Prompt di sistema**: le istruzioni fisse che il modello legge all'inizio.
- **Strumenti**: cosa il modello può chiamare, dal leggere un file al lanciare un comando.
- **Sandbox**: un luogo chiuso dove i comandi girano senza toccare il resto del computer.
- **Code Mode**: il modello scrive un breve programma che chiama gli strumenti, invece di una chiamata alla volta.
- **Archivio durevole**: file e storia che sopravvivono alla sessione.
- **Gestione del contesto**: cosa entra nella [finestra di contesto](glossario.md#context-window) e cosa viene riassunto.
- **Memoria**: i fatti che l'agente conserva da una sessione all'altra.
- **Osservabilità**: log, tracce e contatori per vedere cosa è successo e quanto è costato.

I guardrail attraversano tutti i blocchi: quali azioni chiedono il sì di una persona, quali sono vietate.

Ne seguono due cose. Primo, lo stesso modello si comporta in modo molto diverso in due harness: un buon harness gli dà gli strumenti giusti e lo ferma prima di un'azione rischiosa. Secondo, una regola scritta in un prompt è più debole di una regola fatta rispettare dall'harness. «Chiedi prima del push» in un prompt dipende dal fatto che il modello se lo ricordi; una regola di permesso nell'harness chiede comunque.

## In AIgentrica
AIgentrica sta sopra l'harness, non al suo posto. Il ciclo, gli strumenti, la sandbox, i permessi e la compattazione del contesto sono del client; il [server MCP](glossario.md#mcp-server) di AIgentrica non chiama modelli. Quello che aggiunge è metodo: quale ruolo lavora su un compito, in che ordine, con quale piano e quali controlli.

Ecco come si dividono gli otto blocchi:

- **Prompt di sistema**: il client; AIgentrica aggiunge i file di ruolo e le regole comuni, caricati su richiesta.
- **Strumenti**: il client; AIgentrica aggiunge pochi strumenti MCP, come `agent`, `check` e `report`.
- **Sandbox**: il client; AIgentrica non aggiunge niente.
- **Code Mode**: rinviato dalla fase F45, finché il numero di strumenti non lo rende utile.
- **Archivio durevole**: il tuo progetto, con `plan/`, `audit/` e git, scritti dagli agenti e confermati da te.
- **Gestione del contesto**: compatta il client; AIgentrica tiene corto il testo degli agenti e ne carica uno alla volta.
- **Memoria**: la fanno il piano e git; una memoria condivisa a parte è sospesa.
- **Osservabilità**: il pannello locale, con gli agenti caricati, i loro resoconti e il consumo di token.

I guardrail sono il punto in cui uno strato di metodo può fare più del testo. Dalla fase F69 il comando `init` scrive in `.claude/settings.json` regole `permissions.ask` di Claude Code per push, merge, pubblicazioni e deploy: Claude Code chiede il tuo sì prima di lanciarli, qualunque cosa ricordi il modello. Il codice è in [init.ts](../../packages/mcp/src/init.ts). Nella stessa fase lo strumento `check` ha imparato a segnalare una fase segnata come completata senza verifiche, cioè senza un comando fra backtick con il suo esito: un [controllo deterministico](glossario.md#deterministic-check) di quello che l'agente dichiara, in [check.ts](../../packages/mcp/src/check.ts). Nessuno dei due sostituisce il tuo giudizio; tutti e due rendono più difficile saltarlo.

Dalla fase F73 le due cose si incontrano. `init` scrive anche un hook `Stop` di Claude Code, che lancia `check` ogni volta che una risposta sta per chiudersi: se il piano si contraddice, per esempio una fase segnata come completata senza verifiche, l'harness non lascia chiudere la risposta e passa al modello le contraddizioni con file e riga. Blocca una volta sola, perché una contraddizione può non essere risolvibile in quel turno: allora il modello deve dirti quali restano. Non chiama modelli e costa circa mezzo secondo per risposta. La regola «lancia check dopo aver scritto il piano» smette di dipendere dalla memoria del modello.

## Prova
Apri `.claude/settings.json` in un tuo progetto (o crealo) e aggiungi una regola che fa chiedere a Claude Code prima di un push:

```json
{
  "permissions": {
    "ask": ["Bash(git push:*)"]
  }
}
```

Poi chiedi al tuo assistente di fare il push di un branch e guarda l'harness fermarlo per la tua conferma. Nota la differenza da una frase nel prompt: stavolta il modello non può dimenticarsene. Se vuoi queste regole scritte per te, insieme a ruoli e piano, [installa AIgentrica](/installa).

## Termini
- [Agente](glossario.md#agent)
- [Harness](glossario.md#harness)
- [Modello linguistico](glossario.md#language-model)
- [Finestra di contesto](glossario.md#context-window)
- [Server MCP](glossario.md#mcp-server)
- [Controllo deterministico](glossario.md#deterministic-check)
