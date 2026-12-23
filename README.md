# forest-world-builder

![A misty stand of trees with ferns in the foreground and sun shafts through the canopy](preview.jpeg)

A procedurally generated wood that runs in the browser. Five Blender primitives, four verbs and a handful of
field rules grow the plants; the animals are skinned at load from tables of joints and muscles. Nothing is placed by hand.

**Walk it: [forest.spectrumaura.org](https://forest.spectrumaura.org/).**
How it works, with live illustrations: [How the wood grows](https://forest.spectrumaura.org/how-the-wood-grows.html)
(source in `how-the-wood-grows.html` and `src/story.js`).

## Run

    npm install
    npx vite --host --port 5199 --strictPort   # dev server, reachable on the local network
    npm run build                              # production build into dist/ (about 3.3 MB)

    node --test test/forest.mjs                # terrain, ecology, weather and history checks

    npm run assets                             # rebuild public/ from blender/build.py (Blender 5.2, ~40 s)

Every push to `main` builds and publishes to GitHub Pages (`.github/workflows/pages.yml`).

## Address parameters

| Parameter | Effect |
|---|---|
| `seed=7` | which wood (default 3; R or a three-finger tap picks another) |
| `hour=22` | hold the clock at this hour; `hour=now` keeps your own local time; without it a day lasts six minutes, starting a little under two hours after sunrise |
| `rain=1` | rain or winter snow. Use `0` for dry weather and `storm` for lightning and thunder |
| `season=Autumn` | Spring, Summer, Autumn, Winter or Calendar (local month, northern hemisphere) |
| `view=pool` or `view=falls` | start at the nearest pool or cascade |
| `year=50` | preview a woodland age without changing local history |
| `x`, `z`, `yaw`, `pitch` | camera position in metres and orientation in radians, included in copied view links |

Days follow the seasons, for a wood at about 52 degrees north: a little over eight hours of light in January and sixteen in July, with a lower noon sun in winter. **Follow my local calendar** uses today's date. Open the clock and drag the sun along its arc to set the time.

Press **H** or choose the crossed-out eye for an unobstructed view. Press **H** again or tap the forest to bring the controls back.

The watch and journal use the wood’s age for the date. Each woodland year contains 240 six-minute days. Changing the lighting clock or following local time leaves the woodland date alone.

Press **N** to jump to the next season or pick any season on the clock. This stops an active time-lapse and changes the scenery without skipping woodland days. Choose **Follow my local calendar** to match the season to your local month again.

Open the clock to hold any minute of the day, resume the six-minute cycle, follow local time or change the weather. When the clock shows **Paused**, choose **Six-minute day** to move the sun again. T toggles local time and F toggles full screen, including on the start page.

Click the speaker or press M to hear the wood. Point at the speaker for a volume slider, or press **+** and **−** while walking. The clock panel has the same control. Sound starts muted and remembers the last nonzero level in this browser. Wind and rain change with the weather, birds give way to insects after dark, and footsteps follow your pace and the surface underfoot.

The walk starts on a gravel path in morning light. A stag near the trail turns its head to watch you before it runs. On desktop, **Enter the wood** starts mouse look. Move the mouse to turn, walk with WASD and hold Shift to run. Press **Tab** or **Esc** to free the cursor. Click the forest to resume mouse look after using the controls. **B** and **C** keep mouse look active as you switch lenses. Opening the journal or field guide releases it.

Press **V** to start the guided walk, on the start page or at any time, or choose **Follow the trail** under the clock’s **Walking & mouse look** settings. Adjust walking speed and sensitivity there too. Both settings are saved in this browser. On a touch screen, drag on the left to walk and on the right to look.

Clouds drift at their own slow pace in either mode. The walk sets out about a minute short of the first meadow the path crosses.
Trunks, boulders, logs, stumps and bushes are solid to the walker and to every beast, which also keep clear of each other; birds and insects fly round trunks.
Look for foxgloves at the meadow edge, rabbits in tall grass and a buzzard circling above the canopy. In [afternoon rain](https://forest.spectrumaura.org/?rain=1&hour=14), nearby drops streak past and the ground takes on a sheen.
On a [night walk](https://forest.spectrumaura.org/?seed=3&hour=23), deer notice you from farther away. Watch for two pale pinpricks as one lifts its head and faces you. Move closer and it bolts.

## Journal, map and camera

Choose **Enter the wood** to walk or **Field goals** to see your next challenge. Press **J** during a walk to open the journal with all eight stamps. A sighting leaves a stamped note and a photograph shows a miniature print. Each wood keeps its own progress in this browser. Earlier journal entries count, and seasonal changes, night photography and return visits unlock more stamps. Shared viewpoints skip the welcome screen.

Press **G** or choose **Journal** at the bottom of the screen. Try the **Map** first. Visit the pool, bookmark your view, then change the season under **Woodland**. **Living window** holds the camera and follows your local time and month. Walk to leave it.

- **Camera** opens a live viewfinder. Click the camera or press **C**, then move the mouse to aim. Press **Tab** to adjust the controls. Adjust focus, exposure and zoom along the bottom. The white shutter saves a photo and keeps the viewfinder open. Press **Esc** to leave. Scroll over the forest to zoom from 1× to 10×. The camera and binoculars remember their zoom separately during the session. Press **B** for binoculars. Press **P** to photograph the view, except through binoculars. With the cursor released, click or drag the scene to take hold of the view again. In the camera, click the scene or press **Space** to take a photo, and right-click or press **R** to record a sighting without one. Binoculars only record: click, press **R** or **Space**, or choose **Record**. The − and + buttons adjust their magnification. Photos also record the identified subject. Identification uses the direction of the camera and terrain height, so foliage can obscure a suggested subject.
- In **Journal**, expand a sighting to name an individual deer, fox or rabbit. Both lenses mark returning animals with a tick and show whether you have photographed them, when you last saw them and how much they have aged since your first sighting. Ages advance in whole woodland years. Expand an individual’s entry to see its birth year, lifespan and family. The simulation caps lifespans at 17 years for deer, 10 for foxes and 6 for rabbits. Animals can die earlier. Generation 1 begins each known maternal line. New births inherit their mother’s generation plus one. The journal links mothers and offspring you have recorded. Earlier saves have no parent records, so their family histories start with the known residents. Each history keeps the first and latest 23 observations, including age and distance from the previous sighting. **Revisit** returns you to your old viewpoint. The animal may have moved on. Birds, insects and older photos are grouped by type. Records belong to this wood in this browser. Shared year previews are temporary.
- **Journal** counts deer, rabbits and foxes in the territories you have explored, including young born this year. It also keeps the latest eight photos for each wood. Select a photo to download a JPEG or a sighting to revisit its location. Animals can move on.
- **Map** reveals the ground you explore. A copied link includes seed, position, direction, hour, precipitation, season and age. The recipient sees a temporary preview. Photos, tracks, bookmarks and individual animal movements stay out of the link.
- **Watch 100 years** advances the age of the current wood by two years per simulation second. Trees grow, die and reseed. Logs decay, fungi appear and paths recover. Stop early by walking or reopening the guide. The years you watch become part of this wood’s history.

One real day adds one woodland year. The browser stores history, recent animal positions, tracks, wear, bookmarks and photos locally for each seed. Clearing site data removes them. Shared previews keep changes only until you leave. Local weather is optional. After permission, the browser sends latitude and longitude rounded to 0.1° to [Open-Meteo](https://open-meteo.com/) every 15 minutes. Choose manual weather or stop the lookup to disconnect.

## Watching wildlife

At the pool, stay still for about 15 seconds. Animals gradually relax as your footsteps fade. A thirsty animal can approach the bank, lower its head and send ripples across the water. Movement or lightning interrupts the quiet spell. At twilight, look above a clearing for a flock turning together.

The simulation keeps up to 480 recent mammal territories per seed. Each family has individual ages, food pressure, births, deaths and occasional arrivals from neighbouring areas. Successful hunts remove a rabbit and feed the fox family. Drought and heavy grazing reduce the food available for the next generation. Unvisited areas initialise on exploration. Returning after a long absence runs at most 35 annual updates.

Stream currents use an approximation of flow around cylinders. Exposed stones divert moving flecks, bend surface ripples and leave slower wakes. The streambed stays fixed. Clouds gather before passing showers and thin as the ground dries. Winter snow and ice build gradually, and the deciduous trees shed their leaves in groups.

## Layout

| File | Holds |
|---|---|
| `src/noise.js` | seeded hash, noise, fbm |
| `src/world.js` | fields, height, the layer table, scatter, refill and view culling; how beasts decide to graze, follow and bolt |
| `src/forms.js` | sweep, lump, card, paint; the tree recursion at two grains; flora and insects |
| `src/anatomy.js` | joints and flesh for each species, and the smooth-union field that skins them |
| `src/gait.js` | footfalls, planted hooves, leg and neck posing, ears and tail; writes one bone matrix row per animal |
| `src/birds.js` | plumage, feathered wings and flight |
| `src/look.js` | materials, sun and moon clock, mist and shafts, rain, lens |
| `src/sound.js` | synthesised stereo calls, wind, rain, water, footsteps and delayed thunder |
| `src/brook.js` | valley profiles, carved banks, a mirrored canopy, spray and ice |
| `src/traces.js` | tracks, warrens, webs, nests and twilight flocks |
| `src/ecology.js` | population records, breeding, survival and food availability |
| `src/history.js` | woodland age, tree life cycles, trail wear and browser storage |
| `src/guide.js`, `src/field.css`, `src/theme.css` | camera, journal, map, bookmarks and shared views; the interface style and the tokens it shares with the guide |
| `src/daylight.js` | sunrise, sunset and the height of the sun through the year |
| `src/fields.js`, `src/species.js` | the maps, the tree rule and the tree species, shared by the walk and the guide |
| `how-the-wood-grows.html`, `src/story.js`, `src/specimen.js` | the guide, its figures and the live animal |
| `src/weather.js` | simulated storms and optional local conditions |
| `src/controls.js` | clock, weather, new wood and full screen controls |
| `src/main.js` | boot, walking (mouse, keys, touch), the frame loop |
| `blender/build.py` | primitives, sprig atlas, bark, rock and ground maps |
| `blender/kit.py` | birch, moss, ferns, flowers and light shared by the two scripts below |
| `blender/title.py` | the word on the opening screen (`public/wood-title*.webp`) |
| `blender/panels.py` | the seasonal plants round the menus, the journal's garden and the guide (`public/plants/`) |
| `src/growth.css` | places those plants in the walk; `src/story.css` places them in the guide |

## Where the frame goes

For slower GPUs, add `?quality=balanced` to the walk URL. This mode draws distant trees and ground cover over a shorter range, turns off multisampling and leaf-edge coverage, and updates a 2048 × 2048 shadow map every third frame. It keeps the wildlife simulation running at its usual range. You may see rougher leaf edges or fewer distant trees through binoculars.

Balanced mode budgets 1.85 million pixels with a minimum scale of 0.9 per CSS pixel. It reduces resolution below 28 fps and tries to restore it above 39 fps. Those thresholds leave room for a steady 30 fps without continually sacrificing sharpness.

The renderer targets a maximum of 2.7 million internal pixels, subject to a minimum render scale of 0.6. It steps down after two seconds below 54 fps and tries to recover resolution after nine seconds above 56 fps.

Measured on 22 December 2026 on an M5 Pro in Chromium at 1728 × 1080, uncapped, against the previous release:

| | Before | After |
|---|---|---|
| Worst frame in seven seconds, over five scenes | 101 to 528 ms | 9 to 15 ms |
| Median frame, over the same scenes | 7.2 to 9.2 ms | 5.5 to 7.4 ms |
| Triangles on the trail, shadows included | 15.7 million | 4.9 million |

What keeps it there:

- `cull()` in `world.js` draws only the scenery in view. Trees past 52 m, all tree shadows and the reflection use a copy grown from the same random numbers with fewer sides.
- Instance buffers upload only the slots in use. Uploading each whole reserved buffer used to stall a frame for 100 to 300 ms.
- The ground has two sheets. The hidden one fills and uploads a slice a frame, then they trade places.
- `main.js` draws everything once behind the title, streams and ice included. Those shaders used to compile on first sight and freeze the walk for about half a second.
- The mist reads noise from a 32 × 32 × 32 texture, marches at half size and is filtered before it is laid over the scene. Bloom runs at half size. The shadow map is redrawn every other frame.

Grass, gravel, leaf litter and tracks reuse the geometry of nearby patches.

## Not yet checked

- Rabbit and fox behaviour in rain and at night, including eye shine and flight.
- Collisions were measured for beasts (1,833 positions sampled while a herd bolted: none more than 4 cm inside anything solid, none stuck). The automatic walker completed 1.32 km on seeds 1, 3 and 7 at 10 and 60 simulated frames per second. 
- Frame times since the December 2026 changes on the Intel and NVIDIA GPUs measured earlier, and on physical phones.
- The moon's disc itself: the canopy hid it wherever it was looked for. Moonlight, stars and dusk are checked.
