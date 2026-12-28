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

## 28.12.2026 – AJORA versioon 2.0, uus kasutajaliides

### Tehtud tegevused

- Kliendi broneerimine on kolme sammuga, vabad ajad on nuppudena ja kahe nädala päevad on korraga näha.
- Lisandus leht „Täna“, kus on päeva broneeringud, märkimata külastused ja maksmata teenused.
- Kalendris on päeva-, nädala- ja kuuvaade ning kõik broneeringu toimingud on ühes aknas.
- Tööaeg ja pausid salvestatakse terve nädala kohta korraga.
- Omanik saab valida värviteema ja lisada logo. Telefonis on menüü ekraani allservas.
- Kasutajaliidese kood on jagatud teemade kaupa väiksematesse failidesse.
- Andmebaasi uuendab migratsioon `006-experience.sql`. Kõik automaattestid läbisid.

### AI kasutamine

- Kujunduse, koodi ja testid tegi Claude. Mina andsin suuna ja soovisin mugavamat lahendust kliendile, teenindajale ja omanikule.

### Järgmised tegevused

- Proovida uut versiooni päris tööpäeva näitel ja panna muudatussoovid kirja.

## 28.12.2026 – AJORA versioon 2.1

### Tehtud tegevused

- Tõin tagasi AJORA algse märgi.
- Aega saab päeva- ja nädalakalendris lohistada ning lohistamist tagasi võtta.
- Meeskond saab aja tõsta igale päevale, ka vabale päevale ja minevikku.
- Meeskond saab aegu lisada ka väljaspool avalikku tööaega. Iga inimene saab valida, kas kliendid tema juurde ise broneerida saavad.
- Lisandus minu ettevõtte teenuste nimekiri (46 teenust 7 rühmas), lisavalikud ja hinnakirja muutmine ühes aknas.
- Demo käivitamisel asendatakse vanad näidisteenused automaatselt uue nimekirjaga.
- Klient valib teenuse rühmade kaupa või otsinguga.
- Andmebaasi uuendab migratsioon `007-services-and-calendar.sql`. Kõik automaattestid läbisid.

### AI kasutamine

- Teenuste nimekirja ja soovitud muudatused andsin mina. Koodi ja testid kirjutas Claude.

### Järgmised tegevused

- Määrata teenuste hinnad ja kontrollida kestused üle.

## 28.12.2026 – töötajate ruumid, versioon 2.2

### Tehtud tegevused

- Töötaja saab ise märkida, millises ruumis ta töötab, ja broneering saab ruumi automaatselt.
- Kui ruumis on sel päeval juba üks töötaja, ei saa teine sinna samale päevale aega panna. Ruumi saab soovi korral jagada ka kellaaegade kaupa.
- Andmebaasi uuendab migratsioon `008-employee-rooms.sql`. Kõik automaattestid läbisid.

### AI kasutamine

- Vajaduse ja tööreegli andsin mina, koodi ja testid kirjutas Claude.

## 28.12.2026 – fotod, hinnakirjad ja teenuste haldus, versioon 2.3

### Tehtud tegevused

- Omanik ja töötaja ise saavad lisada, vahetada ja eemaldada teenindaja foto.
- Klient näeb fotot spetsialisti valides ja broneeringu kokkuvõttes, meeskond kalendris ja meeskonna lehel.
- Igal teenindajal võib samal teenusel olla oma hind ja kestus. Klient näeb neid enne valimist.
- Teenuseid ja lisavalikuid saab lisada, muuta, peita ja kustutada.
- Andmebaasi uuendavad migratsioonid `009-employee-photos.sql` ja `010-employee-prices.sql`. Kõik automaattestid läbisid.

### AI kasutamine

- Soovid andsin mina, koodi ja testid kirjutas Claude.

## 28.12.2026 – teenindaja profiil, versioon 2.4

### Tehtud tegevused

- Igal teenindajal on profiil, kus ta valib oma teenused ning määrab aja kliendile, oma tegeliku tööaja ja hinna.
- Kalendris läheb kinni teenindaja tööaeg, klient näeb talle mõeldud aega.
- Kestused valitakse tundides ja minutites, näiteks 1 h 30 min.
- Teenindaja saab ise määrata oma tavalise tööaja ja pausid. Omanik saab siduda oma konto endaga meeskonnas.
- Andmebaasi uuendab migratsioon `011-service-profile.sql`. Kõik automaattestid läbisid.

### AI kasutamine

- Soovi andsin mina, koodi ja testid kirjutas Claude.

## 28.12.2026 – tööaeg kalendris, versioon 2.5

### Tehtud tegevused

- Kalendri päeva-, nädala- ja kuuvaates on näha, kes on tööl ning mis kellast mis kellani.
- Eristuvad ka pausid, puhkused, suletud päevad ja riigipühad.
- Kõik automaattestid läbisid.

### AI kasutamine

- Soovi andsin mina, koodi kirjutas Claude.

## 28.12.2026 – püsikliendid ja sünnipäevad, versioon 2.6

### Tehtud tegevused

- Igal teenindajal on oma püsikliendid ja klientide leht. Omanik näeb, kelle juures keegi käib.
- Püsikliendi sünnipäev ilmub tema teenindaja kalendrisse ja lehele Täna. Sealt saab saata õnnesoovi.
- Konto loomisel küsitakse sünnikuupäeva ja andmekaitse leht selgitab, miks seda vaja on.
- Andmebaasi uuendab migratsioon `012-employee-regulars.sql`. Lisandus test, et teenindaja näeb ainult oma kliente ja sünnipäevi.

### AI kasutamine

- Idee ja soovid andsin mina, koodi ja testid kirjutas Claude.

## 28.12.2026 – töötajate kalendrid kõrvuti, versioon 2.7

### Tehtud tegevused

- Kalendris saab nuppudega valida, mitme ja kelle kalendrid on korraga näha. Valik jääb brauserisse meelde.

### AI kasutamine

- Soovi andsin mina, koodi kirjutas Claude.

## 28.12.2026 – päis ja andmete ületoomine, versioon 2.8

### Tehtud tegevused

- Menüü on jälle lehe ülaosas AJORA varasema kujundusega.
- Omanik saab tuua kliendid ja kalendri ajad üle Exceli, CSV- või kalendrifailist. Enne lisamist näeb eelvaadet ja tehakse varukoopia.
- Lisandusid testid failide lugemise ja ületoomise kohta. Proovimiseks kasutati väljamõeldud andmeid.

### AI kasutamine

- Soovid andsin mina, koodi ja testid kirjutas Claude ning tema tegi ka proovimise.

## 28.12.2026 – nimede parandus, versioon 2.8.1

### Tehtud tegevused

- Ületoomisel sattus täisnimi nii ees- kui ka perekonnanimeks. Nüüd jagab AJORA sellise nime ise õigesti kaheks.
- `npm run fix-names` parandab juba lisatud kliendid ja teeb enne varukoopia. Lisandus test.

### AI kasutamine

- Vea leidsin mina, põhjuse leidis ja koodi kirjutas Claude.
