# AJORA

Eestikeelne veebirakendus teenusepakkujatele. Klient saab valida teenuse ja spetsialisti, broneerida aja ning oma broneeringuid muuta. Ettevõte saab hallata meeskonda, teenuseid, töögraafikuid, broneeringuid, kliendiajalugu ja ladu.

## Käivita Macis

1. Ava projekti kaust AJORA VS Code’is.
2. Ava VS Code'is **Terminal → New Terminal**.
3. Käivita järgmine käsk. Vajalik on Node.js 24 või uuem.

   ```bash
   AJORA_ENV=development AJORA_DEMO=1 npm start
   ```

4. Ava brauseris [http://127.0.0.1:3000](http://127.0.0.1:3000).

Windows PowerShellis määra `$env:AJORA_ENV = "development"` ja `$env:AJORA_DEMO = "1"`, seejärel käivita `npm start`. Demo loob eraldi `ajora-demo.sqlite` faili. Tavakäivitus ilma demorežiimita kasutab vaikimisi `ajora.sqlite` faili. Sõltuvuste paigaldamist pole vaja.

## Proovi Stuudio B näidist

- Omaniku näidiskonto on `demo@ajora.test`. Parool genereeritakse konto loomisel, salvestatakse andmebaasi räsina ja kuvatakse ainult kohaliku serveri terminalis sellel käivitusel. Järgmisel käivitusel parooli uuesti ei kuvata. Kui parool on kadunud, käivita uus demo eraldi tühja `AJORA_DB` failiga; ära kustuta olemasolevat andmebaasi.
- Ava **Broneeri**, vali spetsialist, teenus ja vaba aeg. Konto pole kohustuslik: külaline lisab nime, e-posti ja telefoni ning saab pärast kinnitamist privaatse halduslingi. Salvesta link ja ära jaga seda. Soovi korral saab enne broneerimist luua konto menüüs **Konto**.
- Külaline ja kontoga klient saavad tasumata broneeringut muuta või tühistada vähemalt 24 tundi enne selle algust. Kui tähtaeg on möödunud või broneering on tasutud, tuleb pöörduda stuudio poole.
- Omanik näeb broneeringut kalendris. Omaniku ja kliendi korraga proovimiseks kasuta kliendi jaoks privaatakent.
- Töötaja konto saad luua omaniku vaates. Töötaja näeb oma spetsialistiprofiili broneeringuid ja saab nende makseolekut muuta.
- Stuudio B töögraafikud ja hinnad on näidisandmed.

## Loo enda ettevõte

Käivita rakendus ilma `AJORA_DEMO` muutujata ja määra `AJORA_DB` uue tühja andmebaasifaili teeks. Ava avaleht ning vali **Lisa ettevõte**. Lisa omaniku vaates teenus ja spetsialist, seo need omavahel ning määra tööaeg. Kliendile mõeldud lehe aadress sisaldab ettevõtte tunnust, näiteks `/?company=stuudio-b#book`.

Kuvatud vabad ajad põhinevad spetsialisti nädalagraafikul, teenuse kestusel, kalendriseadetel ja kinnitatud broneeringutel. Korduvbroneeringu kõik ajad peavad olema saadaval. Lao liikumised hõlmavad oste, müüki, käsitsi sisestatud teenusekulu ja inventuuri. Aruanne summeerib tasutuks märgitud broneeringud, tootemüügi, laoostud ja sisestatud kulud.

## Spetsialisti kalendriseaded

**Kalendriseaded** menüüs näeb töötajakonto oma spetsialisti ja omanik saab valida ettevõtte spetsialisti. Määra minimaalne etteteatamisaeg tundides ja mitu kalendripäeva ette saab broneerida (viimane päev kaasa arvatud). Tühjaks jäetud horisont tähendab, et kuupäevapiirangut pole. Kui soovid, et klient saaks broneerida alles alates homsest, võta maha linnuke **Luba tänaseks tavagraafiku järgi broneerida**. Nulltunnine etteteatamisaeg seda linnukest ei asenda.

**Ava aeg tänaseks** lisab ainult Tallinna aja järgi praeguseks kuupäevaks ajavahemiku, mis on veebis kohe broneeritav ka tavagraafikust ja etteteatamisaja reeglist väljaspool. Teenus peab täies pikkuses vahemikku mahtuma ning juba kinnitatud aegu ei saa üle broneerida. Erandi sulgemine ei tühista olemasolevaid broneeringuid. Kliendibroneeringud kinnitatakse automaatselt. Töötaja ja omanik saavad kalendrist ise lisada või muuta broneeringut ka väljaspool veebibroneerimise etteteatamisaega ja horisonti. Uuendus ei muuda senist saadavust enne reeglite seadistamist.

## Kuupäevad ja broneeringute e-kirjad

Kuupäev kuvatakse ja sisestatakse kujul **PP.KK.AAAA** (nt 14.12.2026). Kuupäevavalikud ning nädala- ja kuuvaated algavad esmaspäevaga. Andmebaasi ja API kuupäevad jäävad vormingusse `AAAA-KK-PP`.

Enne päriskasutust määra **Haldus → Ettevõtte aadress** ning iga spetsialisti puhul **Kalendriseaded → Broneeringute teavitused**. Kliendile saadetakse teenuse, spetsialisti, aja ja külastusaadressiga kinnitus. Kliendi nimi, teenus ja aeg saadetakse ainult broneeringuga seotud spetsialisti teavitusaadressile. Teised spetsialistid ja omanik ei saa automaatset koopiat; omanik näeb ettevõtte broneeringuid halduskalendris. Kui valitud spetsialisti teavitusaadress puudub, ei saadeta teadet teisele aadressile. Kui teenindaja lisab kliendi e-posti aadressita, ei saa sellele kliendile kinnitust ega meeldetuletust saata.

Päriskirjade saatmine on lubatud ainult päriskeskkonna režiimis. Seadista [Resendis saatjadomeen](https://resend.com/docs/dashboard/domains/introduction) ning anna AJORA serverile keskkonnamuutujad `AJORA_RESEND_KEY` ja `AJORA_EMAIL_FROM`. Võtit ei salvestata lähtekoodi ega hoidlasse. Määra `AJORA_PUBLIC_URL` AJORA HTTPS-juuraadressiks (nt `https://broneering.example.ee`), et külalise kinnituskiri sisaldaks privaatset halduslinki. Ilma selle aadressita kuvatakse link ainult brauseris.

Kinnitus ja spetsialisti teavitus võetakse saatmiseks kohe pärast andmebaasitehingu kinnitamist. Korduskatsetel kasutatakse sama saatmisvõtit. Uute broneeringute ja ajamuudatuste puhul ajastatakse meeldetuletus 24 tundi enne algust, ka suve- ja talveaja vahetusel. Kui saatmise aeg on juba möödas, meeldetuletust ei lisata. AJORA server peab automaatseks saatmiseks töötama.

## Keskkonnad, andmebaasi uuendamine ja testid

| Keskkond | Seadistus ja andmed |
| --- | --- |
| Arendus | `AJORA_ENV=development`. Kasuta arendusandmebaasi või eraldi demofaili. Päriskirju ei saadeta ka siis, kui saatja muutujad on keskkonnas olemas. |
| Test | `npm test` loob ajutised SQLite’i failid ja matkib välise meiliteenuse päringuid ka pärisrežiimi testimisel. Käsitsi testserverile määra `AJORA_ENV=test` ja eraldi `AJORA_DB`. |
| Päriskasutus (ettevalmistamisel) | `AJORA_ENV=production` vajab olemasoleva eraldi andmebaasifaili absoluutset `AJORA_DB` teed, `AJORA_SECURE=1` ja HTTPS-i serveri ees. Demo ja näidisomaniku kontoga andmebaas on keelatud. Päriskirjad saab peatada `AJORA_MAIL_DISABLED=1` abil. |

**Andmeid säilitav versiooniuuendus:** peata päriskeskkonna kirjutused, tee SQLite’i varukoopia ning kontrolli taastamist. Proovi sama versiooni migratsiooni varukoopia eraldi koopial testirežiimis. Kontrolli skeemi versiooni, terviklust ja broneeringute säilimist. Alles seejärel käivita kinnitatud uuendus pärisandmebaasil `AJORA_MIGRATE=1` seadistusega; pärast uuendust eemalda luba. Kui skeem on uuendamata, keeldub pärisrežiim ilma selle loata käivitumast. Ebaõnnestunud väljalaske korral planeeri andmebaasi ja rakenduse versiooni taastamine koos.

Olemasolev kohalik `ajora.sqlite` võib sisaldada varasema demo näidisomaniku kontot. Seda faili ei tohi panna GitHubi ega otse päriskeskkonda. Päriskasutuseks tuleb esmalt teha eraldi turvaline konto- ja andmete üleviimise plaan.

## Failid

| Fail | Otstarve |
| --- | --- |
| `server.js` | HTTP-server, kontoõigused, ärireeglid ja andmebaasipäringud |
| `schema.sql` ja `migrations/` | SQLite'i baasskeem ja versioonitud uuendused |
| `booking-time.js` | Tallinna aja teisendus ja kliendi 24 tunni reegel |
| `runtime-config.js` | Keskkonnarežiimid, andmebaasitee ja e-kirjade lubamine |
| `test/` | Broneeringu API ja ajareeglite testid |
| `public/` | Eestikeelne brauseriliides |
| `logi.md` | Esimese versiooni töölogi |

## Versiooni ulatus

Maksed registreeritakse käsitsi. Maksevärav, SMS-i saatmine, ruumide saadavus, platvormiülene administraator ja automaatne teenusepõhine laokulu on edasised arendused. Rakendus on ette nähtud kohalikuks käivitamiseks. Avaliku pilootkasutuse jaoks tuleb määrata majutus, turvaline ühendus, varundus ja kontode taastamise kord. Kasuta näidisrežiimi testandmetega.
