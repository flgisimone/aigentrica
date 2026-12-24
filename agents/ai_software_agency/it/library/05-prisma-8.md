# Prisma ORM 8

Fonte: prisma · Versione: 8.0.1 · Verificata il: 2026-12-24 · Da ricontrollare entro: 2027-03-24 · Ruoli: AISA-02, AISA-04, AISA-06, AISA-07, AISA-12

## Nozione
Prisma ORM 8 è stabile dal 22 dicembre 2026; la prima versione è la 8.0.1 (la 8.0.0 non esiste). È Generally Available su PostgreSQL 15 o successivo; MongoDB, MySQL, MariaDB e SQLite sono in Early Access; SQL Server e CockroachDB non hanno una libreria per la 8. Richiede Node.js 22.18 o successivo sulla linea 22, 24.11 sulla linea 24, oppure 26, e TypeScript 5.9 o successivo quando si usa TypeScript.

Non è un aggiornamento incrementale della 7:
- Lo schema ora è il «contract», src/prisma/contract.prisma, e la prima riga deve essere // use prisma-8. Connessione e percorsi stanno in prisma.config.ts.
- prisma generate diventa prisma contract emit; migrate dev diventa db update, oppure migration plan seguito da db migrate; migrate deploy diventa db migrate; db push diventa db init o db update. db seed non esiste più. I vecchi comandi si fermano con l'errore CLI.V7_COMMAND.
- Non ci sono più PrismaClient né @prisma/client: il client è db, creato in src/prisma/db.ts con @prisma/orm-postgres. Le query sono catene, per esempio db.orm.public.User.where({ active: true }).all() al posto di prisma.user.findMany.
- Una scrittura senza filtro e un filtro con valore undefined vengono rifiutati. $extends è sostituito da middleware e collection personalizzate. Non sono disponibili i filtri dentro le colonne JSON, l'upsert annidato e set su una relazione.

Installare prisma senza indicare la versione ora porta la riga di comando della 8. Prisma 7 riceve correzioni fino al 22 giugno 2028; Prisma 6 non ha più aggiornamenti dal 19 novembre 2026.

## Come si applica
- Prima di scrivere schema, comandi o query leggi le versioni installate di prisma e @prisma/client: comandi e query della 7 non funzionano sulla 8, e viceversa. Solo lo schema della 7 si può tenere durante il passaggio, letto con prisma7Schema.
- Un progetto che resta sulla 7 blocca prisma e @prisma/client alla versione 7 e chiama prisma@7 dove lo strumento gira senza una versione bloccata, per esempio in CI. Segnala gli script che installano o eseguono prisma senza versione.
- Il passaggio alla 8 è una migrazione da pianificare e confermare con l'utente, non un aggiornamento di dipendenza: su PostgreSQL le due versioni possono convivere e le rotte si spostano una alla volta. Prima controlla le funzioni non disponibili e il database: fuori da PostgreSQL la 8 non è ancora stabile.
- Per un progetto nuovo su PostgreSQL la 8 è la versione corrente; su SQL Server e CockroachDB si usa la 7.
- Un progetto su Prisma 6 è fuori supporto: segnalalo.
- Per la forma esatta di una query o di un tipo di campo leggi la documentazione ufficiale: questa scheda non le elenca tutte.
