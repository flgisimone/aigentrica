# Postgres 19 su Neon

Fonte: neon-docs · Versione: changelog del 20 novembre 2026 · Verificata il: 2026-12-03 · Da ricontrollare entro: 2027-03-03 · Ruoli: AISA-02, AISA-07, AISA-10

## Nozione
Neon offre Postgres 19 dal 19 novembre 2026, il giorno in cui la comunità di Postgres l'ha rilasciato, con 64 estensioni supportate dal primo giorno; la versione si sceglie alla creazione del progetto. L'estensione pg_stash_advice è supportata su tutti i progetti Postgres 19. Il changelog non dice quale versione è quella predefinita per i progetti nuovi.

## Come si applica
- Per un progetto nuovo su Neon si può scegliere Postgres 19 alla creazione; verifica prima che le estensioni che servono al progetto siano tra quelle supportate.
- Non dare per scontato che un progetto nuovo parta dalla 19: leggi la versione sul progetto o impostala esplicitamente.
- Portare un progetto esistente alla 19 è una migrazione: pianificala con una prova su un branch e la conferma dell'utente; la procedura di aggiornamento si legge sulla fonte.
