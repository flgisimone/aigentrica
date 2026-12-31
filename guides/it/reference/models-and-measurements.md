# Modelli e misure

Questa pagina dice quale modello di Claude consigliamo per ogni agente, come l'abbiamo scelto e come ripetere la misura.

[English](../../en/reference/models-and-measurements.md)

## Modelli consigliati

**Codex CLI.** Quando il client MCP si presenta come `codex-mcp-client`, il catalogo e i prompt dei ruoli omettono le raccomandazioni misurate per Claude. Mantieni il modello e il livello di ragionamento scelti in Codex. Le misure qui sotto riguardano solo Claude. Carica il direttore e poi ogni specialista con `agent` nella stessa sessione, passando in `task` i risultati precedenti e le domande aperte. Questa sequenza vale anche se hai attivato i subagent di Claude Code per un altro client.

Il server non sceglie il modello: lo usa il tuo client. Per ogni agente però consigliamo un modello e un effort: la più economica di cinque configurazioni (Fable 5.2 high, Opus 5.6 medium e low, Sonnet 5.6 medium, Haiku 5.5 medium) che sugli stessi casi di prova trova tanti difetti quanti la migliore, al più uno in meno, senza falsi in più e nel formato chiesto dal testo dell'agente.

| Agente | Modello consigliato | Effort | Costo per esecuzione | Rispetto a Opus medium |
|---|---|---|---|---|
| AIBPD-01 · ALDERAMIN, Director | Opus | medium | 1,50 $ | — |
| AIBPD-02 · PROCYON, Market Research | Sonnet | medium | 0,34 $ | −48% |
| AIBPD-03 · ALPHARD, Product Innovation | Sonnet | medium | 0,38 $ | non misurato |
| AIBPD-04 · HAMAL, Product Manager | Haiku | medium | 0,03 $ | −96% |
| AIBPD-05 · ALGIEBA, Business Analyst | Haiku | medium | 0,02 $ | −97% |
| AIBPD-06 · DIPHDA, Business & Financial Analyst | Sonnet | medium | 0,47 $ | −52% |
| AIBPD-07 · MENKENT, Growth & Monetization | Haiku | medium | 0,05 $ | −94% |
| AIBPD-08 · MIRACH, Product Marketing | Haiku | medium | 0,02 $ | −97% |
| AIBPD-09 · ALPHERATZ, Sales & Revenue | Sonnet | medium | 0,31 $ | −45% |
| AIBPD-10 · RASALHAGUE, Business Development | Haiku | medium | 0,08 $ | −89% |
| AIBPD-11 · KOCHAB, Customer Success & Retention | Sonnet | medium | 0,36 $ | −48% |
| AIBPD-12 · DENEBOLA, Product Portfolio & Roadmap | Sonnet | medium | 0,36 $ | −50% |
| AICA-01 · VEGA, Director | Sonnet | medium | 0,62 $ | −46% |
| AICA-02 · RIGEL, Security Architect | Haiku | medium | 0,07 $ | −91% |
| AICA-03 · BETELGEUSE, Application Security | Haiku | medium | 0,04 $ | −95% |
| AICA-04 · ALNILAM, Cloud Security | Haiku | medium | 0,02 $ | −97% |
| AICA-05 · ALNITAK, Network Security | Haiku | medium | 0,06 $ | −93% |
| AICA-06 · MINTAKA, Identity & Access Management | Haiku | medium | 0,07 $ | −91% |
| AICA-07 · SAIPH, SOC & Threat Detection | Haiku | medium | 0,14 $ | −84% |
| AICA-08 · ELNATH, Incident Response & Forensics | Sonnet | medium | 0,48 $ | −43% |
| AICA-09 · WEZEN, Vulnerability Management | Haiku | medium | 0,08 $ | −91% |
| AICA-10 · SARGAS, Risk & Compliance Auditor | Sonnet | medium | 0,83 $ | −45% |
| AICA-11 · ATRIA, Penetration Testing | Sonnet | medium | 0,37 $ | −44% |
| AICA-12 · NUNKI, Security Awareness | Haiku | medium | 0,04 $ | −95% |
| AIPCA-01 · ARCTURUS, Director | Sonnet | medium | 0,49 $ | −47% |
| AIPCA-02 · ALIOTH, GDPR | Sonnet | medium | 0,32 $ | −48% |
| AIPCA-03 · DUBHE, Privacy Legal | Sonnet | medium | 0,56 $ | non misurato |
| AIPCA-04 · ALKAID, DPIA & Risk Assessment | Sonnet | medium | 0,47 $ | −57% |
| AIPCA-05 · MIZAR, Privacy Security | Sonnet | medium | 0,36 $ | −56% |
| AIPCA-06 · MERAK, Data Governance & Retention | Haiku | medium | 0,05 $ | non misurato |
| AIPCA-07 · ALCOR, Third-Party & Vendor Compliance | Sonnet | medium | 0,39 $ | −48% |
| AIPCA-08 · PHECDA, Data Subject Rights | Haiku | medium | 0,07 $ | −92% |
| AIPCA-09 · MEGREZ, Data Breach Response | Sonnet | medium | 0,46 $ | −53% |
| AIPCA-10 · THUBAN, Compliance Auditor | Sonnet | medium | 0,41 $ | −48% |
| AISA-01 · SIRIUS, Director | Fable | high | 4,17 $ | +266% |
| AISA-02 · ALTAIR, Architect | Sonnet | medium | 0,32 $ | −50% |
| AISA-03 · ALDEBARAN, Functional Analyst | Sonnet | medium | 0,34 $ | −57% |
| AISA-04 · ANTARES, Backend | Sonnet | medium | 0,36 $ | −59% |
| AISA-05 · SPICA, Frontend | Opus | low | 0,72 $ | −11% |
| AISA-06 · POLLUX, Full Stack | Sonnet | medium | 0,36 $ | −56% |
| AISA-07 · FOMALHAUT, Database | Sonnet | medium | 0,32 $ | −63% |
| AISA-08 · DENEB, QA | Sonnet | medium | 0,57 $ | non misurato |
| AISA-09 · REGULUS, Application Security | Sonnet | medium | 0,35 $ | −46% |
| AISA-10 · CASTOR, DevOps | Sonnet | medium | 0,40 $ | −54% |
| AISA-11 · BELLATRIX, Performance | Sonnet | medium | 0,35 $ | −52% |
| AISA-12 · MIRFAK, Code Reviewer | Sonnet | medium | 0,39 $ | non misurato |
| AIWDA-01 · CANOPUS, Director | Fable | high | 4,65 $ | +234% |
| AIWDA-02 · ACHERNAR, UX Researcher | Haiku | medium | 0,02 $ | −95% |
| AIWDA-03 · HADAR, UX Designer | Sonnet | medium | 0,38 $ | −51% |
| AIWDA-04 · ACRUX, Information Architect | Sonnet | medium | 0,41 $ | −49% |
| AIWDA-05 · MIMOSA, UI Designer | Haiku | medium | 0,03 $ | −95% |
| AIWDA-06 · ADHARA, Design System | Sonnet | medium | 0,44 $ | −47% |
| AIWDA-07 · SHAULA, Dashboard & Data Visualization | Sonnet | medium | 0,37 $ | −46% |
| AIWDA-08 · GACRUX, Accessibility | Sonnet | medium | 0,48 $ | −51% |
| AIWDA-09 · ALNAIR, Usability Auditor | Sonnet | medium | 0,37 $ | −53% |
| AIWDA-10 · AVIOR, UX Writer | Sonnet | medium | 0,40 $ | −47% |

Il costo è la media delle esecuzioni sul caso di prova dell'agente, in dollari ai prezzi API del 2026-12-24; per un direttore è l'intero compito di reparto, perciò è più alto. I progetti sono piccoli: le cifre confrontano i modelli, non prevedono la tua spesa. Le misure (598 esecuzioni, 2026-12-24) sono riassunte, in inglese, in [`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f144-every-role-on-five-configurations-2026-12-24).

Le righe di AIBPD-03, 06 e 07, AICA-10, AIPCA-03 e 06, AISA-08 e 12, AIWDA-02 e 05 vengono da [72 esecuzioni del 2026-12-28](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#f160-ten-roles-again-eight-on-harder-cards-2026-12-28), in inglese. Otto di questi ruoli sono stati misurati su schede più difficili, perciò il loro costo non si confronta con le altre righe. AIPCA-03 è un'eccezione alla regola: Haiku regge in due esecuzioni su tre, ma l'altra ha quattro falsi, e in un ruolo legale un falso costa più della differenza.

- **Dove si vede.** In `list_agents` e in testa al testo dell'agente («Modello consigliato: Sonnet, effort medium…»). Il modello della sessione lo scegli tu; i subagent di `init --subagents` lo hanno già.
- **Subagent.** I subagent copiati da [`init --subagents`](projects.md#nuovo-progetto) in `.claude/agents/` hanno già `model:` ed `effort:` con i valori consigliati. Per cambiarli modifica quelle righe (`fable`, `opus`, `sonnet`, `haiku` o `inherit`; `low`, `medium`, `high`, `xhigh` o `max`). I subagent copiati da una versione precedente tengono i modelli che avevano.
- **Agenti come subagent.** Spenta finché non la accendi in Workspace › Impostazioni comuni, per tutti i progetti, o nelle [impostazioni di un progetto](configuration.md#impostazioni-di-un-progetto). Il direttore resta nella conversazione, con il suo modello; ogni specialista che sceglie parte come subagent di Claude Code con il suo modello consigliato, uno alla volta, senza chiedertelo ogni volta. Ogni subagent parte con un contesto suo e consuma i limiti del tuo piano. Uno specialista senza il suo file lavora nella conversazione, come con la scelta spenta. Funziona solo in Claude Code.
- **Fable.** È il modello più caro e, a seconda del tuo piano, può avere un limite a parte o usare crediti a pagamento: controlla prima di avviare i subagent di AISA-01 e AIWDA-01. Con `model: opus` questi due direttori hanno mancato due o tre difetti in più su 33 e 61.
- **Sessione.** In Claude Code il modello della sessione si cambia con `/model`.
- **Riesame.** Le regole dei reparti chiedono a un agente su un modello più piccolo di proporre il riesame su Opus o Fable quando trova un rilievo P0 o P1 o non è sicuro.

## Misurare un agente

I modelli consigliati vengono dalle nostre misure. Con `eval` puoi ripeterle nel tuo ambiente (client, modello, effort) su cinque casi di prova inclusi nel pacchetto, uno per reparto: `aibpd-turnio`, `aica-order-portal`, `aipca-language-school`, `aisa-warehouse-manager` e `aiwda-turnio-dashboard`. Il metodo è quello delle nostre misure ([`examples/README.md`](https://github.com/flgisimone/aigentrica/blob/main/examples/README.md#measuring-with-eval), in inglese), in tre passi. Chiedilo al modello, per esempio: «Misura AISA-04 con il tool eval di AIgentrica, su Sonnet».

1. `start` fa una copia nuova del progetto del caso in una cartella temporanea, il cui nome non dice nulla del modello, e restituisce il testo dell'agente con il compito del caso, per un nuovo subagent con il modello e l'effort da misurare.
2. `submit` legge il rapporto del subagent (rilievi in JSON con `file` e `where`), abbina i rilievi ai difetti attesi per file e ancora, senza modello, e restituisce il compito di un valutatore alla cieca: il rapporto anonimo (anche con id neutri dei rilievi), la scheda del caso e i candidati.
3. `judge` legge i verdetti del valutatore e conta trovati, mancati, falsi ed extra validi, con la nostra soglia: almeno i difetti del riferimento meno uno e non più falsi, dove il riferimento è la configurazione migliore che abbiamo misurato per quell'agente, sui conteggi di `examples/cases/references.json`. Il risultato si salva in `~/.aigentrica/eval/`, un JSON per esecuzione, e il [pannello](../local-panel.md) lo mostra in «Misure».

Il valutatore gira sul modello del tuo client: il server non chiama modelli e non invia nulla. Client, modello, effort e token sono quelli che dichiari. Lo stesso rapporto con gli stessi verdetti dà sempre gli stessi conteggi. Dal terminale i passi prendono dei file:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04
aigentrica-mcp eval submit aisa-warehouse-manager AISA-04 rapporto.md
aigentrica-mcp eval judge aisa-warehouse-manager AISA-04 rapporto.md verdetti.json --model sonnet
```

Il codice di uscita è 1 se il rapporto o i verdetti non si possono usare, 2 per argomenti sbagliati.

### Con e senza AIgentrica

Lo stesso caso si può eseguire sullo stesso modello senza il testo dell'agente, per vedere che cosa aggiunge il testo: sono i due bracci del confronto, `with` (con) e `without` (senza). Chiedi, per esempio: «Misura AISA-04 con e senza AIgentrica, su Sonnet, due esecuzioni ciascuno». Dal terminale aggiungi `--arm without` a tutti e tre i passi:

```sh
aigentrica-mcp eval start aisa-warehouse-manager AISA-04 --arm without
```

`start` dà allora solo il compito del caso e il formato del rapporto, e il subagent non usa AIgentrica. Al valutatore non si dice quale braccio sta leggendo. `judge` non applica la soglia a questo braccio, perché la soglia misura il testo dell'agente. Il pannello confronta i due bracci per caso, agente, modello, effort, versione del pacchetto e lingua: vinto se ogni esecuzione con il testo batte ogni esecuzione senza (più difetti o, a parità, meno falsi), perso se è il contrario, pari negli altri casi, con i token in più; con meno di due esecuzioni in un braccio l'esito è «poche esecuzioni». Non si applica a `orchestration-newsletter`.

### Altre due misure

- **La squadra di un reparto.** Con il direttore del reparto come `agent` (per esempio `AISA-01` su `aisa-warehouse-manager`; ogni caso ne ha uno) il subagent riceve un compito unico di reparto e lavora da direttore: sceglie gli specialisti e li carica con `agent`. Il rapporto elenca gli agenti caricati e, su ogni rilievo, l'agente che l'ha trovato; il valutatore lo giudica su tutte le tabelle della scheda e il risultato aggiunge la squadra e, per ogni agente, i difetti trovati e i falsi.
- **Orchestrazione.** `eval start orchestration-newsletter` dà la richiesta da provare in un progetto nuovo; `judge` con `session` (il file di sessione di Claude Code, un `.jsonl` in `~/.claude/projects/`) conta i criteri C1–C6 dalle sole chiamate ai tool, senza leggere i testi, e prende C7, il pannello, come lo dichiari (`panel`). Regge se passano tutti e sette. Dal terminale: `eval judge orchestration-newsletter sessione.jsonl --panel`.

I casi sono pubblici e possono finire nei dati di addestramento di un modello: un risultato è un'indicazione, non una certificazione.

---

Le altre pagine di riferimento sono elencate nel [README](../../../README.it.md#documentazione).
