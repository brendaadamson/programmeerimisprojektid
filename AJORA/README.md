# AJORA

Eestikeelne veebirakendus teenusepakkujatele, mis töötab nii telefonis kui ka arvutis.

- **Klient** broneerib kolme sammuga: teenus, aeg, andmed. Konto pole vajalik.
- **Teenindaja** näeb lehel **Täna** oma päeva, märgib külastuse ja lisab makse ühest aknast.
- **Omanik** haldab kalendrit, kliente, ladu, aruandeid ja seadeid ning valib oma ettevõtte värvi ja logo.

## Projekti plaan

**Eesmärk:** luua veebipõhine broneerimis- ja haldussüsteem, mis aitab teenusepakkujatel korraldada igapäevast tööd ühest keskkonnast ja vähendab käsitsi tehtavat tööd.

**Sihtgrupp:** ilusalongid, massöörid ja terapeudid, autoremonditöökojad, personaaltreenerid ja spordistuudiod, konsultandid ja õpetajad, erakliinikud ning teised teenusepakkujad, kelle teenust saab aja alusel broneerida.

**Tehnoloogiad:** HTML, CSS, JavaScript, Node.js, SQLite, Git ja GitHub.

| Nr | Planeeritud funktsioon | Seis |
| --- | --- | --- |
| 1 | Klientide haldamine | Valmis |
| 2 | Teenuste ja hinnakirjade koostamine | Valmis |
| 3 | Töötajate ja ruumide haldamine | Valmis |
| 4 | Individuaalsed töögraafikud, puhkused ja pausid | Valmis |
| 5 | Korduvbroneeringud | Valmis |
| 6 | Broneeringute kinnitamine ja tühistamine | Valmis |
| 7 | Automaatsed meeldetuletused | Kood valmis, päris saatmiseks tuleb seadistada Resend |
| 8 | Ettemaksed ja maksed | Ettemaksed ja maksed registreeritakse käsitsi, veebimaksed tegemata |
| 9 | Kliendikaardid ja teenuste ajalugu | Valmis |
| 10 | Statistika ja müügiaruanded | Valmis |
| 11 | Tulude ja kulude ülevaade | Valmis |
| 12 | Toodete lisamine ja muutmine | Valmis |
| 13 | Laokoguste jälgimine | Valmis |
| 14 | Sisseostu ja müügi arvestus | Valmis |
| 15 | Toodete sidumine teenustega | Valmis |
| 16 | Lao automaatne vähenemine | Valmis |
| 17 | Minimaalne laoseis ja teavitused | Hoiatus menüüs valmis, e-kiri vajab Resendi |
| 18 | Tarnijate andmete haldamine | Valmis |
| 19 | Inventuur | Valmis |
| 20 | Omahinna ja müügihinna arvestus | Valmis |

**Valmisoleku kriteeriumid:** kasutaja saab luua konto, hallata teenuseid, vaadata vabu aegu ja teha broneeringuid. Ettevõtte haldur saab hallata kliente, töötajate graafikuid, broneeringuid ja laoseisu. Süsteem võimaldab jälgida makseid ning kuvab ettevõtte tegevuse statistikat.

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

- Omaniku näidiskonto on `demo@ajora.test`. Parool genereeritakse konto loomisel, salvestatakse andmebaasi räsina ja kuvatakse ainult kohaliku serveri terminalis sellel käivitusel. Järgmisel käivitusel parooli uuesti ei kuvata. Kui parool on kadunud, loo uus link käsuga `AJORA_DB=ajora-demo.sqlite npm run owner-reset -- stuudio-b demo@ajora.test`.
- Ava **Broneeri**, vali teenus, spetsialist ja vaba aeg. Konto pole kohustuslik: külaline lisab nime, e-posti ja telefoni ning saab pärast kinnitamist privaatse halduslingi. Salvesta link ja ära jaga seda. Soovi korral saab enne broneerimist luua konto lehel **Logi sisse**.
- Külaline ja kontoga klient saavad tasumata broneeringut muuta või tühistada vähemalt 24 tundi enne selle algust. Kui tähtaeg on möödunud või broneering on tasutud, tuleb pöörduda stuudio poole.
- Omanik näeb broneeringut kalendris. Omaniku ja kliendi korraga proovimiseks kasuta kliendi jaoks privaatakent.
- Töötaja konto saad luua omaniku vaates. Töötaja näeb oma spetsialistiprofiili broneeringuid ja saab nende makseolekut muuta.
- Stuudio B töögraafikud ja hinnad on näidisandmed.

## Loo enda ettevõte

Käivita rakendus ilma `AJORA_DEMO` muutujata ja määra `AJORA_DB` uue tühja andmebaasifaili teeks. Ava avaleht ning vali **Lisa uus ettevõte**. Lisa omaniku vaates teenus ja spetsialist, seo need omavahel ning määra tööaeg. Kliendile mõeldud lehe aadress sisaldab ettevõtte tunnust, näiteks `/?company=stuudio-b#book`.

Kuvatud vabad ajad põhinevad spetsialisti nädalagraafikul, teenuse kestusel, kalendriseadetel ja kinnitatud broneeringutel. Korduvbroneeringu kõik ajad peavad olema saadaval. Lao liikumised hõlmavad oste, müüki, teenusekulu ja inventuuri. Aruanne summeerib registreeritud maksed, tootemüügi, laoostud ja sisestatud kulud.

## Spetsialisti kalendriseaded

Töötaja leiab need lehelt **Minu profiil**, omanik valib inimese lehel **Seaded → Meeskond**. Määra minimaalne etteteatamisaeg tundides ja mitu kalendripäeva ette saab broneerida (viimane päev kaasa arvatud). Tühjaks jäetud horisont tähendab, et kuupäevapiirangut pole. Kui soovid, et klient saaks broneerida alles alates homsest, võta maha linnuke **Samaks päevaks saab broneerida**. Nulltunnine etteteatamisaeg seda linnukest ei asenda.

**Lisa aegu tänaseks** lisab ainult Tallinna aja järgi praeguseks kuupäevaks ajavahemiku, mis on veebis kohe broneeritav ka tavagraafikust ja etteteatamisaja reeglist väljaspool. Teenus peab täies pikkuses vahemikku mahtuma ning juba kinnitatud aegu ei saa üle broneerida. Erandi sulgemine ei tühista olemasolevaid broneeringuid. Kliendibroneeringud kinnitatakse automaatselt. Töötaja ja omanik saavad kalendrist ise lisada või muuta broneeringut ka väljaspool veebibroneerimise etteteatamisaega ja horisonti. Uuendus ei muuda senist saadavust enne reeglite seadistamist.

## Kes saab aegu panna ja lohistamine

- **Avalik töönädal** näitab, millal kliendid ise broneerida saavad. Meeskond saab aja lisada iga päev ja ka väljaspool tööaega, pausi ja puhkuse ajal. Topeltbroneeringut ega hõivatud ruumi ei lubata.
- Iga inimese lehel (töötajal **Minu profiil**) saab valida **Kliendid ja meie** või **Ainult meie**. Teisel juhul kliendid selle inimese vabu aegu ei näe.
- Päeva- ja nädalakalendris saab aja lohistada uude kohta. Aega saab tõsta igale päevale, ka vabale päevale ja minevikku. Telefonis hoia aega enne hetk all. Omanik saab päevavaates tõsta aja ka teisele inimesele, kes sama teenust teeb. Teates on nupp **Võta tagasi**.

## Teenindaja profiil

Lehel **Minu profiil** (omanik näeb kõigi profiile lehel **Seaded → Meeskond**) valib teenindaja oma teenused ja määrab:

- **Aeg kliendile** – kestus, mida klient näeb ja mis on kinnituskirjas;
- **Minu tööaeg** – aeg, mis läheb kalendris kinni, näiteks koos ettevalmistuse ja koristamisega;
- **Hind** – inimese oma hind. Kestused valitakse tundides ja minutites. Hall väärtus on üldine.

Samal lehel on tavaline tööaeg, pausid, ruum, puhkus ja foto. Omanik, kes ise ka teenuseid teeb, valib esimesel korral, kes ta meeskonnas on.

## Teenindaja foto

Foto lisab omanik inimese lehel või töötaja ise lehel **Minu profiil**. Pilt lõigatakse ruuduks ja vähendatakse, asukoht ja muu peidetud info eemaldatakse. Foto on broneerimislehel avalik, seega lisa see ainult inimese nõusolekul.

## Tööaeg kalendris

Päevavaates on iga inimese nime all tema tööaeg, nädalavaates iga päeva all tööl olijad ja kuuvaates tööaeg või tööl olijate arv. Omanik valib nuppudega, kelle kalendrid on kõrvuti: iga klõps lisab või eemaldab ühe inimese ja **Kõik** näitab tervet meeskonda. Tööaeg on hele, paus viirutatud ja muu aeg hall. Halli aega saab meeskond ikka broneeringuid panna.

## Püsikliendid ja sünnipäevad

- Püsiklient on kindla teenindaja püsiklient. Sama klient võib olla mitme teenindaja püsiklient.
- Lehel **Kliendid** näeb teenindaja ainult enda juures käivaid kliente ja oma püsikliente. Omanik näeb kõiki ja saab valida, kelle kliente vaadata.
- Püsikliendiks saab märkida kliendi aknas, broneeringu aknas või uut klienti lisades.
- Püsikliendi sünnipäev on selle teenindaja kalendris ja lehel **Täna** (nädal ette). Sünnipäeval klõpsates saab saata õnnesoovi.
- Konto loomisel on sünnikuupäev kohustuslik. Kontota broneerides on see vabatahtlik ja meeskond saab märkida, et klient ei soovi seda öelda.
- Kontota klient, kes broneerib sama nime, telefoni ja e-postiga uuesti, jääb samale kliendikaardile.

## Andmete ületoomine teisest süsteemist

Omanik avab **Kliendid → Too vanast süsteemist**, lisab Exceli (.xlsx), CSV- või kalendrifaili (.ics) ning kontrollib veerge ja eelvaadet. Too kliendid üle enne aegu.

- Enne lisamist tehakse varukoopia kausta `backups`. Sama faili teist korda lisades midagi ei kahekordistu.
- Olemasoleva kliendi andmeid ei kirjutata üle, täidetakse ainult tühjad väljad.
- Möödunud ajad lähevad ajalukku, aga nende raha aruannetesse ei lisata. Tühistatud ajad jäävad välja.
- Üle toodud aegadest klientidele kirju ega meeldetuletusi ei saadeta.
- Failid sisaldavad klientide andmeid. Ära pane neid GitHubi. `.gitignore` jätab välja `.csv`, `.xls`, `.xlsx` ja `.ics` failid.

## Teenused, lisavalikud ja hinnad

- **Seaded → Teenused → Lisa valmis nimekiri** lisab ilusalongi teenused failist `service-list.js`. Kestused on esialgsed hinnangud ja hinnad määrab omanik.
- Teenusel klõpsates saab seda muuta, peita või kustutada. Kustutatud teenuse varasemad broneeringud jäävad aruannetesse alles.
- **Hinnad ja kestused** muudab kogu hinnakirja korraga. Igal teenindajal võib olla oma hinnakiri: vali akna ülaosas inimene või ava tema profiil. Klient näeb nimekirjas „al“ hinda ja spetsialisti juures täpset hinda. Hinnata teenuse juures näeb klient teksti „Hind täpsustamisel“ ja lõpliku hinna saab määrata broneeringu aknas.
- **Lisavalik** (näiteks prantsuse maniküür) pikendab aega ja muudab hinda.

## Puhkused, pausid ja riigipühad

Lehel **Minu profiil** saab töötaja märkida enda puhkuse ja lõunapausi. Omanik saab teha seda kõigi eest, sulgeda kogu ettevõtte valitud päevadeks ning otsustada, kas ettevõte on riigipühadel suletud. Uuel ettevõttel on riigipühade sulgemine sees. Varem loodud ettevõttel tuleb see ise sisse lülitada, sest uuendus ei muuda senist saadavust.

- Puhkus ja suletud päev peatavad kõik klientide uued broneeringud, ka **Lisa aegu tänaseks** erandi.
- Riigipüha ja lõunapaus kehtivad tavagraafikule. **Lisa aegu tänaseks** on teadlik erand ja jääb kehtima.
- Piirangud kehtivad klientidele. Meeskond saab aja ikkagi lisada.
- Olemasolevaid broneeringuid ei tühistata. Rakendus ütleb, mitu kinnitatud aega jääb puhkuse sisse, ja need tuleb kalendris ise lahendada.

Kui omanik eemaldab spetsialistil linnukese **Aktiivne**, logitakse töötaja kohe välja ja ta ei saa enam sisse logida. Taasaktiveerimisel ligipääs taastub.

## Ruumid, maksed ja ladu

- **Ruumid:** lisa ruumid lehel **Seaded → Ruumid** ja vali, kes seal töötab. Töötaja saab oma ruumi valida ka lehel **Minu profiil**. Broneering saab ruumi automaatselt.
- **Üks töötaja päevas:** kui see on ruumil sees, ei saa teine töötaja samale päevale samasse ruumi aega panna. Kui see on väljas, jagatakse ruumi kellaaegade kaupa.
- Teenuse juures saab valida, millised ruumid sellele sobivad, näiteks pediküüritool.
- **Maksed:** kalendris saab broneeringule lisada ettemaksu või kogu summa ja makseviisi. Tulu läheb aruandesse makse registreerimise päeval. Enne makstud broneeringu tühistamist lahenda tagasimakse ja märgi broneering tasumata.
- **Külastus:** nupp **Käis kohal** vähendab ladu teenusele määratud materjalikulu võrra. Oleku tagasivõtmine taastab koguse. Kui laos on arvestuslikult liiga vähe, läheb seis miinusesse ja rakendus palub selle üle kontrollida.
- **Madal laoseis:** omanik näeb menüüs toodete arvu, mille kogus on alla miinimumi. Seadistatud e-posti korral saadetakse ka üks kiri.

## Paroolid ja andmekaitse

- Igaüks saab parooli muuta oma konto lehel. Teised seadmed logitakse välja.
- Omanik saab töötajale või kliendile luua ühekordse lingi, mis kehtib 24 tundi. Seadistatud e-posti korral saab lingi ka ise tellida (kehtib ühe tunni).
- Omaniku parooli taastamine serveri arvutis: `npm run owner-reset -- ettevõtte-tunnus omanik@example.ee`.
- Klient saab oma andmed alla laadida. Omanik saab kliendi isikuandmed kustutada, broneeringud ja maksed jäävad arvestusse nimeta.
- Ettevõtte kontaktid ja andmekaitse lisainfo muudetakse lehel **Seaded → Ettevõte** ja kuvatakse lehel **Andmekaitse**.

## Varundamine

`npm run backup` teeb andmebaasist kontrollitud koopia kausta `backups`. Teise andmebaasi või kausta jaoks kasuta muutujaid `AJORA_DB` ja `AJORA_BACKUP_DIR`. Koopia sisaldab klientide andmeid, seega ei tohi see GitHubi sattuda.

## Kuupäevad ja broneeringute e-kirjad

Kuupäev kuvatakse ja sisestatakse kujul **PP.KK.AAAA** (nt 14.12.2026). Kuupäevavalikud ning nädala- ja kuuvaated algavad esmaspäevaga. Andmebaasi ja API kuupäevad jäävad vormingusse `AAAA-KK-PP`.

Enne päriskasutust määra **Seaded → Ettevõte → Kontakt** ning iga spetsialisti puhul **Seaded → Meeskond → inimese leht → Teavitused**. Kliendile saadetakse teenuse, spetsialisti, aja ja külastusaadressiga kinnitus. Kliendi nimi, teenus ja aeg saadetakse ainult broneeringuga seotud spetsialisti teavitusaadressile. Teised spetsialistid ja omanik ei saa automaatset koopiat; omanik näeb ettevõtte broneeringuid halduskalendris. Kui valitud spetsialisti teavitusaadress puudub, ei saadeta teadet teisele aadressile. Kui teenindaja lisab kliendi e-posti aadressita, ei saa sellele kliendile kinnitust ega meeldetuletust saata.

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
| `service-list.js` | Ilusalongi teenuste valmis nimekiri |
| `public/drag.js` | Aja lohistamine kalendris |
| `holidays.js` | Eesti riigipühade arvutamine |
| `runtime-config.js` | Keskkonnarežiimid, andmebaasitee ja e-kirjade lubamine |
| `tools/` | Varundamine ja omaniku parooli taastamine |
| `PAIGALDAMINE.md` | Mida teha enne päris klientide lisamist |
| `test/` | Broneerimise, puhkuste, ligipääsu ja ajareeglite testid |
| `public/app.js` | Menüü ja lehtede valik |
| `public/core.js` | Ühised vormid, aknad ja päringud |
| `public/booking.js`, `time-picker.js` | Kliendi broneerimine ja vaba aja valik |
| `public/calendar.js` | Leht Täna, kalender ja broneeringu aken |
| `public/clients.js` | Kliendid, püsikliendid ja sünnipäevad |
| `public/import.js`, `table-file.js` | Andmete ületoomine ja failide lugemine |
| `public/settings.js`, `business.js`, `account.js` | Seaded, ladu, aruanded ja kontod |
| `public/style.css` | Kujundus ja värviteemad. Kiri on DM Sans (litsents SIL OFL 1.1) |
| `logi.md` | Projekti arenduslogi |

## Versiooni ulatus

Teadlikult on tegemata veebimaksed (vajavad ettevõtte lepingut makseteenuse pakkujaga), SMS-id ja platvormiülene administraator. Enne päris klientide lisamist läbi [PAIGALDAMINE.md](PAIGALDAMINE.md).
