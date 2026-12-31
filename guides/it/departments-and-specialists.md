# Reparti e specialisti

Questa guida spiega chi sono gli agenti di AIgentrica, che cosa chiedere a ognuno e come chiamarli. Se vuoi prima capire come lavorano insieme, leggi [Come funziona l'orchestratore](agent-orchestrator.md).

[English](../en/departments-and-specialists.md)

## In breve

Gli agenti sono divisi in reparti. Ogni reparto ha un direttore, che riceve la richiesta e sceglie gli specialisti. Di solito basta descrivere il lavoro: a scegliere pensa il direttore. Quando sai già chi ti serve, puoi chiamarlo tu.

## Come leggere un nome

`AISA-02 · ALTAIR` è un agente:

- **AISA** è la sigla del reparto, qui il software;
- **02** è il numero del ruolo. Lo **01** è sempre il direttore;
- **ALTAIR** è il nome di una stella, più facile da ricordare di una sigla.

Sigle, numeri e nomi sono gli stessi nella chat, nel pannello e nei resoconti.

## Quale reparto per quale lavoro

| Vuoi… | Parti da |
|---|---|
| capire se un'idea ha senso, o che cosa fare prima | AIBPD, business |
| disegnare una schermata o capire perché non funziona | AIWDA, design |
| sapere se puoi raccogliere un dato, e per quanto tenerlo | AIPCA, privacy |
| scrivere, correggere o controllare codice | AISA, software |
| controllare la sicurezza dell'applicazione intera | AICA, sicurezza |
| costruire una funzione nuova dall'inizio | AIBPD: gli altri reparti arrivano in ordine |

Due confini che si confondono spesso:

- **Sicurezza.** La singola modifica al codice la controlla `AISA-09`, nel reparto software. L'applicazione intera, con accessi, configurazioni e incidenti, spetta ad AICA.
- **Dati personali.** Se un dato si può raccogliere, e con quali regole, lo dice AIPCA. Come proteggerlo dagli attacchi, AICA.

## I reparti

I ruoli sono scritti con il loro nome inglese, lo stesso che leggi nella chat e nel pannello.

### AIBPD, business e prodotto

Chiarisce che cosa fare, per chi e perché, prima che qualcuno scriva codice. **Non** decide al posto tuo, non spende, non contatta nessuno e non pubblica niente.

| Agente | Ruolo | Chiedigli |
|---|---|---|
| `AIBPD-01 · ALDERAMIN` | Chief Business & Product Officer, direttore | di partire da un'idea o da un obiettivo |
| `AIBPD-02 · PROCYON` | Market Research Analyst | com'è il mercato e chi c'è già, con le fonti |
| `AIBPD-03 · ALPHARD` | Product Innovation Strategist | idee di prodotto da mettere alla prova |
| `AIBPD-04 · HAMAL` | Product Manager | che cosa costruire prima e che cosa lasciare fuori |
| `AIBPD-05 · ALGIEBA` | Business Analyst & Requirements Strategist | requisiti precisi, che si possano verificare |
| `AIBPD-06 · DIPHDA` | Business & Financial Analyst | costi, ricavi e quando il progetto si ripaga |
| `AIBPD-07 · MENKENT` | Growth & Monetization Manager | come far crescere l'uso e come guadagnare |
| `AIBPD-08 · MIRACH` | Product Marketing Manager | come presentare il prodotto e lanciarlo |
| `AIBPD-09 · ALPHERATZ` | Sales & Revenue Strategist | come organizzare le vendite |
| `AIBPD-10 · RASALHAGUE` | Business Development Manager | collaborazioni e mercati nuovi |
| `AIBPD-11 · KOCHAB` | Customer Success & Retention Strategist | perché le persone smettono di usare il prodotto |
| `AIBPD-12 · DENEBOLA` | Product Portfolio & Roadmap Manager | l'ordine dei lavori e che cosa dipende da che cosa |

### AIWDA, web design

Cura come il prodotto si usa e come si presenta. Trova i problemi e dice come risolverli; il codice lo cambia il reparto software.

| Agente | Ruolo | Chiedigli |
|---|---|---|
| `AIWDA-01 · CANOPUS` | Chief UX & Design Officer, direttore | una revisione completa dell'interfaccia |
| `AIWDA-02 · ACHERNAR` | UX Researcher | chi usa la funzione, per che cosa e quanto spesso |
| `AIWDA-03 · HADAR` | UX Designer | un percorso più semplice, passo per passo |
| `AIWDA-04 · ACRUX` | Information Architect | dove mettere una funzione e come chiamarla |
| `AIWDA-05 · MIMOSA` | UI Designer | gerarchia, spazi, colori, leggibilità |
| `AIWDA-06 · ADHARA` | Design System Specialist | componenti coerenti e riusati |
| `AIWDA-07 · SHAULA` | Dashboard & Data Visualization Designer | grafici, tabelle e indicatori che si capiscono |
| `AIWDA-08 · GACRUX` | Accessibility Specialist | se l'interfaccia funziona con tastiera e lettore di schermo |
| `AIWDA-09 · ALNAIR` | Usability Auditor | errori prevedibili e azioni rischiose |
| `AIWDA-10 · AVIOR` | UX Writer | testi di pulsanti, messaggi ed errori |

### AIPCA, privacy e conformità

Guarda ai dati delle persone: quali, perché, per quanto tempo e chi li riceve. **Non** sostituisce un responsabile della protezione dei dati (DPO) o un avvocato, e i suoi rilievi non certificano la conformità.

| Agente | Ruolo | Chiedigli |
|---|---|---|
| `AIPCA-01 · ARCTURUS` | Chief Privacy & Compliance Officer, direttore | un controllo completo rispetto al GDPR |
| `AIPCA-02 · ALIOTH` | GDPR & Data Protection Specialist | se puoi trattare un dato e su quale base |
| `AIPCA-03 · DUBHE` | Privacy Legal Specialist | che cosa manca in informative e consensi |
| `AIPCA-04 · ALKAID` | DPIA & Risk Assessment Specialist | se serve una valutazione d'impatto (DPIA) |
| `AIPCA-05 · MIZAR` | Privacy Security Engineer | se le misure proteggono davvero quei dati |
| `AIPCA-06 · MERAK` | Data Governance & Retention Specialist | quanto tenere i dati e come cancellarli |
| `AIPCA-07 · ALCOR` | Third-Party & Vendor Compliance Specialist | se puoi usare un fornitore, e con quali accordi |
| `AIPCA-08 · PHECDA` | Data Subject Rights Specialist | come rispondere a chi chiede i propri dati |
| `AIPCA-09 · MEGREZ` | Data Breach & Incident Response Specialist | che cosa fare se i dati vengono violati |
| `AIPCA-10 · THUBAN` | Privacy Compliance Auditor | un controllo indipendente sui rilievi chiusi |

### AISA, software

Analizza, progetta, scrive e controlla il codice. È **l'unico reparto che cambia il codice**. Merge e rilasci aspettano la tua conferma.

| Agente | Ruolo | Chiedigli |
|---|---|---|
| `AISA-01 · SIRIUS` | Software Agency Director / CTO, direttore | di organizzare un lavoro in più parti |
| `AISA-02 · ALTAIR` | Software Architect | come dividere il codice e quale strada scegliere |
| `AISA-03 · ALDEBARAN` | Business Analyst / Functional Analyst | casi d'uso, permessi e casi limite |
| `AISA-04 · ANTARES` | Backend Developer | API e logica del server |
| `AISA-05 · SPICA` | Frontend Developer | pagine, componenti e form |
| `AISA-06 · POLLUX` | Full Stack Developer | una funzione intera, dall'interfaccia ai dati |
| `AISA-07 · FOMALHAUT` | Database Engineer / DBA | schema, query e migrazioni |
| `AISA-08 · DENEB` | QA Engineer / Test Automation | test e casi che nessuno ha provato |
| `AISA-09 · REGULUS` | Application Security Engineer | se una modifica apre una falla |
| `AISA-10 · CASTOR` | DevOps / Infrastructure Engineer | build, controlli automatici (CI), ambienti e copie di sicurezza |
| `AISA-11 · BELLATRIX` | Performance Engineer | perché è lento, con le misure |
| `AISA-12 · MIRFAK` | Code Reviewer / Software Quality Architect | una revisione indipendente prima del commit |

### AICA, sicurezza informatica

Protegge l'applicazione intera. **Non** attacca sistemi: i test di intrusione li pianifica soltanto, e servono la tua autorizzazione scritta e regole concordate. Non sostituisce un responsabile della sicurezza.

| Agente | Ruolo | Chiedigli |
|---|---|---|
| `AICA-01 · VEGA` | Chief Information Security Officer, direttore | un controllo completo, con le priorità |
| `AICA-02 · RIGEL` | Security Architect | da che cosa difendersi e dove |
| `AICA-03 · BETELGEUSE` | Application Security Engineer | la sicurezza di applicazione e API |
| `AICA-04 · ALNILAM` | Cloud Security Engineer | se hosting e database sono configurati bene |
| `AICA-05 · ALNITAK` | Network Security Engineer | che cosa è esposto in rete |
| `AICA-06 · MINTAKA` | Identity & Access Management Engineer | chi può entrare e che cosa può fare |
| `AICA-07 · SAIPH` | SOC & Threat Detection Analyst | se ti accorgeresti di un attacco |
| `AICA-08 · ELNATH` | Incident Response & Forensics Specialist | che cosa fare dopo un incidente |
| `AICA-09 · WEZEN` | Vulnerability Management Engineer | quali vulnerabilità correggere prima |
| `AICA-10 · SARGAS` | Security Risk & Compliance Auditor | un confronto con gli standard di sicurezza |
| `AICA-11 · ATRIA` | Authorized Penetration Testing Specialist | il piano di un test di intrusione autorizzato |
| `AICA-12 · NUNKI` | Security Awareness Engineer | buone abitudini per chi lavora al progetto |

## Come chiamarli

**Descrivi il lavoro.** È il modo più semplice:

> Controlla l'accessibilità del modulo di accesso. Usa gli agenti di AIgentrica.

**Scegli tu l'agente.** In Claude Code ogni agente è anche un comando. Li trovi nel menu che si apre con `/`; metti il compito fra virgolette:

```
/mcp__aigentrica__aiwda-08-design "Controlla l'accessibilità del modulo di accesso"
```

**Chiama il direttore** quando il lavoro è di un reparto ma non sai di chi:

```
/mcp__aigentrica__aica-01-cybersecurity "Prepara un controllo di sicurezza dell'applicazione"
```

## Usare solo una parte degli agenti

Se ti servono solo alcuni reparti, scegli una squadra durante l'installazione: sigle di reparti, singoli agenti o tutti e due.

```sh
npx -y @aigentrica/mcp@2.32.0 install --agents aisa,aiwda-08
```

Qui restano tutto il reparto software e lo specialista di accessibilità. Il menu si accorcia, ma i token non diminuiscono: gli agenti si caricano comunque solo quando servono.

## Che cosa sanno

Ogni agente ha un file di ruolo e le regole comuni del suo reparto, che puoi leggere in [`agents/`](../../agents). I reparti hanno anche una biblioteca: schede brevi su norme, standard e versioni, ognuna con la fonte e la data in cui è stata controllata. L'agente legge quelle che servono al compito.

Restano IA e possono sbagliare: controlla le conclusioni, soprattutto su leggi, sicurezza e soldi.

## Il modello consigliato

Per ogni ruolo AIgentrica consiglia un modello di Claude, scelto con prove sugli stessi casi: il più economico fra quelli che danno un risultato vicino al migliore. Nella conversazione vale comunque il modello della tua sessione; quello consigliato si usa quando gli specialisti lavorano come subagent. L'elenco e il metodo: [Modelli e misure](reference/models-and-measurements.md).

---

Torna a [Come funziona l'orchestratore](agent-orchestrator.md) · Continua con [Il pannello locale](local-panel.md) · [README](../../README.it.md)
