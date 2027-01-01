# Sido Allekirjoitus (`allekirjoitus.sido.fi`)

Moderni suomenkielinen PDF-allekirjoituspalvelu kahdella käyttötavalla:

1. **Allekirjoita ja lataa (pikakirjoitus)**
   - Lataa PDF, piirrä / kirjoita / liitä allekirjoitus, lisää päivämäärä tai teksti ja lataa valmis PDF heti.
   - Käsittely tapahtuu **100 % selaimessasi**, eikä tiedosto lähde laitteeltasi.

2. **Lähetä allekirjoitettavaksi (kahden osapuolen allekirjoitus)**
   - Lataa PDF ja anna lähettäjän sekä vastaanottajan nimet ja sähköpostiosoitteet.
   - Voit allekirjoittaa oman osuutesi heti tai vasta vastaanottajan jälkeen.
   - Voit merkitä vastaanottajalle allekirjoituskohdat valmiiksi PDF:n päälle (tai antaa hänen lisätä allekirjoituksen vapaasti).
   - Vastaanottaja saa henkilökohtaisen linkin sähköpostiin, näkee asiakirjan, piirtää / kirjoittaa / liittää allekirjoituksen ja vahvistaa.
   - Kun **molemmat osapuolet** ovat allekirjoittaneet:
     - järjestelmä upottaa kaikki allekirjoitukset PDF:ään,
     - liittää loppuun **Sähköisen allekirjoitustodistuksen** (aikaleimat, SHA-256-tarkistesummat, sähköpostit, menetelmät),
     - lähettää valmiin PDF-tiedoston **molempien osapuolten sähköpostiin** liitteenä ja latauslinkkinä.

---

## Teknologia

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `pdfjs-dist`, `pdf-lib`
- **Backend:** Node.js (22+), Express 5, `node:sqlite`, `pdf-lib`, `nodemailer`, `helmet`, `express-rate-limit`, `zod`
- **Ei ulkoista tietokantaa:** SQLite + PDF-tiedostot tallentuvat `DATA_DIR`-kansioon (`./data` tai Docker volume `/data`).

---

## Paikallinen käynnistys (kehitys)

1. Asenna riippuvuudet:
   ```bash
   npm install
   ```
2. Kopioi ympäristöasetukset (valinnainen kehityksessä):
   ```bash
   cp .env.example .env
   ```
   > Jos `SMTP_HOST` on tyhjä, sovellus toimii kehitystilassa: se ei lähetä oikeaa sähköpostia vaan näyttää suoraan kopioitavat allekirjoitus- ja seurantalinkit ruudulla, jotta koko kahden osapuolen prosessi on heti testattavissa.
3. Käynnistä sekä API (portti `3001`) että käyttöliittymä (portti `5173`):
   ```bash
   npm run dev
   ```
4. Avaa selaimessa: `http://localhost:5173`

---

## Julkaisu osoitteeseen `allekirjoitus.sido.fi`

### 1. DNS-asetus
Lisää domainisi DNS-hallintaan (`sido.fi`) **A-tietue**:
- **Nimi / Host:** `allekirjoitus`
- **Arvo / IP:** palvelimesi julkinen IP-osoite

### 2. `.env`-tiedosto ja sähköpostin lähetys (SMTP)
Kopioi `.env.example` → `.env` ja täytä SMTP-tiedot (esim. Brevo, Resend SMTP, Microsoft 365, Google Workspace tai oma sähköpostipalvelin):

```env
NODE_ENV=production
PORT=3001
PUBLIC_URL=https://allekirjoitus.sido.fi
TRUST_PROXY=true
DATA_DIR=/data
MAX_PDF_MB=25
DOC_RETENTION_DAYS=30

SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=kayttaja@sido.fi
SMTP_PASS=salasana_tai_sovellussalasana
SMTP_FROM="Sido Allekirjoitus <noreply@sido.fi>"
```

### 3. Käynnistys Dockerilla (suositeltu)
```bash
docker compose up -d --build
```
Tarkista tila:
```bash
curl http://127.0.0.1:3001/api/health
```

### 4. HTTPS (Caddy tai Nginx)
Käytä valmiita mallitiedostoja:
- `deploy/Caddyfile.example` (automaattinen Let's Encrypt HTTPS yhdellä tiedostolla)
- `deploy/nginx.allekirjoitus.sido.fi.conf.example` (Nginx + Certbot)

---

## Tietoturva & tietosuoja

- Allekirjoitus- ja seurantalinkit käyttävät satunnaisia 256-bittisiä tunnisteita.
- API- ja asiakirjareitit asettavat `X-Robots-Tag: noindex, nofollow`.
- Ladatut tiedostot tarkistetaan `%PDF-`-tunnisteella ja `pdf-lib`-jäsennysvaiheessa.
- Alkuperäisen ja valmiin PDF:n **SHA-256**-tarkistesummat tallennetaan ja merkitään todistussivulle.
- Lähettäjä voi poistaa asiakirjan ja tiedostot palvelimelta pysyvästi milloin tahansa (**Poista pysyvästi**).
- Vanhentuneet asiakirjat siivotaan automaattisesti taustalla.

> **Huom:** Palvelu tuottaa kevyen sähköisen allekirjoituksen (SES), joka sopii erinomaisesti arjen sopimuksiin ja asiakirjoihin. Jos tarvitset vahvan tunnistautumisen (FTN / pankkitunnukset) tai eIDAS QES -allekirjoituksen, se vaatii erillisen tunnistautumispalveluntarjoajan.
