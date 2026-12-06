# Still Good

Mobilioji programa, padedanti nuspręsti, ką pagaminti iš namuose turimų produktų. Pirmiausia ji siūlo receptus, sunaudojančius greičiausiai gendančius produktus. Kursinio darbo III dalis: keliems klientams (namų ūkiams) skirta sistema – Expo programėlė, REST API ir PostgreSQL duomenų bazė konteineriuose.

- Architektūros dokumentas: [ARCHITEKTURA.md](ARCHITEKTURA.md)
- I etapo projektavimo dokumentas: [1-etapo-projektavimo-dokumentas.md](1-etapo-projektavimo-dokumentas.md)

## Reikalingi įrankiai

| Įrankis | Versija |
|---|---|
| Docker Desktop (Docker Compose v2) | išbandyta su Docker 29.8, Compose 5.5 |
| Node.js | `^22.13` (to reikalauja Expo SDK 58); veikia ir su 20.20, tik Expo rodo įspėjimą |
| npm | išbandyta su 11.8 |
| Android emuliatorius (Android SDK) arba telefonas su **Expo Go** (SDK 58); naršyklė (Chrome, Edge) | emuliatorius: Android 15 (API 35) |
| Google Gemini API raktas (tik čekių nuskaitymui, nemokamas) | sukuriamas https://aistudio.google.com/apikey |

Pagrindinės bibliotekos (tikslios versijos – `package.json`, `server/package.json` ir jų `package-lock.json`): Expo SDK 58, React Native 0.88, React 19.3, `expo-image-picker` 58, Jest 30 su `jest-expo`; serveryje – Node 22, Express 5, `pg` 8, `jsonwebtoken` 9, PostgreSQL 17.

## Paruošimas (vieną kartą)

```bash
cp .env.example .env
npm install
```

Faile `.env` pakeiskite `POSTGRES_PASSWORD` ir `JWT_SECRET` į atsitiktines reikšmes. Čekių nuskaitymui įrašykite `GEMINI_API_KEY` (be jo viskas veikia, tik čekio nuskaitymas grąžina pranešimą „Čekių nuskaitymas šiuo metu neveikia. Pridėkite produktus ranka.“).

Konfigūracija perduodama **aplinkos kintamaisiais**: `docker-compose.yml` juos paima iš `.env` ir perduoda konteineriams (`api` gauna `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `TZ`, `PORT`; `db` – `POSTGRES_PASSWORD`). Trūkstant privalomo kintamojo, `docker compose` nepasileidžia ir parašo, ko trūksta. Programėlė serverio adresą gauna iš `EXPO_PUBLIC_API_URL`.

## Paleidimas

Sistema (API + duomenų bazė) paleidžiama **viena komanda**:

```bash
docker compose up --build
```

API veikia adresu http://localhost:3000 (`/health` grąžina `{"ok":true}`). Pirmą kartą sukuriamos lentelės ir pavyzdiniai duomenys.

Programėlė naršyklėje (kitame terminale):

```bash
npm run web
```

Atsidaro http://localhost:8081. Android emuliatoriuje arba telefone – žr. žemiau.

### Android emuliatoriuje

Reikia Android SDK su emuliatoriumi ir virtualaus įrenginio, pavadinto **`still-good`**. Išbandyta: Android 15 (API 35, `google_apis`, x86_64, Pixel 7), Windows Hypervisor Platform spartinimas. Paruošimas vieną kartą (Android Studio arba komandinės eilutės įrankiai, SDK aplanke `%USERPROFILE%\Android\Sdk`):

```bash
sdkmanager "platform-tools" "emulator" "platforms;android-35" "system-images;android-35;google_apis;x86_64"
avdmanager create avd -n still-good -k "system-images;android-35;google_apis;x86_64" -d pixel_7
```

Paleidimas (Windows) – viena komanda:

```bash
npm run android
```

Ji (`scripts/android.cmd`) paleidžia `docker compose up -d`, emuliatorių `still-good` (jei jis dar neveikia), palaukia, kol jis užsikraus, ir atveria programėlę Expo Go. Android SDK ieškomas `ANDROID_HOME` kintamajame, o jei jo nėra – `%USERPROFILE%\Android\Sdk`. Kitose sistemose: `docker compose up -d`, `emulator -avd still-good`, `npx expo start --android`. Expo CLI pati įdiegia tinkamą Expo Go versiją emuliatoriuje. API adreso nurodyti nereikia: emuliatorius kompiuterį pasiekia adresu `10.0.2.2`, todėl programėlė jį naudoja automatiškai (`src/api.js`). Čekio nuotrauką į emuliatorių galima įkelti nutempus `receipts/04.jpg` ant emuliatoriaus lango arba `adb push receipts/04.jpg /sdcard/Download/`; programėlėje „Nuskaityti čekį“ → „Iš galerijos“.

### Telefone

`.env` faile nurodykite kompiuterio adresą vietiniame tinkle, pvz., `EXPO_PUBLIC_API_URL=http://192.168.1.10:3000`, paleiskite `npm start` ir nuskenuokite QR kodą Expo Go programėle. Telefonas ir kompiuteris turi būti tame pačiame Wi-Fi tinkle; Windows ugniasienė turi leisti jungtis prie 3000 prievado.

Duomenis į pradinę būseną grąžina `docker compose down -v` (ištrina duomenų bazės tomą) ir vėl `docker compose up --build`.

## Naudotojai ir klientai

Klientas yra **namų ūkis**. Pirmą kartą paleidus sukuriami du namų ūkiai ir trys naudotojai (`src/data/households.js`). Demonstracinių naudotojų slaptažodis – vardas ir 123 (pvz., `dominyk123`). Prisijungimo lange slaptažodį galima parodyti mygtuku „Rodyti“.

| Naudotojas | Slaptažodis | Namų ūkis | Rolė | Pavyzdiniai produktai |
|---|---|---|---|---|
| `dominyk` | `dominyk123` | Dominyk namai | savininkas (`owner`) | kiaušiniai 3 vnt. (galioja 1 d.), sūris 200 g (3 d.), pienas 1000 ml, miltai 1000 g, sviestas 200 g, bulvės 1000 g |
| `jonas` | `jonas123` | Dominyk namai | narys (`member`) | tie patys |
| `ferdinando` | `ferdinando123` | Ferdinando namai | savininkas (`owner`) | malta mėsa 500 g (2 d.), pomidorai (4 d.), makaronai 500 g, svogūnai |

Namų ūkio nustatymas **„Rodyti receptus“** (skirtukas „Receptai“): „Turiu viską“, „Trūksta iki 1“ arba „Trūksta iki 2“ (numatyta) – kiek trūkstamų produktų gali turėti siūlomas receptas (serveryje `maxMissing` = 0, 1 arba 2). Jį keisti gali tik savininkas.

## Testai

Pagrindinio modulio testai (be serverio):

```bash
npm test
```

Laukiamas rezultatas: **4 rinkiniai, 33 testai, visi sėkmingi.**

Serverio testai (veikiant `docker compose up`; jie naudoja atskirą duomenų bazę `stillgood_test`):

```bash
docker compose run --rm api npm test
```

Laukiamas rezultatas: **9 testai, visi sėkmingi** (`# pass 9`).

| Failas | Ką tikrina |
|---|---|
| `src/core/rank.test.js` | Pagrindinis modulis: receptų atranka ir rikiavimas (visi I etapo 3 skyriaus scenarijai ir 7 taisyklės) ir namų ūkio nustatymas `maxMissing` |
| `src/core/products.test.js` | Produkto įtraukimo taisyklės ir klaidų pranešimai (produkto nėra sąraše, netinkamas kiekis, neegzistuojanti data) |
| `src/core/receipt.test.js` | Taisyklėmis grįstas čekio eilučių susiejimas (atsarginis būdas, kai AI atsakymas netinka) |
| `src/core/receiptAnswer.test.js` | Gemini atsakymo patikra: neteisingas JSON, produktas ne iš sąrašo, išgalvota eilutė, tuščias atsakymas |
| `server/app.test.js` | Prisijungimas, klientų izoliacija (svetimo įrašo `id` negalima perskaityti, ištrinti ar atšaukti), rolės (narys gauna 403), nustatymas keičia tik savo namų ūkio receptus, konfliktas 409, API be būsenos procese |

## Kokybės atributo bandymas (naudojamumas)

Kriterijus (I etapo 4 skyrius): vienam dažniausiam produktui įtraukti – ne daugiau kaip 2 paspaudimai, 10 produktų – ne daugiau kaip 20.

1. `docker compose up --build` ir `npm run web` (arba Expo Go).
2. Prisijunkite kaip `jonas`.
3. Skirtuke „Produktai“, skiltyje „Dažniausi produktai“, kiekvienam produktui paspauskite jį ir „Pridėti“: pienas, kiaušiniai, duona, sviestas, sūris, vištiena, bulvės, svogūnai, pomidorai, obuoliai.
4. Suskaičiuokite paspaudimus ir patikrinkite, kad „Mano produktai“ skaičius padidėjo 10.

Rezultatas ir įrodymai – [ARCHITEKTURA.md](ARCHITEKTURA.md), skyrius „Pagrindinis kokybės atributas“.

## Čekių atpažinimo bandymas (Gemini)

Kriterijus: ne mažiau kaip 70 % čekio produktų atpažinta teisingai (I etapo 3 skyrius). Reikia `GEMINI_API_KEY` faile `.env`.

```bash
npm run receipts
```

Skriptas (`scripts/receipt-test.mjs`) kiekvieną `receipts/*.jpg` nusiunčia į Google Gemini (nuotrauka → tekstas), gautą tekstą – antram Gemini kvietimui (tekstas → produktai), atsakymą patikrina `checkAnswer` ir palygina su tikruoju sąrašu (`receipts/01.txt`). Tam pačiam OCR tekstui paskaičiuojamas ir taisyklėmis grįsto susiejimo rezultatas. Nuskaitytas tekstas išsaugomas `receipts/01.gemini.txt`, suvestinė – `receipts/results-gemini.txt` (2026-12-05: 42/43 = 98 %, klaidingai rasta 0). Ankstesnis rezultatas su Tesseract OCR ir taisyklėmis (II etapas) – `receipts/results.txt` (95 %).

`receipts/` laikomi 10 pavyzdinių čekių (sukurti Word programa, be asmeninių duomenų): Word failas, paveikslėlis, tikrasis produktų sąrašas ir OCR tekstai. Tikrų čekių su asmeniniais duomenimis į šį aplanką nedėkite.

## Demonstravimo žingsniai

Prieš demonstraciją: `docker compose down -v`, `docker compose up --build`, `npm run web`.

1. **Prisijungimas:** neteisingas slaptažodis rodo „Neteisingas vardas arba slaptažodis.“. Prisijunkite kaip `dominyk` – antraštėje „Dominyk namai · savininkas“, 6 produktai.
2. **Pagrindinis scenarijus:** skirtukas „Receptai“. Pirma kortelė – **Omletas su sūriu** (skubumas 6). Perbraukus kairėn receptas praleidžiamas, dešinėn – atsiveria recepto puslapis. „Pagaminau“ nurašo produktus, „Atšaukti“ juos grąžina, receptas įrašomas į „Istorija“.
3. **Kliento nustatymas:** „Rodyti receptus“ → „Turiu viską“ – lieka tik receptai, kuriuos galima pagaminti (20 → 4). Prisijungus kaip `ferdinando`, jo nustatymas vis dar 2 ir jo receptų sąrašas nepasikeitė.
4. **Rolės:** prisijunkite kaip `jonas` ir paspauskite „Turiu viską“ – serveris atsako 403, rodoma „Tai gali pakeisti tik namų ūkio savininkas.“, nustatymas nepasikeičia.
5. **Izoliacija:** `docker compose run --rm api npm test` – testai bando su `dominyk` žetonu perskaityti, ištrinti ir atšaukti `ferdinando` įrašus ir gauna 404, o `ferdinando` duomenys nepasikeičia.
6. **Konfliktas:** du naudotojai tame pačiame namų ūkyje (`dominyk` ir `jonas`, dviejuose languose). `dominyk` atsiveria omleto receptą, `jonas` pašalina kiaušinius, `dominyk` spaudžia „Pagaminau“ – rodoma „Šiam receptui produktų nebeužtenka – sąrašas atnaujintas.“ (409).
7. **API be būsenos:** prisijunkite, `docker compose restart api`, toliau naudokitės programa – tas pats žetonas galioja, nes serveris nieko neatsimena tarp užklausų.
8. **Čekio nuskaitymas:** „Nuskaityti čekį“ → pasirinkite `receipts/04.jpg` (telefone programėlė paklausia: „Fotografuoti“ arba „Iš galerijos“). Rodomi rasti produktai ir čekio eilutės, kuriose jie rasti; klaidingai rastus atžymėkite ir spauskite „Pridėti“.
9. **Klaidos:** kiekis „0“ arba data „2026-13-40“ – rodomas klaidos pranešimas, produktas neįtraukiamas. Sustabdžius API (`docker compose stop api`) programėlė rodo „Nepavyko pasiekti serverio…“.

## Struktūra

| Kelias | Atsakomybė |
|---|---|
| `src/core/rank.js` | Pagrindinis modulis: receptų atranka, skubumo balas, rikiavimas; namų ūkio nustatymas perduodamas parametru |
| `src/core/products.js` | Produkto įtraukimo taisyklės (`createEntry`), likusios dienos, produktų nurašymas (`consume`) |
| `src/core/receiptAnswer.js` | Gemini atsakymo patikra (`checkAnswer`) |
| `src/core/receipt.js` | Taisyklėmis grįstas čekio eilučių susiejimas (atsarginis būdas) |
| `src/data/` | Produktų katalogas, receptai, receptų nuotraukos, namų ūkiai, naudotojai ir pavyzdiniai duomenys |
| `server/app.js` | REST API maršrutai |
| `server/auth.js` | Slaptažodžiai (scrypt), JWT, naudotojo ir rolės patikra |
| `server/db.js` | PostgreSQL schema, pavyzdiniai duomenys, užklausos |
| `server/gemini.js` | Google Gemini kvietimai (nuotrauka → tekstas → produktai) |
| `server/Dockerfile`, `docker-compose.yml`, `db/init.sql` | Konteineriai: `api` ir `db` |
| `App.js`, `src/*Screen.js` | Programėlės sąsaja; `src/api.js` – užklausos į API |
| `scripts/receipt-test.mjs` | Čekių atpažinimo bandymas |
| `receipts/`, `docs/` | Pavyzdiniai čekiai, bandymų rezultatai ir ekrano nuotraukos |
