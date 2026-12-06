# Architektūros dokumentas

**Projektas:** Still Good – keliems namų ūkiams skirta sistema, padedanti nuspręsti, ką pagaminti iš turimų produktų. Pirmiausia siūlomi receptai, sunaudojantys greičiausiai gendančius produktus, todėl išmetama mažiau maisto. Sistemą sudaro Expo programėlė (telefonas arba naršyklė), REST API (Node.js, Express) ir PostgreSQL duomenų bazė, paleidžiami Docker konteineriuose.

## Projektavimas galutinėje sistemoje

### Naudotojo veiksmas

Namų ūkio „Dominyk namai“ narys `jonas` nufotografuoja pirkinių čekį. Įvestis – čekio nuotrauka. Google Gemini AI ją perskaito ir susieja eilutes su produktų sąrašu, naudotojas patvirtina rastus produktus, o serveris juos įrašo į **to namų ūkio** sąrašą. Atvėrus „Receptai“, pagrindinis modulis surikiuoja receptus pagal produktų galiojimą, taikydamas **namų ūkio nustatymą** „Rodyti receptus“ (`maxMissing`). Rezultatas – receptų kortelės, kurių pirma sunaudoja greičiausiai gendančius produktus. Kai savininkas pasirenka „Turiu viską“, rodomi tik receptai, kuriuos galima pagaminti iš karto.

### Sistemos schema

```mermaid
flowchart LR
    U[Naudotojas] -->|čekio nuotrauka| S[Sąsaja<br/>Expo programėlė]
    S -->|POST /receipts<br/>nuotrauka + JWT| A[API<br/>Express]
    A -->|nuotrauka| M[Google Gemini<br/>nuotrauka → tekstas → produktai]
    M -->|tekstas, JSON atsakymas| A
    A -->|atsakymas| C1[checkAnswer<br/>atsakymo patikra]
    C1 -->|tik sąrašo produktai<br/>ir tikros čekio eilutės| S
    S -->|naudotojo patvirtinti produktai<br/>POST /products| A
    A -->|createEntry<br/>taisyklės| P[Pagrindinis modulis]
    A <-->|household_id iš naudotojo įrašo| D[(PostgreSQL)]
    S -->|GET /recipes| A
    A -->|produktai + nustatymas maxMissing| P
    P -->|surikiuoti receptai| A
    A -->|JSON| S
```

Sprendimą lemiančios taisyklės: **namų ūkis** nustatomas tik serveryje, pagal prisijungusį naudotoją (`requireUser`). Gemini atsakymas priimamas tik tada, kai produktas yra uždarame sąraše, o eilutė tikrai yra čekyje (`checkAnswer`). **Receptų atranka** taiko namų ūkio `maxMissing` (`rank`).

| Komponentas schemoje | Atsakomybė šiame scenarijuje | Vieta galutiniame kode |
|---|---|---|
| Sąsaja | Nufotografuoja čekį, siunčia jį su JWT, rodo rastus produktus patvirtinti, siunčia patvirtintus, rodo receptų korteles ir klaidas | [src/ReceiptScreen.js](src/ReceiptScreen.js), [src/ProductsScreen.js](src/ProductsScreen.js) `addFromReceipt`, [App.js](App.js) `Pantry`, [src/api.js](src/api.js) |
| API | Patikrina žetoną ir iš duomenų bazės paima naudotojo namų ūkį bei rolę. Kiekvienai užklausai naudoja tik tą namų ūkį | [server/auth.js](server/auth.js) `requireUser`, [server/app.js](server/app.js) maršrutai `/receipts`, `/products`, `/recipes` |
| Google Gemini | 1 kvietimas: nuotrauka → tekstas. 2 kvietimas: tekstas → `{items:[{line,name}]}` | [server/gemini.js](server/gemini.js) `ocr`, `askProducts`, `readReceipt` |
| Atsakymo patikra | Atmeta produktus ne iš sąrašo, išgalvotas eilutes ir pasikartojimus; netinkamą atsakymą pakeičia taisyklėmis grįstu susiejimu | [src/core/receiptAnswer.js](src/core/receiptAnswer.js) `checkAnswer`, [src/core/receipt.js](src/core/receipt.js) `matchReceipt` |
| Pagrindinis modulis | Patikrina įtraukiamą produktą; atrenka ir rikiuoja receptus pagal skubumą su namų ūkio `maxMissing`; nurašo produktus pagaminus | [src/core/products.js](src/core/products.js) `createEntry`, `consume`; [src/core/rank.js](src/core/rank.js) `rank` |
| Duomenų saugykla | Namų ūkiai su nustatymais, naudotojai su rolėmis, produktai, istorija; kiekviena eilutė turi `household_id` | [server/db.js](server/db.js) `SCHEMA`, `loadProducts`, `loadSettings` |

### Pasirinkimas ir jo pagrindimas

Pagrindinis modulis – grynos funkcijos, kurios nežino nei apie serverį, nei apie duomenų bazę, nei apie prisijungusį naudotoją. Namų ūkio taisyklė jam perduodama parametru:

```js
// src/core/rank.js
export function rank(products, recipes, today, catalog, { maxMissing = 2 } = {}) {
  ...
    if (used === 0 || missing.length > maxMissing) continue;
```

```js
// server/app.js, GET /recipes
const [products, settings] = await Promise.all([loadProducts(pool, req.user.householdId), loadSettings(pool, req.user.householdId)]);
res.json(rank(products, RECIPES, today(), CATALOG, settings));
```

Tai **priklausomybių inversija**: modulis priklauso tik nuo duomenų formos (`{ maxMissing }`), o ne nuo to, iš kur jie atsiranda. Išspręstos dvi problemos:

1. **Testuojamumas.** Tas pats `rank` testuojamas Jest be serverio ir duomenų bazės ([src/core/rank.test.js](src/core/rank.test.js)), o serveris jį kviečia su kiekvieno namų ūkio nustatymu. Visi II etapo pagrindinio modulio testai liko nepakeisti (pridėti tik nauji), nes numatytoji reikšmė (2) atitinka ankstesnę taisyklę. II etapo SQLite saugyklos izoliacijos testus (`src/storage.test.js`) kartu su pačia saugykla pakeitė serverio izoliacijos testai ([server/app.test.js](server/app.test.js)).
2. **Klientų atskyrimas vienoje vietoje.** Kuris namų ūkis ir kokie jo nustatymai, sprendžia tik API ([server/auth.js](server/auth.js) `requireUser`). Pagrindinis modulis negali „netyčia“ paimti kito kliento duomenų, nes duomenų pats neskaito.

Panašiai AI atsakymo patikra iškelta į atskirą grynąją funkciją `checkAnswer`. Gemini kvietimas ([server/gemini.js](server/gemini.js)) ir patikros taisyklės yra atskirai, todėl patikrą galima testuoti įrašytais blogais atsakymais, be tinklo ir be API rakto.

### Nedidelis pakeitimas ir testas

**Pakeitimas:** naujas namų ūkio nustatymas „Gaminimo laikas iki“ (`maxMinutes`), kad būtų siūlomi tik greiti receptai.

- [src/core/rank.js](src/core/rank.js): parametras `{ maxMissing = 2, maxMinutes = Infinity } = {}` ir cikle eilutė `if (recipe.minutes > maxMinutes) continue;`.
- [server/app.js](server/app.js) `PUT /settings`: priimti ir patikrinti `maxMinutes` (teigiamas sveikasis skaičius).
- Kitų failų keisti nereikia: `GET /recipes` jau perduoda visą nustatymų objektą.

**Testas:** su Dominyk pavyzdiniais produktais `rank(products, RECIPES, '2026-10-06', CATALOG, { maxMinutes: 15 })` neturi grąžinti „Blynai“ (25 min.), bet turi grąžinti „Omletas su sūriu“ (10 min.). Serverio teste: `dominyk` nustačius `maxMinutes: 15`, jo `/recipes` neturi receptų ilgesnių nei 15 min., o `ferdinando` sąrašas nepasikeičia (kaip esamame teste `client setting: maxMissing changes only that household's recipe list`).

**Per gynimą paleidžiami testai:** `npm test` (4 rinkiniai, 33 testai; tarp jų `household setting maxMissing: 0 keeps only recipes that can be made fully` faile [src/core/rank.test.js](src/core/rank.test.js) – jis tikrina čia aprašytą sprendimą pagrindiniame modulyje) ir `docker compose run --rm api npm test` (9 serverio testai, [server/app.test.js](server/app.test.js)).

## Pagrindinis kokybės atributas

### Atributas ir įgyvendintas sprendimas

**Naudojamumas – veiksmų skaičius suvedant produktus** (I etapo 4 skyrius). Programa naudinga tik tada, kai produktų sąrašas atitinka tikrovę, o jį pildo pats naudotojas. Jei produktui įtraukti reikėtų kelių ekranų, sąrašas liktų nepildomas.

Sprendimas: skirtuke „Produktai“ rodoma dažniausių produktų lentelė ([src/data/catalog.js](src/data/catalog.js) `FREQUENT`, [src/ProductsScreen.js](src/ProductsScreen.js)). Paspaustas produktas įrašomas į paieškos lauką, o „Pridėti“ siunčia `POST /products`; atskiro pridėjimo ekrano nėra. Tarp šių dviejų paspaudimų galima įvesti kiekį ir datą, bet jie neprivalomi: be jų galiojimas skaičiuojamas pagal produkto tipą (`createEntry`, `daysLeft`). Kiekvienas „Pridėti“ – atskira užklausa, kuri prideda eilutę, todėl greiti pridėjimai vienas kito neperrašo.

### Pakartojamas bandymas

- **Aplinka:** `docker compose up --build`, `npm run web`, Claude Code naršyklės langas (Chromium), 2026-12-06.
- **Pradiniai duomenys:** naudotojas `jonas` (namų ūkis „Dominyk namai“). Šviežiai paleistoje sistemoje (`docker compose down -v`) sąraše yra 6 pavyzdiniai produktai; užfiksuoto bandymo metu jame buvo 9 (6 pavyzdiniai ir 3 pridėti ankstesnių bandymų metu). Pradinis produktų skaičius rezultatui įtakos neturi – skaičiuojami paspaudimai ir padidėjimas 10.
- **Veiksmas:** po prisijungimo skirtuke „Produktai“ kiekvienam iš 10 dažniausių produktų (pienas, kiaušiniai, duona, sviestas, sūris, vištiena, bulvės, svogūnai, pomidorai, obuoliai) paspausti produktą ir „Pridėti“. Kiekio ir datos laukai nepildomi.
- **Skaičiuojama:** paspaudimai nuo „Produktai“ ekrano iki paskutinio produkto įtraukimo. Prisijungimas daromas vieną kartą per sesiją, todėl skaičiuojamas atskirai.
- Žingsniai taip pat aprašyti [README.md](README.md), skyriuje „Kokybės atributo bandymas“.

| Sėkmės kriterijus | Faktinis rezultatas | Išvada ir įrodymas |
|---|---|---|
| Vienam produktui – ne daugiau kaip 2 paspaudimai, 10 produktų – ne daugiau kaip 20 | 20 paspaudimų – 10 produktų (po 2: produktas ir „Pridėti“). Sąrašas padidėjo nuo 9 iki 19 (šviežiai paleistoje sistemoje – nuo 6 iki 16), API grąžina visus 10 naujų produktų nurodyta tvarka | Tikslas pasiektas, bet be atsargos (20 ≤ 20). Antras paspaudimas pridėtas sąmoningai: anksčiau (1 paspaudimas) produktas būdavo įtraukiamas dar nespėjus įvesti kiekio ir datos. Ekrano nuotrauka: [docs/naudojamumas-10-produktu-v2.jpg](docs/naudojamumas-10-produktu-v2.jpg) |

## SaaS veikimas ir paleidimas

### Prisijungimas ir klientų izoliacija

Naudotojas prisijungia vardu ir slaptažodžiu (`POST /login`). Slaptažodžiai saugomi kaip scrypt maišos, o atsakyme grąžinamas JWT, kuriame yra tik naudotojo vardas. Kiekvienoje kitoje užklausoje [server/auth.js](server/auth.js) `requireUser` patikrina žetono parašą (`JWT_SECRET`) ir iš duomenų bazės paima naudotojo `household_id` bei rolę. Visos [server/app.js](server/app.js) užklausos filtruojamos pagal `req.user.householdId`; namų ūkio identifikatorius iš užklausos niekur nenaudojamas.

Kai `dominyk` (A namų ūkis) užklausoje nurodo Ferdinando (B) duomenis:
- `GET /products?household=ferdinando` grąžina tik paties `dominyk` produktus – parametras ignoruojamas;
- `DELETE /products/ferdinando-makaronai` grąžina **404**, nes `WHERE id = $1 AND household_id = $2` neranda eilutės; B produktai nepasikeičia;
- `DELETE /cooked/<B įrašo id>` (atšaukti B pagamintą receptą) grąžina **404**, B istorija nepasikeičia.

Įrodymas: [server/app.test.js](server/app.test.js), testai `isolation: …` (`docker compose run --rm api npm test`).

### Rolės

Veiksmas – namų ūkio nustatymo keitimas (`PUT /settings`). Rolė tikrinama serveryje: `requireRole('owner')` ([server/auth.js](server/auth.js), naudojama [server/app.js](server/app.js) `PUT /settings`).
- Savininkas `dominyk`: **200**, nustatymas pakeistas į `{ "maxMissing": 0 }`.
- Narys `jonas`: **403**, „Tai gali pakeisti tik namų ūkio savininkas.“; nustatymas nepasikeičia. Programėlėje klaida rodoma juostoje ([docs/role-narys-403-v2.jpg](docs/role-narys-403-v2.jpg)); nariui prie nustatymo parašyta „Pakeisti gali tik namų ūkio savininkas.“.

Testas: `roles: a member cannot change household settings, the owner can`.

### Kliento konfigūracija

A namų ūkyje („Dominyk namai“) `maxMissing` pakeistas iš 2 į 0 (programėlėje – „Rodyti receptus“: „Trūksta iki 2“ → „Turiu viską“). Veiksmas – `GET /recipes`:

| | Prieš | Po |
|---|---|---|
| A (dominyk) | 20 receptų, tarp jų ir tie, kuriems trūksta 1–2 produktų | 4 receptai, visus galima pagaminti ([docs/nustatymas-savininkas-v2.jpg](docs/nustatymas-savininkas-v2.jpg)) |
| B (ferdinando) | 6 receptai, nustatymas 2 | tas pats sąrašas, nustatymas vis dar 2 |

Kad pakeitimas paveikė tik A, rodo tai, kad nustatymas saugomas A eilutėje `households.settings`, o `GET /recipes` jį skaito pagal prisijungusio naudotojo namų ūkį. Testas `client setting: maxMissing changes only that household's recipe list` palygina B atsakymą prieš ir po pakeitimo – jis identiškas.

### API užklausa

`GET /recipes` su `Authorization: Bearer <JWT>`:
1. `requireUser` patikrina parašą ir iš lentelės `users` paima namų ūkį bei rolę;
2. iš `products` ir `households.settings` paimami to namų ūkio produktai ir nustatymai;
3. `rank(...)` apskaičiuoja rezultatą, kuris grąžinamas JSON formatu.

Serverio procesas tarp užklausų nieko neatsimena: nėra sesijų, talpyklų ar globalių kintamųjų su duomenimis. Viskas, ko reikia, ateina su užklausa (žetonas) arba iš duomenų bazės. Todėl užklausą gali aptarnauti bet kuris API procesas, net ką tik paleistas. Patikrinta dviem būdais: testas `stateless: a token this process never issued is accepted…` (žetonas pasirašytas be `/login` – serveris jo „nematė“, bet priima), ir rankiniu būdu – prisijungus, `docker compose restart api`, tas pats žetonas grąžino HTTP 200.

### Vietinis paleidimas

Paruošimas aprašytas [README.md](README.md) („Paruošimas“): `cp .env.example .env`, slaptų reikšmių pakeitimas, `npm install` (programėlei). Paleidimas – viena komanda:

```bash
docker compose up --build
```

[docker-compose.yml](docker-compose.yml) paleidžia du konteinerius: `db` (PostgreSQL 17, tik po sveikatos patikros) ir `api` ([server/Dockerfile](server/Dockerfile)). Konfigūracija ateina iš aplinkos kintamųjų: Compose paima reikšmes iš `.env` ir perduoda `api` konteineriui `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `TZ`, `PORT`, o `db` konteineriui – `POSTGRES_PASSWORD`. Privalomiems kintamiesiems naudojama `${VAR:?…}` – be jų sistema nepasileidžia. [server/index.js](server/index.js) dar kartą patikrina, ar jie nustatyti. Kode nėra tikrų slaptažodžių ir raktų – tik demonstracinių naudotojų slaptažodžiai (vardas + 123, `server/db.js`). Programėlė paleidžiama atskirai: naršyklėje `npm run web`, Android emuliatoriuje Windows sistemoje – `npm run android` (paleidžia ir `docker compose up -d`, ir emuliatorių), kitose sistemose – `docker compose up -d`, `emulator -avd still-good` ir `npx expo start --android` (žr. [README.md](README.md), „Android emuliatoriuje“).

## Architektūros dokumentas ir AI

### Kas pasikeitė nuo I etapo ir kodėl

**Pradinis projektas:** [1-etapo-projektavimo-dokumentas.md](1-etapo-projektavimo-dokumentas.md), 5 skyrius („Pradinė sistemos struktūra“) ir 2 skyrius („Apimtis“).

| I etapo planas | Galutinis sprendimas | Pakeitimo priežastis ir pasekmė |
|---|---|---|
| Serverio nėra, visi duomenys įrenginyje (AsyncStorage) | REST API (Express) + PostgreSQL konteineriuose; programėlė duomenis gauna per API | III etapas reikalauja SaaS: kelių klientų, serverio teisių patikros ir konteinerių. Pasekmė: programėlei reikia ryšio su serveriu, be jo rodoma klaida. II etape tarpinis sprendimas buvo SQLite įrenginyje su `household_id` – ta pati duomenų forma perkelta į PostgreSQL |
| Naudotojų paskyros – už apimties ribų | Prisijungimas vardu ir slaptažodžiu, JWT, rolės `owner` / `member`, namų ūkio nustatymai | Reikalavimas: rolės ir kliento nustatymas. II etapo PIN buvo tikrinamas programėlėje, todėl jo nebuvo galima laikyti apsauga |
| Pagrindinis modulis veikia įrenginyje | Tas pats modulis (`src/core/`) vykdomas serveryje, gauna namų ūkio nustatymą parametru | Taisyklės ir nustatymai turi būti taikomi ten, kur tikrinamos teisės. Modulio kodas beveik nepakito: pridėtas parametras `maxMissing`, o seni testai liko nepakeisti |
| Čekio nuskaitymas su AI – neaiškumas, kriterijus ≥ 70 % su 20 čekių | Google Gemini (nuotrauka → tekstas → produktai), kiekvienas atsakymas tikrinamas `checkAnswer`; netinkamą pakeičia taisyklės (`matchReceipt`); naudotojas patvirtina | II etape veikė Tesseract + taisyklės (95 % su 10 pavyzdinių čekių). III etape grįžta prie I etapo plano – AI pagalbinėje funkcijoje. Pagrindinis modulis nuo AI nepriklauso. Bandyme naudojami 10 sukurtų čekių, ne 20 tikrų (tikruose yra asmeninių duomenų) |
| Receptų atranka pagal ingredientų indeksą | Visi receptai peržiūrimi iš eilės | Prie 50 receptų tai akimirksnis, rezultatas tas pats; mažiau kodo |
| `react-native-deck-swiper`, React Navigation | Savas perbraukimas (`PanResponder`), skirtukai ir perdanga | Reikėjo, kad perbraukimas dešinėn iškart atvertų receptą ir veiktų pele naršyklėje; trims ekranams navigacijos bibliotekos nereikia |
| Kokybės atributas – naudojamumas (≤ 2 paspaudimai produktui) | Produktas pasirenkamas ir pridedamas mygtuku „Pridėti“ – 2 paspaudimai | I etapo sprendimas (1 paspaudimas) įtraukdavo produktą iš karto, todėl kiekį ir datą reikėjo įvesti prieš renkantis produktą – naudotojams tai buvo neaišku. Kriterijus (≤ 2) vis dar įvykdytas, bet be atsargos |

### AI panaudojimas

AI naudojau programuodamas, rašydamas testus ir dokumentaciją.

| Įrankis ir užduotis | Kas sugeneruota ir panaudota | Ką atmetėte ar perrašėte ir kodėl | Kaip patikrinote |
|---|---|---|---|
| Claude Code – sąsaja ir II etapo prototipas | Ekranų komponentai, perbraukimo kortelės, SQLite saugykla su `household_id`, izoliacijos testai | Atmesta: YouTube vaizdo įrašai recepto puslapyje (nereikalinga), mygtukai „Praleisti / Rinktis“ (palikau tik perbraukimą), galimybė po perbraukimo dešinėn dar grįžti kairėn | Jest testai, rankinis patikrinimas naršyklėje ir Expo Go |
| Claude Code – čekių atpažinimas | II etape: taisyklėmis grįstas susiejimas (`receipt.js`) ir bandymo skriptas. III etape: Gemini kvietimai ir atsakymo patikra `checkAnswer` | Pirmas pasiūlymas – čekių visai neįgyvendinti; vėliau pasirinkau paprastą sprendimą be AI, o III etape – AI, bet tik su patikra ir atsarginiu taisyklių būdu. Pirma rinkausi Mistral, bet jo API nemokamai nebeveikia (402), todėl perėjau prie nemokamo Google Gemini lygio | `receipt.test.js`, `receiptAnswer.test.js` su blogais atsakymais, `npm run receipts` su 10 čekių |
| Claude Code – III etapo serveris | Express API, PostgreSQL schema, JWT ir rolės, Docker Compose, serverio testai, šio dokumento juodraštis | Perrašyta: JWT laiko tik naudotojo vardą, o rolė ir namų ūkis skaitomi iš duomenų bazės kiekvienoje užklausoje (kad pakeista rolė galiotų iš karto). Pataisyta: produkto pavadinimų patikra (`Object.hasOwn`), kad `constructor` ir panašūs nebūtų priimami kaip produktai | 9 serverio testai prieš tikrą PostgreSQL, rankinis scenarijus naršyklėje (prisijungimas, 403, nustatymas, pagaminimas ir atšaukimas), duomenų bazės turinio peržiūra |

### AI kaip sistemos funkcija

AI naudojamas tik čekio nuskaitymui ([server/gemini.js](server/gemini.js)): `gemini-3.5-flash-lite` pirmu kvietimu paverčia nuotrauką tekstu, o antru (JSON režimas) susieja eilutes su produktų sąrašu. Modelio atsakymas lemia, kurie produktai pasiūlomi įtraukti. Patvirtinti produktai patenka į namų ūkio sąrašą, o pagrindinis modulis pagal juos surikiuoja receptus.

Atsakymo tikrinimas ([src/core/receiptAnswer.js](src/core/receiptAnswer.js) `checkAnswer`):
- atsakymas turi būti JSON su masyvu `items`, kitaip jis netinkamas;
- produkto pavadinimas turi būti uždarame produktų sąraše (`CATALOG`);
- eilutė turi tikrai būti OCR tekste – išgalvotos eilutės atmetamos;
- pasikartojimai pašalinami;
- jei neliko nė vieno tinkamo produkto arba Gemini nepasiekiamas, naudojamas taisyklėmis grįstas `matchReceipt`, naudotojas mato tą patį patvirtinimo ekraną, o kuris būdas suveikė, nurodo API atsakymo laukas `source` (`ai` arba `rules`);
- rezultatas niekada neįtraukiamas automatiškai: naudotojas atžymi klaidingus ir spaudžia „Pridėti“.

## Papildomų balų įrodymai

**Mobilioji aplikacija** – programėlė (Expo, veikia Expo Go telefone ir naršyklėje) visus duomenis gauna per projekto API ([src/api.js](src/api.js)). Visas pagrindinis scenarijus: prisijungimas → produktų įtraukimas (pasirinkus iš sąrašo arba iš čekio) → receptų kortelės → „Pagaminau“ → produktai nurašomi, receptas įrašomas į istoriją → „Atšaukti“. Klaidos rodomos juostoje viršuje: nėra ryšio su serveriu („Nepavyko pasiekti serverio…“), neleidžiama rolei (403), **konfliktas** – kitas namų ūkio narys jau sunaudojo produktus, o serveris `POST /cooked` iš naujo patikrina receptą ir grąžina 409 „Šiam receptui produktų nebeužtenka – sąrašas atnaujintas.“; programėlė atnaujina sąrašą (README „Demonstravimo žingsniai“, 6 žingsnis; konflikto testas – `cooking: … a recipe that can no longer be made is a conflict`). Patikrinta naršyklėje ir Android emuliatoriuje (Android 15, Expo Go; programėlė serverį pasiekia adresu `10.0.2.2:3000`): prisijungimas, produktai ([docs/emuliatorius-produktai.png](docs/emuliatorius-produktai.png)), receptų kortelės su nuotraukomis ([docs/emuliatorius-receptai.png](docs/emuliatorius-receptai.png)), „Pagaminau“ ir „Atšaukti“, konfliktas 409, kai kitas narys (jonas) ištrynė produktą ([docs/emuliatorius-konfliktas-409.png](docs/emuliatorius-konfliktas-409.png)), čekio nuotrauka iš galerijos – Gemini atpažino 4 produktus, naudotojas juos patvirtina ([docs/emuliatorius-cekis-v2.png](docs/emuliatorius-cekis-v2.png)).

**AI pagrįsta pagrindinė funkcija** – kriterijus: ne mažiau kaip 70 % čekio produktų atpažinta teisingai (I etapo kriterijus), papildomai skaičiuojami klaidingai rasti ir patikros atmesti atsakymo elementai. Projekto pavyzdžiai – 10 čekių [receipts/](receipts/) su tikraisiais sąrašais (`01.txt` …), bandymas – `npm run receipts`, rezultatas – `receipts/results-gemini.txt` (palyginimui – to paties OCR teksto rezultatas su taisyklėmis ir II etapo Tesseract rezultatas `receipts/results.txt`, 95 %). **Rezultatas (2026-12-05, `gemini-3.5-flash-lite`): 42 iš 43 produktų = 98 %, klaidingai rasta 0, patikra atmetė 0 elementų, netinkamų atsakymų 0 – kriterijus įvykdytas.** Taisyklės tam pačiam tekstui: 95 %, klaidingai rasti 3. Nemokamas lygis leidžia apie 5 užklausas per minutę, todėl serveris užimtumo (429) ir lėtus atsakymus kartoja. Pakartojama netinkamo atsakymo patikra: [src/core/receiptAnswer.test.js](src/core/receiptAnswer.test.js) su įrašytais blogais atsakymais (ne JSON, ne ta forma, produktas ne iš sąrašo, išgalvota eilutė, tuščias) – visi atmetami arba perduodami taisyklėms; serveris be rakto grąžina 503 (`receipts: without a Gemini key…`). Modulio sprendimu galima pasitikėti tiek, kiek leidžia patikra: į rezultatą patenka tik sąrašo produktai, kurių eilutė yra čekyje, o galutinį sprendimą priima naudotojas patvirtinimo ekrane.
