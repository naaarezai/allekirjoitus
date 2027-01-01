# Sido Allekirjoitus (`allekirjoitus.sido.fi`)

Moderni, suomenkielinen PDF-allekirjoituspalvelu, jossa voit joko **allekirjoittaa PDF:n heti ja ladata sen laitteellesi** tai **lähettää kutsun toiselle osapuolelle sähköpostilla** niin, että kun molemmat ovat allekirjoittaneet, valmis PDF todistuksineen lähetetään automaattisesti molemmille.

- **Tuotanto-osoite:** https://allekirjoitus.sido.fi
- **Terveystarkistus:** https://allekirjoitus.sido.fi/api/health
- **GitHub-repositorio:** https://github.com/naaarezai/allekirjoitus

---

## Ominaisuudet

### 1. Allekirjoita ja lataa (`/allekirjoita`)
- Lataa PDF-tiedosto vetämällä ja pudottamalla tai tiedostovalitsimesta.
- **100 % selaimessa:** tiedostoa ei lähetetä palvelimelle ollenkaan (`pdfjs-dist` + `pdf-lib`).
- Lisää allekirjoitus kolmella tavalla:
  - **Piirrä** sormella tai hiirellä (sulava käyränpehmennys, väri ja kynän paksuus).
  - **Kirjoita** nimi käsialafontilla (*Caveat*, *Dancing Script*, *Great Vibes*).
  - **Liitä kuva** (PNG/JPG) automaattisella valkoisen taustan poistolla.
- Lisää myös **nimikirjaimet**, **päivämäärä** ja **teksti / nimi**, raahaa oikeaan kohtaan, muuta kokoa ja lataa valmis PDF heti.

### 2. Lähetä allekirjoitettavaksi kahden osapuolen välillä (`/laheta`)
- Lataa PDF ja täytä asiakirjan nimi, valinnainen viesti sekä molempien osapuolten nimet ja sähköpostiosoitteet.
- Lähettäjä voi **allekirjoittaa oman osuutensa heti** tai vasta vastaanottajan jälkeen.
- PDF:n päälle voi merkitä **vastaanottajan allekirjoitus-, päivämäärä- ja tekstikentät** valmiiksi (vastaanottaja voi myös lisätä omia kenttiä vapaasti).
- Molemmat saavat henkilökohtaiset, arvaamattomat 256-bittiset linkit:
  - `/sign/:token` — allekirjoitusnäkymä (sisältää myös **Hylkää asiakirja** -toiminnon perustelulla).
  - `/status/:manageToken` — lähettäjän seurantasivu (tila, tapahtumaloki, muistutusviesti, linkkien kopiointi, valmiin PDF:n lataus, GDPR **Poista pysyvästi**).
- **Kun molemmat osapuolet ovat allekirjoittaneet:**
  1. Palvelin upottaa kaikki allekirjoitukset, päivämäärät ja tekstit alkuperäiseen PDF:ään.
  2. Loppuun liitetään automaattisesti **Sähköinen allekirjoitustodistus** (asiakirjan nimi, alkuperäinen SHA-256-tarkistesumma, molempien nimet, sähköpostit, aikaleimat Suomen ajassa, allekirjoitustapa, IP-osoite ja allekirjoituksen pienoiskuva).
  3. Valmis PDF lähetetään liitteenä ja latauslinkkinä **molempien osapuolten sähköpostiin**.

---

## Käytetyt teknologiat ja palvelut

| Osa-alue | Teknologia / Palvelu | Rooli |
|---|---|---|
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, `lucide-react` | Nopea, responsiivinen suomenkielinen käyttöliittymä (työpöytä + mobiili) |
| **PDF-käsittely** | `pdfjs-dist` + `pdf-lib` | Terävä PDF-renderöinti offscreen-kanvaasille ja allekirjoitusten/todistussivun upotus |
| **Backend** | Node.js (22+), Express 5, TypeScript, `zod`, `multer` 2.x | REST API, syötteiden ja PDF-tiedostojen validointi, SPA-jakelu |
| **Tietokanta** | `node:sqlite` (`DatabaseSync`, WAL) | Kevyt sisäänrakennettu SQLite (asiakirjat, allekirjoittajat, kentät, tapahtumaloki) |
| **Sähköposti** | **Resend HTTPS API** (ensisijainen), **Brevo HTTPS API**, **Nodemailer SMTP** | Kutsut, muistutukset, hylkäysilmoitukset ja valmiit PDF-liitteet molemmille |
| **Tietoturva** | `helmet`, `express-rate-limit`, SHA-256, `X-Robots-Tag: noindex, nofollow` | CSP-suojaus, pyyntörajoitukset, tiedostojen eheys ja indeksoinnin esto |
| **Hosting (0 €/kk)** | **Render Free** (Frankfurt, EU Central, Docker) | Automaattinen julkaisu suoraan GitHubin `main`-haarasta |
| **Domain & DNS** | **Cloudflare DNS** (`sido.fi`) | `allekirjoitus.sido.fi` + ilmainen HTTPS/TLS (Let's Encrypt) + Resend DKIM/SPF |
| **Fontit** | Google Fonts (*Inter*, *Plus Jakarta Sans*, *Caveat*, *Dancing Script*, *Great Vibes*) | Selkeä UI-typografia ja aidot käsialafontit |

---

## Näin palvelu on rakennettu (arkkitehtuuri & hakemistorakenne)

```text
allekirjoitus/
├── Dockerfile                # Monivaiheinen tuotanto-image (node:22-alpine)
├── docker-compose.yml        # Valmis Docker-ajotapa pysyvällä /data-taltiolla (VPS)
├── .env.example              # Malli kaikista ympäristömuuttujista
├── deploy/
│   ├── Caddyfile.example                        # Automaattinen HTTPS omalle palvelimelle
│   └── nginx.allekirjoitus.sido.fi.conf.example # Nginx + Certbot -malliasetus
├── public/
│   └── favicon.svg
├── server/                   # Express 5 + TypeScript -backend
│   ├── index.ts              # Palvelimen käynnistys, Helmet/CSP, SPA fallback, siivousajo
│   ├── config.ts             # Ympäristömuuttujien validointi (Zod) & sähköpostitarjoajan valinta
│   ├── db.ts                 # SQLite-skeema (documents, signers, fields, events) ja kyselyt
│   ├── pdfService.ts         # PDF-tarkistus (%PDF-), UTF-8-tiedostonimet, upotus & todistussivu
│   ├── emailService.ts       # Resend API, Brevo API ja SMTP + suomenkieliset HTML-viestipohjat
│   ├── routes.ts             # Kaikki REST-reitit (/api/health, /documents, /sign, /manage)
│   └── types.ts              # Backendin tyypit
└── src/                      # React 19 + TypeScript -frontend
    ├── App.tsx               # Kevyt selainreititys (/, /allekirjoita, /laheta, /sign/:t, /status/:t)
    ├── index.css             # Tailwind v4 -tyylit ja fonttiluokat
    ├── types.ts              # Frontendin tyypit
    ├── lib/
    │   ├── api.ts            # Backend-kutsut
    │   ├── pdfUtils.ts       # pdfjs-dist offscreen-renderöinti & paikallinen allekirjoitus
    │   ├── signatureUtils.ts # Käsialafonttien PNG-piirto, rajaus & taustan poisto
    │   └── localDocs.ts      # Selaimen oma paikallinen historia (localStorage)
    ├── components/
    │   ├── Header.tsx        # Yläpalkki ja Sido Allekirjoitus -logo
    │   ├── Footer.tsx        # Alatunniste ja tietosuojamaininta
    │   ├── Dropzone.tsx      # PDF-tiedoston pudotusalue
    │   ├── SignatureModal.tsx# Piirrä / Kirjoita / Liitä kuva -ikkuna
    │   ├── PdfWorkspace.tsx  # Monisivuinen PDF-katselu + siirrettävät/skaalattavat kentät
    │   └── StatusBadge.tsx   # Tilamerkinnät suomeksi
    └── pages/
        ├── HomePage.tsx      # Etusivu + pikavalinnat + omat viimeisimmät lähetykset
        ├── SoloSignPage.tsx  # Allekirjoita ja lataa (100 % selaimessa)
        ├── CreateInvitePage.tsx # 3-vaiheinen kutsun luonti
        ├── SignPage.tsx      # Vastaanottajan (tai jälkiallekirjoittajan) allekirjoitusnäkymä
        └── ManagePage.tsx    # Seurantasivu, muistutus, lataus ja pysyvä poisto
```

### Tärkeitä teknisiä ratkaisuja & korjauksia
- **Normalisoidut koordinaatit (`0..1`):** kaikki allekirjoitus-, päivämäärä- ja tekstikentät tallennetaan suhteellisina sivukoordinaatteina, joten ne osuvat samaan kohtaan sekä työpöydällä, puhelimella että lopullisessa PDF:ssä.
- **Atominen offscreen-PDF-renderöinti:** jokainen sivu piirretään `pdfjs-dist`:llä erilliseen offscreen-kanvaasiin ja keskeytetyt piirtotehtävät peruutetaan — näin nopea zoomaus tai koonmuutos ei koskaan käännä PDF-sivua ylösalaisin.
- **Suomenkielisten ääkkösten (`ä`, `ö`, `å`) täysi tuki:** multipart-latauksen tiedostonimien UTF-8-purku (`decodeMultipartFilename`) ja RFC 6266 -yhteensopiva `Content-Disposition`-otsake estävät `MÃ¤kinen`-tyyppiset merkistövirheet sekä latauksessa että todistussivulla.
- **Käsialafonttien varma lataus:** `renderTypedSignature` odottaa `document.fonts.ready` ennen PNG:n piirtämistä.
- **HTTPS-sähköposti-API Render Free -tasolle:** Renderin ilmainen taso estää lähtevät SMTP-portit `465` ja `587`, joten sovellus lähettää viestit ensisijaisesti **Resendin** tai **Brevon** HTTPS-API:n kautta (portti `443`) PDF-liitteineen.

---

## Tuotantoasetukset (käytössä oleva kokoonpano)

1. **Hosting (Render):**
   - Palvelu: `sido-allekirjoitus` · Alue: **Frankfurt (EU Central)** · Tila: **Free (`0 €/kk`)**
   - Automaattinen julkaisu: GitHub `naaarezai/allekirjoitus`, haara `main`, `Dockerfile`
   - Oma domain: `https://allekirjoitus.sido.fi` (`Verified` + automaattinen HTTPS-sertifikaatti)
2. **Sähköposti (Resend):**
   - Domain `sido.fi` vahvistettu alueella **Ireland (`eu-west-1`)**
   - Cloudflaren DNS-tietueet: `resend._domainkey` (`TXT`), `rsend` (`CNAME`, DNS only), `send` (`CNAME`, DNS only) *(+ suositeltu `_dmarc` `TXT` = `v=DMARC1; p=none;`)*
   - Lähettäjäosoite: `Sido Allekirjoitus <noreply@sido.fi>`
3. **Huomio Renderin ilmaisesta tasosta:**
   - Palvelu nukahtaa n. 15 min käyttämättömyyden jälkeen (ensimmäinen lataus kestää ~50 s).
   - Ilmaistasolla `/data`-levy ei ole pysyvä (uudelleenkäynnistys tai uusi julkaisu tyhjentää keskeneräiset asiakirjat). Jos haluat myöhemmin täysin pysyvän tallennuksen, vaihtoehdot ovat:
     - oma edullinen EU-VPS + `docker compose up -d --build` (käyttäen tämän repon `Dockerfile`-, `docker-compose.yml`- ja `deploy/`-tiedostoja), tai
     - Oracle Cloud Always Free VPS, tai
     - ulkoinen tietokanta ja PDF-tallennus (esim. Supabase / Firebase).

---

## Ympäristömuuttujat

| Muuttuja | Oletus | Kuvaus |
|---|---|---|
| `NODE_ENV` | `development` | Tuotannossa `production` |
| `PORT` | `3001` | Palvelimen portti |
| `PUBLIC_URL` | `http://localhost:5173` | Julkinen perusosoite linkeille (tuotannossa `https://allekirjoitus.sido.fi`) |
| `TRUST_PROXY` | `false` | Tuotannossa reverse proxyn / Renderin takana `true` |
| `DATA_DIR` | `./data` | SQLite-tietokannan ja PDF-tiedostojen tallennuskansio |
| `MAX_PDF_MB` | `25` | PDF-tiedoston enimmäiskoko megatavuina |
| `DOC_RETENTION_DAYS` | `30` | Oletusvoimassaoloaika päivinä |
| `RESEND_API_KEY` | — | **Suositeltu Renderissä:** Resend HTTPS API -avain (`re_...`) |
| `BREVO_API_KEY` | — | Vaihtoehtoinen Brevo HTTPS API -avain (300 viestiä/pv) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | — | Vaihtoehtoinen SMTP-palvelin (VPS / oma palvelin, portti 587/465) |
| `SMTP_FROM` | `Sido Allekirjoitus <noreply@sido.fi>` | Lähettäjän nimi ja osoite |
| `SMTP_REPLY_TO` | — | Valinnainen vastausosoite |

> Älä koskaan tallenna `.env`-tiedostoa tai API-avaimia GitHubiin (`.gitignore` suojaa `.env`- ja `data/`-kansiot).

---

## Paikallinen kehitys ja komennot

```bash
# Asenna riippuvuudet
npm install

# Kopioi malliasetukset (valinnainen kehityksessä – ilman sähköpostiavainta linkit näkyvät ruudulla)
cp .env.example .env

# Käynnistä kehitystila (API :3001 + Vite :5173)
npm run dev

# Tyyppitarkistus (frontend + backend)
npm run typecheck

# Tuotantokäännös (dist/ + dist-server/)
npm run build

# Käynnistä käännetty tuotantopalvelin
npm start
```

Windows PowerShellissä käytä tarvittaessa `npm.cmd`-komentoa.

---

## Julkaisu omalle palvelimelle (Docker)

```bash
cp .env.example .env
# Täytä .env-tiedostoon PUBLIC_URL=https://allekirjoitus.sido.fi sekä RESEND_API_KEY tai SMTP-tiedot
docker compose up -d --build
```

HTTPS-proxy-mallit löytyvät kansiosta `deploy/` ([Caddyfile.example](deploy/Caddyfile.example) ja [nginx.allekirjoitus.sido.fi.conf.example](deploy/nginx.allekirjoitus.sido.fi.conf.example)).

---

## Tietoturva, tietosuoja & oikeudellinen huomio

- Kaikki allekirjoitus- ja seurantalinkit käyttävät satunnaisia 256-bittisiä tunnisteita (`crypto.randomBytes(32)`).
- Ladatut tiedostot tarkistetaan `%PDF-`-tunnisteella ja jäsennetään `pdf-lib`:llä (salasanasuojatut ja vale-PDF:t hylätään).
- Alkuperäisen ja valmiin PDF:n **SHA-256**-tarkistesummat tallennetaan ja merkitään todistussivulle.
- API- ja asiakirjareitit lähettävät `X-Robots-Tag: noindex, nofollow` ja `Cache-Control: no-store`.
- Lähettäjä voi poistaa asiakirjan ja PDF-tiedostot pysyvästi milloin tahansa (**Poista pysyvästi**); vanhentuneet asiakirjat siivotaan automaattisesti taustalla.
- **Sähköisen allekirjoituksen taso:** palvelu tuottaa kevyen sähköisen allekirjoituksen (**SES**), joka sopii arjen sopimuksiin ja asiakirjoihin. Vahva tunnistautuminen (esim. FTN / pankkitunnukset, eIDAS **QES**) edellyttää erillisen tunnistautumispalveluntarjoajan.

---

## Tehty testaus

- `npm run typecheck` ja `npm run build` läpi ilman virheitä.
- End-to-end **Playwright/Chromium** -selaintestit (työpöytä `1440×900` ja mobiili `390×844`): `0` konsolivirhettä, `0` epäonnistunutta HTTP-pyyntöä, ei sivuttaista vieritystä mobiilissa.
- Visuaalisesti tarkistetut oikeat PDF-tulosteet (piirretty allekirjoitus + sininen *Dancing Script* -allekirjoitus + `Sähköinen allekirjoitustodistus` + suomenkieliset ääkköset).
- Backend-reunaehtotestit: vale-PDF (`400`), puuttuva allekirjoitus (`400`), puuttuva suostumus (`400`), tupla-allekirjoitus (`409`), hylkäys ja allekirjoitusyritys sen jälkeen (`409`), muistutuksen 60 s esto (`429`), virheelliset tokenit ja path traversal (`404`).
- Tuotantotesti vahvistettu osoitteessa `https://allekirjoitus.sido.fi` Resendin kautta (`smtpConfigured: true`, `emailProvider: "resend"`).
