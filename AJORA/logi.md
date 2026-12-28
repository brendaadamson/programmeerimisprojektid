# AJORA arenduslogi

## 04.12.2026

- Loodi Node.js-i server, SQLite'i andmemudel ja eestikeelne brauseriliides.
- Lisati ettevõtte, omaniku, töötaja ja kliendi kontod ning ettevõttepõhised juurdepääsupiirid.
- Lisati graafikupõhine saadavus, broneeringu muutmine ja tühistamine ning iganädalased kordusbroneeringud.
- Lisati kliendiajalugu, laoliikumised ja tulude-kulude kuuvaade.
- Lisati Stuudio B näidisandmed ning käivitusjuhend.

## 28.12.2026

### Tehtud tegevused

- Leidsin, et AJORA uuem versioon (failid muudetud 11.–14.12.2026) oli kaustas Downloads, GitHubis oli 04.12.2026 versioon.
- Tegin senisest versioonist varukoopia ja tõin uuema koodi projekti põhikausta.
- Uuemas versioonis on kontota broneerimine, 24 tunni muutmisreegel, spetsialisti kalendriseaded, töötajate teavitused, andmebaasi migratsioonid ja automaattestid.
- Käivitasin automaattestid, kõik läbisid.

### AI kasutamine

- Claude võrdles versioone, tegi varukoopia, kopeeris failid ja käivitas testid. Commit'i ja push'i tegin ise.

### Järgmised tegevused

- Sulgeda mitteaktiivse töötaja ligipääs.
- Lisada puhkused, riigipühad ja lõunapausid.
- Lisada parooli muutmine ja toodete muutmine.

## 28.12.2026 – puhkused, pausid ja töötaja ligipääs

### Tehtud tegevused

- Mitteaktiivne töötaja logitakse kohe välja ja ta ei saa enam sisse logida. Varem nägi ta endiselt klientide broneeringuid.
- Lisandusid spetsialisti puhkused, lõunapausid ja kogu ettevõtte suletud päevad.
- Lisandus Eesti riigipühade arvestus, ka liikuvad pühad (suur reede, ülestõusmispühad, nelipühad).
- Andmebaasi uuendab migratsioon `004-time-off.sql`, olemasolevad andmed jäävad alles.
- README-s on taas projekti plaan koos iga funktsiooni seisuga.
- Lisandusid automaattestid failis `test/time-off.test.js`, kõik testid läbisid.

### AI kasutamine

- Selle etapi koodi, testid ja dokumentatsiooni kirjutas Claude minu ülesande järgi.

### Järgmised tegevused

- Lisada parooli muutmine ja toodete muutmine.

## 28.12.2026 – AJORA versioon 1.1

### Tehtud tegevused

- Parooli muutmine, ühekordsed taastamise lingid ja omaniku parooli taastamise käsk.
- Ruumid: kahte broneeringut ei saa samal ajal ühte ruumi teha.
- Ettemaksed ja makseviisid, külastuse olek (toimus või ei ilmunud), tühistamise e-kiri.
- Toodete muutmine, tarnijad, teenuse materjalikulu ja madala laoseisu hoiatus.
- Aruanded teenuste, spetsialistide, makseviiside ja toodete kaupa ning tabeli allalaadimine.
- Kliendi andmete allalaadimine ja kustutamine, andmekaitse leht, varunduskäsk.
- Uute ettevõtete lisamine on avalikus serveris vaikimisi suletud.
- Andmebaasi uuendab migratsioon `005-business-tools.sql`. Varem tasutuks märgitud broneeringud said makse kirje.
- Lisandusid automaattestid failis `test/business-tools.test.js`, kõik testid läbisid.

### AI kasutamine

- Koodi, testid ja juhendid kirjutas Claude. Mina andsin ülesande.

### Järgmised tegevused

- Vaadata rakendus üle ja otsustada, mida lisada või muuta.
- Valida majutus ja seadistada e-kirjad.
