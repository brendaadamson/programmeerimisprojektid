# AJORA

Eestikeelne veebirakendus teenusepakkujatele. Klient saab valida teenuse ja spetsialisti, broneerida aja ning oma broneeringuid muuta. Ettevõte saab hallata meeskonda, teenuseid, töögraafikuid, broneeringuid, kliendiajalugu ja ladu.

## Käivita Macis

1. Paki ZIP lahti ja ava kaust AJORA VS Code'is.
2. Ava VS Code'is **Terminal → New Terminal**.
3. Käivita järgmine käsk. Vajalik on Node.js 24 või uuem.

   ```bash
   AJORA_DEMO=1 npm start
   ```

4. Ava brauseris [http://127.0.0.1:3000](http://127.0.0.1:3000).

Windows PowerShellis käivita `$env:AJORA_DEMO = "1"`, seejärel `npm start`. Rakendus loob käivitamisel faili `ajora.sqlite`. Sõltuvuste paigaldamist pole vaja.

## Proovi Stuudio B näidist

- Omaniku konto on `demo@ajora.test` ja parool on `Ajora-demo-2026`.
- Kliendina proovi eraldi kontot. Vali **Konto → Loo kliendikonto**, seejärel teenus, spetsialist, tulevane tööpäev ja vaba kellaaeg.
- Omanik näeb broneeringut kalendris. Omaniku ja kliendi korraga proovimiseks kasuta teise konto jaoks privaatakent.
- Töötaja konto saad luua omaniku vaates. Töötaja näeb oma spetsialistiprofiili broneeringuid ja saab nende makseolekut muuta.
- Stuudio B töögraafikud ja hinnad on näidisandmed.

## Loo enda ettevõte

Käivita rakendus tühja andmebaasiga käsuga `npm start`, ava avaleht ning vali **Lisa ettevõte**. Lisa omaniku vaates teenus ja spetsialist, seo need omavahel ning määra tööaeg. Kliendile mõeldud lehe aadress sisaldab ettevõtte tunnust, näiteks `/?company=stuudio-b#book`.

Kuvatud vabad ajad põhinevad spetsialisti nädalagraafikul, teenuse kestusel ja kinnitatud broneeringutel. Korduvbroneeringu kõik ajad peavad olema saadaval. Lao liikumised hõlmavad oste, müüki, käsitsi sisestatud teenusekulu ja inventuuri. Aruanne summeerib tasutuks märgitud broneeringud, tootemüügi, laoostud ja sisestatud kulud.

## Broneeringute e-kirjad

Teenindaja saab kalendris lisada kliendi ilma sisselogimiskontota. E-posti aadress on sellel kliendikaardil valikuline ja seda kasutatakse broneeringu teavitusteks.

Saatmiseks seadista [Resendis saatjadomeen](https://resend.com/docs/dashboard/domains/introduction) ning anna AJORA serverile keskkonnamuutujad `AJORA_RESEND_KEY` ja `AJORA_EMAIL_FROM`. Server saadab kinnituse uue broneeringu järel ning meeldetuletuse eelmisel päeval visiidi kellaajal. Kui broneerid pärast meeldetuletuse aega, saadetakse ainult kinnitus. AJORA server peab automaatseks saatmiseks töötama.

## Failid

| Fail | Otstarve |
| --- | --- |
| `server.js` | HTTP-server, kontoõigused, ärireeglid ja andmebaasipäringud |
| `schema.sql` | SQLite'i tabelid ja broneeringute indeks |
| `public/` | Eestikeelne brauseriliides |
| `logi.md` | Esimese versiooni töölogi |

## Versiooni ulatus

Maksed registreeritakse käsitsi. Maksevärav, SMS-i saatmine, ruumide saadavus, platvormiülene administraator ja automaatne teenusepõhine laokulu on edasised arendused. Rakendus on ette nähtud kohalikuks käivitamiseks. Avaliku pilootkasutuse jaoks tuleb määrata majutus, turvaline ühendus, varundus ja kontode taastamise kord. Kasuta näidisrežiimi testandmetega.
