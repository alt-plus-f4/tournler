# vMix feeds

Public, read-only data for vMix **Data Sources** and title graphics. Code: `src/lib/vmix/`, `src/app/api/vmix/`.

`{t}` is the tournament id, the number in `/tournaments/{t}`.

| URL                                                | Rows                                                                                   |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `/api/vmix/{t}/info`                               | One row: name, logo, status, format, and the bracket image URLs                        |
| `/api/vmix/{t}/teams`                              | One per team, with `Player1`..`Player7` (captain first)                                |
| `/api/vmix/{t}/players`                            | One per player. `?team=ID` for one team                                                |
| `/api/vmix/{t}/bracket`                            | One per match, in bracket order                                                        |
| `/api/vmix/{t}/games`                              | One per match with live state, live first, then upcoming, then finished (newest first) |
| `/api/vmix/{t}/bracket-image`                      | The bracket as a 1920x1080 PNG, transparent background                                 |
| `/api/vmix/images/{team\|player\|tournament}/{id}` | That logo or photo as PNG (uploads are stored as WebP or SVG)                          |

`/api/vmix/{t}/stats` is the scoreboard of one match, one row per player: the match being played, else the last one finished. `?match=ID` pins a match, `?map=2` shows one map instead of the whole series.

## Setting it up in vMix

1. Data Sources Manager → Add → **JSON**, and paste the feed's full URL. For the XML type add `?format=xml` and use the XPath `/rows/row`; `?format=csv` also works.
2. In the title editor, bind each text field to a column.
3. Bind image fields to the image columns (`Logo`, `TeamALogo`, `Photo`, `BracketImage`, ...). They hold full URLs, which is what vMix needs.

For the match on air use `/games?match=ID` (the id is in `/matches/ID`), so the row never changes to another match. `/games?status=live` lists only matches being played; it has no rows when nothing is live.

## Columns

Every value is a string, and every row of a feed has the same columns. Unknown values are empty; an undecided team is `TBD`.

- **info**: `TournamentId, Name, Logo, Game, Status, Format, BestOf, Location, PrizePool, TeamCount, TeamCapacity, BracketImage, LowerBracketImage`
- **teams**: `TeamId, Name, Logo, Captain, PlayerCount, Player1..Player7`
- **players**: `PlayerId, Name, Photo, IsCaptain, TeamId, Team, TeamLogo, Matches, Kills, Deaths, Assists, KD, ADR, HSPercent, KAST, Rating`, over the whole tournament
- **stats**: `MatchId, Side, Team, TeamLogo, PlayerId, Name, Photo, Kills, Deaths, Assists, PlusMinus, KD, ADR, HSPercent, KAST, Rating, MVPs, FirstKills, ClutchesWon, UtilityDamage, EnemiesFlashed`. Team A first, most kills first
- **bracket** and **games** share: `MatchId, Stage, Status, StatusText, IsLive, StartsAt, BestOf, TeamA, TeamALogo, TeamAScore, TeamB, TeamBLogo, TeamBScore, Winner`
  - **bracket** adds `Bracket, Round, Position, NextMatchId`
  - **games** adds `MapNumber, MapName, MapScoreA, MapScoreB, RoundNumber` for the current map, and `Map1..Map5` each with `Name, Status, ScoreA, ScoreB, Winner`. Byes are left out.

`TeamAScore`/`TeamBScore` count maps won; `MapScoreA`/`MapScoreB` count rounds on the current map.

## Bracket image

- Options: `?section=lower` for the lower bracket of a double-elimination tournament, `?bg=dark` for a solid background.
- Elimination formats only. Rounds with more than 8 matches are left out, and at most the last 6 rounds are drawn, so it stays readable on stream.
- Bind the `BracketImage` column rather than typing the URL: its `v=` changes whenever the picture does.

## Good to know

- Scores change when a round ends, because that is when the game server reports them. There is no live money, health or round clock.
- Player stats come from MatchZy and update when a round ends. They are empty for results entered by hand, and `ADR`..`Rating` also for results sent to `POST /api/matches/game-state`.
- Logos link back to the host in `NEXTAUTH_URL`.
- Limit: 600 requests a minute per IP, shared by all feeds and images.
- No key is needed: the feeds only carry what the public pages show. They keep working while the site is closed (Admin → Settings → Launch).
