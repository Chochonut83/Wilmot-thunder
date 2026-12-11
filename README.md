# Wilmot Thunder team hub

Scorekeeping, live games, stats, schedule and availability for the Wilmot Thunder U13 Majors softball team.

- **Score games pitch by pitch**: balls, strikes, fouls, balls in play with spray location, hit type, fielders and runner advancement, stolen bases, pickoffs, wild pitches, substitutions and pitching changes. Undo and redo anything.
- **Lineups and defense**: set the batting order and tap positions on the field to assign fielders and the pitcher before the game. Opponent rosters are typed in once and saved for next time.
- **Live for parents**: score, count, runners, batter, pitcher and play-by-play update in real time.
- **Stats**: season batting, pitching and fielding (standard and advanced), player pages with spray charts, game logs and pitch counts by date, box scores and a printable scorebook.
- **Schedule**: calendar and list, CSV or calendar-file import, weekly repeats, add-to-phone-calendar export.
- **Availability**: parents mark their player in, out or maybe; coaches see who's coming.
- **Two codes**: a staff code (full access) and a parent code (view, plus availability).
- **Opponents**: each team's logo, colour, roster and last lineup; their lineup fills in automatically next time. Rosters can be imported from a photo or screenshot.
- **Game recap**: written automatically when a game ends, with key plays, big innings, player of the game and standouts. Shareable to the team chat.
- **Live feel**: runners move base to base, the ball flies to where it was hit, an end-of-half pop-up shows the score, and the screen switches to a light scheme in the opponent's colour while they bat.
- **Team chat**: coaches and parents message the whole team; game updates (first pitch, score after each inning, final) and game messages post there automatically. Staff can turn off parent posting.
- **Calendar export**: download an .ics file, or add events to Google Calendar.

## How it's built

Plain HTML, CSS and JavaScript (no build step), hosted on GitHub Pages. Data lives in Firebase (Firestore with anonymous sign-in). Each game is stored as a log of events; the score, stats and play-by-play are rebuilt from that log, which is why undo is exact.

| Path | What it is |
| --- | --- |
| `js/config.js` | Team name, defaults, Firebase config |
| `js/engine.js` | Softball scoring rules and stats |
| `js/store.js` | Firebase and demo data layer |
| `js/views/` | Screens |
| `js/fx.js` | Animations and the end-of-half pop-up |
| `js/recap.js` | Game recap writer |
| `js/teams.js` | Team logos and colours |
| `firestore.rules` | Security rules (who can read and write what) |

## Setup

1. **Firestore rules.** Firebase console → Firestore Database → Rules. Replace everything with the contents of `firestore.rules`, then Publish.
2. **Anonymous sign-in.** Firebase console → Authentication → Sign-in method → Anonymous → Enable.
3. **Open the site** (GitHub repo → Settings → Pages shows the address). The first visit shows **Set up your team**: choose the staff and parent codes. Do this straight away, since the first person to open the site gets to set the codes.
4. Add your roster (Team tab), import or add the schedule, and share the parent code from Settings.

Try the app with sample data any time by adding `?demo` to the address.

### Optional: Firebase Hosting instead of (or as well as) GitHub Pages

```
npm install -g firebase-tools
firebase login
firebase deploy
```

This also deploys `firestore.rules`.

## Changing things

- Team name and division: `js/config.js`.
- Innings and the max runs per inning: Settings in the app (staff), or per game from the game menu.
- Colours and fonts: the variables at the top of `css/app.css`.
