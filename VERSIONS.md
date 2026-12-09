# Versionshistorik

Hver version gemmes som et git-tag (`v0.1.0`, `v0.2.0`, …), så du altid kan gå tilbage til en tidligere build.
Versionsnummeret står ét sted i koden: `src/version.ts` (og det samme i `package.json`). Det vises i spillets header.

| Version | Dato | Ændringer |
| ------- | ---- | --------- |
<!-- nye versioner indsættes her -->
| v1.0.3 | 2026-12-09 | Ny tæller med dine samlede point: på Tilpas står "Point i alt" øverst, så du kan se, hvor tæt du er på næste slange eller bane, og på slutskærmen er der kommet et kort mere med "point i alt" |
| v1.0.2 | 2026-12-09 | Ved første besøg viser de gratis slange- og banepakker (Klassisk og Lagune) ikke længere en hængelås, og teksten "låses op ved 0 point" er væk; de er altid ledige, også med en gammel gemt fil |
| v1.0.1 | 2026-12-09 | På høje telefoner deles den tomme plads over og under sum, bane og bjælker, så de tre hænger sammen, mens piletaster og pause bliver nederst; slutskærmen viser nu "max længde" i stedet for længden ved slut |
| v1.0.0 | 2026-12-09 | Spilskærm uden header (kun på startskærmen), baner 11/14/17, runden passer altid på skærmen (banen får den plads der er tilbage, piletaster, point og pause på én række, eget landskabs-layout), summen har én fast tekststørrelse der altid passer i boksen, slutskærm med Prøv igen, Tilpas og Menu, ingefær sænker kun til 0,75 på Langsom, saksen klipper der hvor leddene forlader slangen |
| v0.3.5 | 2026-12-09 | Debug: P fryser spillet; spilskærm uden header med sum, bane, to bjælker, tal, piletaster og pause i én kolonne |
| v0.3.4 | 2026-12-08 | Svar-bar som i tutorial, ingefær-bar til venstre for banen, piletaster nederst lige over pause-knappen |
| v0.3.3 | 2026-12-08 | Tutorial-ananaser bruger spil-sprite, alle sprites samlet i src/sprites.ts |
| v0.3.2 | 2026-12-08 | Centreret X-tegnet som kryds, tredje tutorial-side med kørende slange der spiser 7-ananassen og fylder svar-baren, ny tekst, ingefær- og sakse-sprite i teksten |
| v0.3.1 | 2026-12-08 | Tutorial page 1 snake circles a 3x3 square, in-game snake art everywhere, coverflow carousels with locks, bigger centred × |
| v0.3.0 | 2026-12-08 | Tutorial med kørende slange og drejende pil, karussel i Tilpas, debug via logo, større tunge, ingefærbar, saksanimation, egne WASD-taster, nedtælling ved start og hård tilstand |
| v0.2.0 | 2026-12-08 | Tilpas før hver runde, ingen mål, sikre spawns, blødere ingefær, tunge og tutorial-rettelser |
| v0.1.0 | 2026-12-08 | Første version: Snake-mat med niveau 0–9, bane 14/17/20, tre hastigheder, 3 eller 5 ananas, ingefær, saks, skins, temaer, indstillinger, pause-menu, tutorial og debug-menu. |

## Backup af historikken

Alle versioner ligger både her på computeren og på GitHub:

```
https://github.com/Bjark7834/snake-mat   (privat repository)
```

`git push origin main --tags` sender alt op. Det sker automatisk, når du bruger `bun run release`.

### Hvis computeren går i stykker

```bash
git clone https://github.com/Bjark7834/snake-mat.git
cd snake-mat
git tag -l                 # alle gemte versioner
bun install && bun run dev
```

Vil du bygge en bestemt gammel version: `git switch -c restore-0.1 v0.1.0`, derefter `bun install && bun run build`.

## Sådan laver du en ny version

```bash
bun run release 0.2 "Kort beskrivelse af ændringen"
```

Scriptet skriver versionen i `package.json` og `src/version.ts`, tilføjer en linje i tabellen ovenfor, bygger spillet, committer og tagger `v0.2.0`.
En note er valgfri: `bun run release 0.2.1`.

## Sådan ser du hvilke versioner der findes

```bash
git tag -l          # alle gemte versioner
git log --oneline --decorate   # historik med tags
```

## Sådan går du tilbage til en version

```bash
# Se på den uden at ændre din nuværende kode:
git switch --detach v0.1.0

# …eller lav en ny gren ud fra den, så du kan arbejde videre derfra:
git switch -c restore-0.1 v0.1.0

# Tilbage til nyeste kode igen:
git switch main
```

Efter et skift skal du køre `bun install` (hvis `package.json` er ændret) og `bun run build` for at få en `dist/` der matcher versionen.

## Hvis du vil fortryde ændringer uden at skifte version

```bash
git status              # hvad er ændret
git restore <fil>       # fortryd ændringer i en fil
git log --oneline       # find commit'en du vil tilbage til
git revert <commit>     # lav en ny commit der ruller den tilbage
```
