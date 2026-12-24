# Node.js: versioni supportate e nuovo calendario

Fonte: nodejs · Versione: v22, v24, v26 LTS; v27 alpha · Verificata il: 2026-12-24 · Da ricontrollare entro: 2027-03-24 · Ruoli: AISA-02, AISA-04, AISA-06, AISA-09, AISA-10, AISA-11, AICA-09

## Nozione
Al 24 dicembre 2026 le versioni di Node.js in LTS sono la 26 (Lithium), la 24 (Krypton) e la 22 (Jod); la 20 e la 25 sono a fine vita; la 27 è in alpha dal 29 ottobre 2026. Le versioni LTS ricevono correzioni critiche per circa trenta mesi in tutto.

Node.js 26 prima della 26.15.1 ha una vulnerabilità critica, CVE-2026-143945: un documento JSON malformato passato a JSON.parse() corrompe la memoria del processo. Un client remoto senza credenziali può far cadere l'applicazione e, con un exploit riprodotto dal progetto, eseguire codice sul server. Intercettare l'errore o usare il body parser di un framework non protegge: «Upgrading is the only fix.» La 24 e la 22 non sono colpite; nella 27 alpha la correzione è nella 27.0.0-alpha.0.4.0.

Le release di sicurezza del 9 dicembre 2026 (26.15.0, 24.24.0, 22.24.0) correggono altre vulnerabilità su tutte e tre le linee LTS, alcune di gravità alta, in HTTP/2, TLS e crypto.

Il calendario cambia con la 27: fino alla 26 le versioni dispari uscivano dal supporto dopo sei mesi e le pari diventavano LTS; dalla 27 esce una versione principale all'anno, con sei mesi di alpha e sei di Current, e ognuna diventa LTS.

## Come si applica
- Versioni minime da accettare: 26.15.1, 24.24.0, 22.24.0. Un'applicazione sulla 26 sotto la 26.15.1 che riceve JSON dall'esterno è un rilievo urgente; un reverse proxy davanti non è una correzione.
- Controlla la versione che gira davvero (node --version in produzione, immagine di base, CI), non solo engines o .nvmrc: un intervallo come «26» o «>=22» accetta anche versioni vulnerabili. Dopo l'aggiornamento ricostruisci le immagini e riavvia ogni processo.
- Per la produzione consiglia una versione LTS; per un progetto nuovo la LTS più recente supportata dalle dipendenze.
- Segnala engines, .nvmrc o immagini di CI ancora sulla 20 o su una dispari a fine vita (25).
- Non applicare alla 27 e successive la regola «le dispari non sono LTS»: vale solo fino alla 26.
- Release di sicurezza successive possono alzare questi minimi: leggili sulla fonte, insieme alle date di fine supporto.
