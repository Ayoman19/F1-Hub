# Phone checks

Headless Chrome scripts (Node 22+, no packages) for the mobile layer: `css/mobile.css`, `css/race-mobile.css`
and `js/mobile.js` (all only active where `pointer: coarse` matches, so a mouse-and-keyboard screen never sees them),
plus the touch parts of `js/race.js` behind its `TOUCH` flag.

Start the app first (`mvnw spring-boot:run`, or the jar). To test edits without rebuilding, serve the sources directly:

    java -jar target/sehja-0.0.1-SNAPSHOT.jar --server.port=8091 \
      --spring.web.resources.static-locations=file:src/main/resources/static/ \
      --spring.thymeleaf.prefix=file:src/main/resources/templates/

| Script | What it does |
| --- | --- |
| `check.js OUT --base URL` | Every page on an emulated phone (390x844 and 844x390 by default, `--sizes`): screenshots, horizontal overflow, small tap targets. |
| `racer.js OUT --base URL` | Plays the racer with real touch events: gas, brake, two-thumb steering, sliding between pads, reset, camera, pause, box and tyres, ending qualifying, tilt steering, pinch zoom, a DNF (watch live, results), drawing a track. |
| `broadcast.js OUT --base URL` | The season flow: start a season, watch a Grand Prix live, check the TV graphics fit without covering each other, camera chips, standings, speed, pause, skip, save back to the season. |
| `overlays.js OUT --base URL` | Watching on a phone: how much of the screen, and of its middle, the broadcast graphics and racer HUD cover (portrait and landscape); the short timing tower and tap-to-expand; tap the track for a clean feed and back. |
| `fullscreen.js OUT --base URL` | Turning the phone: sideways arms full screen and the next tap enters it, upright leaves it, leaving by hand is respected until the next turn; without the Fullscreen API (iPhone) the page fills the viewport itself; desktop never. Also the full screen hints and the Home Screen web app meta. |
| `iphone-shots.js OUT --base URL` | The owner's view: a broadcast on an iPhone (no Fullscreen API) at 844x390, 932x430, 680x320 (Safari's bars showing) and 390x844, caught with a lower third and commentary up: both small and off to the edges, the middle clear, the camera bar sliding away when left alone, the page filling the viewport sideways. |
| `pip.js OUT --base URL` | The broadcast's picture-in-picture on an iPhone (and desktop, `--desktop`): its size and zoom, a close-up shot of it to judge whether the cars read, that the clean feed (tap the track) keeps it, and how often the standings come up by themselves (the page clock is wound forward ten minutes). |
| `director.js OUT --base URL` | The broadcast director on desktop (`--secs`, `--speed`, `--crash` to spin a midfield car): logs what the main camera and the picture-in-picture follow, with the director's scores, from the lights through a few laps; checks a crash takes the main screen, the PiP is on different cars, the main screen has the juicier story, no sitting on a lonely leader with a fight on, and no flip-flopping. |
| `replay.js OUT --base URL` | The broadcast's replays (iPhone upright and sideways, desktop; `--skip 60` to start past the first lap): a real incident in the race brings one up under the PiP, it plays by itself twice (the second time in slow motion), again / slow-mo (1×, ½×, ¼×, timed) / close work, it sits right under the PiP clear of the tower, camera bar, banner and the middle, its buttons are thumb-sized, the clean feed hides them but keeps the picture. |
| `loading.js OUT --base URL` | The race's loading screen on a throttled connection (phones upright and sideways, desktop): up while a broadcast or the race page loads, covering the screen, its lights stepping on, gone once the race renders and never over it; a slow circuit change from the menu; a blocked circuit file and a missing race.js each showing a clear message with a way out. |
| `desktop-compare.js OUT --a REF --b NEW` | Desktop must not change: each page at 1440x900 (mouse, no touch) on two servers, e.g. the last commit and the working copy; compares every visible element's box and styles, and the pixels. |
| `desktop-racer.js OUT --a REF --b NEW` | The same for the racer: keyboard controls, HUD and broadcast layout identical on both. |

On Git Bash, set `MSYS_NO_PATHCONV=1` before passing paths like `--pages /` (or `/` becomes a Windows path).
For a reference server, check out the last commit in a worktree (`git worktree add ../base HEAD`) and serve its
`src/main/resources` the same way on another port.
