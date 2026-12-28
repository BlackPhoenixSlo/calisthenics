# Calisthenics

A 10-20 minute bodyweight session every day, with 3D demos, music, a voice timer, daily reminders and a Claude coach. Works offline on your phone. No npm dependencies.

<img src="docs/home.png" width="260" alt="Today's plan"> <img src="docs/session.png" width="260" alt="A session with the 3D demo and timer">

## Run it

Needs Node 20 or newer. The coach also needs the [Claude Code](https://claude.com/claude-code) CLI, signed in.

    git clone https://github.com/BlackPhoenixSlo/calisthenics && cd calisthenics
    npm link

    cali                          today's session and week
    cali open                     open the app (starts it if needed)
    cali go                       train in the terminal
    cali coach "my wrists hurt"   ask Claude; it can change your plan
    cali help

Settings and log live in `data/state.json`, which is not in git.

## Put it on a server

`deploy/deploy.sh` ships the last commit to a server with Docker and Traefik. Create `data/deploy.env` first:

    CALI_SSH=root@your-server
    CALI_DOMAIN=cali.example.com
    CALI_TZ=Europe/London

- **The online app has no login.** Anyone with the address can change the plan and use the coach. Put your own login in front if that matters. The coach answers at most 40 questions a day (`CALI_COACH_PER_DAY`).
- The online coach needs `CLAUDE_CODE_OAUTH_TOKEN` in `/root/calisthenics/.env` on the server. Without it the Coach button is hidden.
- With `data/remote.json` (`{"url": "https://cali.example.com"}`) present, `cali` uses the server instead of local state, and `cali coach` still runs Claude on your computer.
- Backups: the server keeps the state from before each day's first change (30 days, `/data/backups`). `deploy/backup.sh <url>` keeps daily copies on another machine. To restore, write a copy to `/data/state.json` in the container.

## How it works

- `lib/plan.js` weekly plan, progression and streak. `lib/exercises.js` cues and YouTube loop points.
- `public/moves.js` choreography, `public/figure.js` pose engine and scene. After changing a move, its image in `public/thumbs` does not update by itself.
- `lib/push.js` sends an empty web push at the time in Settings, and again at 20:30 if you have not trained. `public/sw.js` writes the text. An iPhone needs the app on its Home Screen.
- `public/sw.js` keeps the whole app on the phone (not the videos). Unsent sessions wait in `localStorage` until there is a connection.
- Sound (Settings): iPhones either play over silent mode or mix with other apps' music, never both, so the app offers each.
- `tools/voice.py` records `public/voice`. Run it again after changing a name or cue.
- `node --test` runs the tests.

## Credits

- Athlete: Microsoft Rocketbox `Sports_Male_04` (MIT, see `public/athlete.LICENSE.md`).
- `public/vendor/three.js`: three.js 0.188 with GLTFLoader (MIT).
- Font: Rethink Sans (OFL, see `public/fonts/OFL.txt`). Voice: Kokoro (Apache 2.0).
- Music (CC0): "Let the Games Begin", "Winning the Race" and "200% Production" by section31, from OpenGameArt.
- Real-person demos are embedded from YouTube and belong to their creators.
