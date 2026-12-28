# AJORA kasutuselevõtt päris ettevõttes

See on kontrollnimekiri. Serverit ja e-kirjade saatmist pole veel päriselt seadistatud ega proovitud.

## 1. Mida on vaja

- Oma server või majutus, kus töötab Node.js 24 ja kus failid säilivad taaskäivitusel. Ära kasuta kooli serverit.
- Domeen (nt `broneering.sinuettevote.ee`) ja HTTPS. HTTPS-i tagab veebiserver, mis suunab päringud AJORAle.
- Resendi konto ja kinnitatud saatjadomeen, kui soovid e-kirju.
- Varukoopiate koht väljaspool serverit.

## 2. Andmebaasi loomine

Alusta tühja andmebaasiga. Ära kasuta demo ega koolitöö andmebaasi.

1. Loo andmebaas ja ettevõte oma arvutis: `AJORA_DB=/täielik/tee/ettevote.sqlite npm start`.
2. Ava leht, vali **Konto → Lisa ettevõte** ning kasuta tugevat parooli.
3. Lisa teenused, töötajad, tööajad ja kontaktid. Peata server ja vii fail serverisse kaitstud kausta.

## 3. Serveri seaded

| Muutuja | Väärtus |
| --- | --- |
| `AJORA_ENV` | `production` |
| `AJORA_DB` | andmebaasi täielik tee |
| `AJORA_SECURE` | `1` |
| `AJORA_PUBLIC_URL` | avalik aadress, nt `https://broneering.sinuettevote.ee` |
| `AJORA_TRUST_PROXY` | `1` ainult siis, kui AJORA on veebiserveri taga ega ole otse internetist kättesaadav |
| `AJORA_RESEND_KEY`, `AJORA_EMAIL_FROM` | e-kirjade saatmiseks |
| `AJORA_OPEN_SIGNUP` | jäta määramata, siis ei saa võõrad sinu serverisse ettevõtteid lisada |

Hoia võtmed serveri seadetes, mitte koodis ega GitHubis.

## 4. Enne avamist

- [ ] Proovibroneering, muutmine ja tühistamine töötavad telefonis ja arvutis.
- [ ] Kinnitus, meeldetuletus ja tühistamise kiri jõuavad kohale.
- [ ] `npm run backup` käib iga päev automaatselt ja koopia viiakse serverist välja.
- [ ] Oled ühe korra koopiast taastamist proovinud.
- [ ] Andmekaitse lisainfo on täidetud: kes andmete eest vastutab, miks ja kui kaua neid hoitakse. Vajadusel küsi nõu andmekaitse spetsialistilt.
- [ ] Raamatupidajaga on kokku lepitud, kuidas makseid ametlikult arvestatakse. AJORA ei ole raamatupidamis- ega kassasüsteem.

## 5. Uuendamine

Tee varukoopia, peata AJORA, paigalda uus kood ja käivita üks kord muutujaga `AJORA_MIGRATE=1`. Kontrolli broneeringuid ja eemalda muutuja.
