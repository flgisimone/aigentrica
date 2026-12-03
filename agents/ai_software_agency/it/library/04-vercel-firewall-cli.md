# Firewall di Vercel dalla CLI

Fonte: vercel-docs · Versione: changelog del 30 novembre 2026 · Verificata il: 2026-12-03 · Da ricontrollare entro: 2027-03-03 · Ruoli: AISA-09, AISA-10

## Nozione
Dal 30 novembre 2026 la CLI di Vercel gestisce il Firewall, quindi può usarla anche un agente. `vercel firewall status`, `traffic list`, `alerts list` e `bot-management` leggono lo stato, anche in JSON; `vercel firewall managed-rulesets` accende o spegne gli insiemi di regole gestiti (OWASP Core Ruleset, Bot Protection, AI Bots) e cambia le azioni dei loro gruppi di regole.

Le modifiche sono bozze: `vercel firewall diff` le mostra e solo `vercel firewall publish` le mette in produzione. Sul piano Pro l'OWASP Core Ruleset richiede un progetto Priority.

## Come si applica
- Leggi lo stato del Firewall con i comandi di lettura prima di proporre una regola; cita traffico e avvisi come evidenza.
- Prepara le modifiche come bozza e mostra all'utente il risultato di `diff`: `publish` cambia la produzione e si fa solo dopo l'ok dell'utente.
- Prima di proporre l'OWASP Core Ruleset su un team Pro verifica che il progetto sia Priority, oppure di' che il piano non lo consente.
- Nomi e opzioni dei comandi si leggono sulla fonte quando servono: la CLI cambia spesso.
