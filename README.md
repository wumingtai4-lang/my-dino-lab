# My Browser Game Project

## Fossil Dash

[Development stages, source code and tests](development/README.md)

An endless runner built on the original HTML canvas starter. The dinosaur runs automatically along a rolling trail in Ember Valley. Jump over the crystal clusters to keep going.

### Open the game

Extract the downloaded ZIP if needed, then double-click `index.html` in the `my-dino` folder. Keep the JavaScript, CSS and `assets` folder beside it. All artwork and fonts load locally.

If your browser blocks local files, open a terminal in the extracted `my-dino` folder, run `python -m http.server 8000 --bind 127.0.0.1`, then open `http://127.0.0.1:8000/` in your browser.

### Run the EPQ playtest

1. Choose **EPQ playtest → Start playtest**, then **Start run**. The player may restart as often as they like. Each version starts from zero on the same mixed trail at normal pace, with 100 stamina. The regular **Start run** outside the playtest is free play.
2. The player chooses **Finish & rate** when they want to stop that version. They rate enjoyment, difficulty and how likely they are to play again. **Save & continue** opens the other version with the same controls, terrain, artwork and obstacle sequence.
3. After the second survey, choose **Save & finish**. Use **Start next participant** for another player. The first order in each browser is random. Successive participants in that browser alternate between AB and BA, so a pair of consecutive players starts in opposite orders.
4. Choose **Download results CSV**. Results stay in browser storage on the device that collected them. Use one game tab per session. If using several devices or browser profiles, download each CSV and combine its data rows under one header.

Version A follows nine preset height points and briefly holds the peak. At takeoff the game scales the path to the height and duration of the gravity jump for the same affordable charge. Version B uses upward takeoff speed and gravity throughout the jump. Both versions carry the slope's vertical speed into takeoff, land where the feet meet the surface and use gravity for an unassisted fall. Players see only the version letter during the test.

These measurements use flat grass and full stamina. Both versions gave the same results at 15 and 144 display frames per second.

| Space hold | Peak A (px) | Peak B (px) | Airtime A / B (s) |
| --- | ---: | ---: | --- |
| 25 ms | 23.201 | 23.200 | 0.608 / 0.608 |
| 75 ms | 32.296 | 32.295 | 0.717 / 0.717 |
| 150 ms | 48.754 | 48.750 | 0.875 / 0.875 |

Slopes can change the match because each path intersects the ground at a different point. In the full jump from the practice pennant, A landed after 1.000 seconds and B after 0.992 seconds. Both cleared the crest.

#### Reading the CSV

Each rated version produces one row. `participant_id` pairs the same player's rows across versions without asking for a name. `assigned_order` and `round` show which version they played first. For a paired enjoyment comparison, match each participant's two complete rows and subtract their A enjoyment rating from their B rating.

| Column | Meaning |
| --- | --- |
| `active_play_seconds` | Total running time over all attempts in that version. Ready screens, pauses, time after collisions and surveys are excluded. |
| `restarts` | Attempts started after the first. Restarting by key, button or after a collision counts once. After a reload, starting a new attempt counts as a restart of a previously started version. |
| `best_score_m` | Greatest distance in any one attempt, including the attempt in progress when the player finished. |
| `enjoyment_1_to_5` | 1 = not at all, 5 = very much. |
| `difficulty_1_to_5` | 1 = very easy, 5 = very difficult. |
| `play_again_1_to_5` | 1 = very unlikely, 5 = very likely. |
| `status` | **complete** means all three questions were answered. **End playtest** saves a started, unrated version as **unfinished** with blank answers. |

Reloading restores the participant, version and saved measurements or reopens a pending survey. If browser storage is unavailable the page displays a message and keeps results in memory for CSV download before closing.

### Controls and score

- Click **Start run** to begin. Press **Space** to bend the dinosaur's legs. Release for takeoff. A quick tap gives a low jump, and a longer hold gives a higher one. At 150 ms the dinosaur launches automatically. Pressing and releasing the valley works the same way on a touchscreen.
- Each jump needs a fresh press on the ground. Holding Space through landing or pressing it in mid-air cannot queue another jump. Hitting a crystal ends the run.
- Switching to another tab or window pauses the run and cancels a crouch. Return to the game to resume. A jump already in the air continues from the point where you left it.
- The score counts metres travelled. After a collision, choose **Run again**, press **Space**, or press **R**. The **Restart** button and **R** also start a fresh run at any time.
- Using Space to restart puts the dinosaur back on the ground with 100 stamina. Release Space and press it again for the first jump.
- Best run records the longest completed run when your browser allows local storage.

### Try the obstacle course

Choose **Mixed trail**. The first three obstacles stand on flat grass at 31, 62 and 96 metres. Try a quick Space tap for each. At 137 metres the first tall spire appears on the same level ground. Start holding Space a little earlier so the dinosaur has time to crouch and rise.

| Crystal shape | Height in artwork pixels | Jump to try |
| --- | ---: | --- |
| Pebble and low shards | 9 or 12 | Quick tap |
| Medium cluster | 21 | Hold for about 0.10 seconds |
| Tall spire | 34 | Hold until automatic takeoff at 0.15 seconds |

Sand and hills begin after the 168-metre meadow. Taller spires appear later on snow, ice and grass. There are about 106 clear metres after the pair on ice for stamina recovery. On narrower screens, a small picture at the upper right previews a crystal beyond the edge of the screen. The regular course repeats the same placements so you can retry a jump at the same spot.

The browser playtest covered 100 consecutive obstacles on the mixed trail and on each single surface, at both pace settings. It carried stamina from one obstacle to the next. A 33 ms tap cleared the low crystals, a 100 ms press cleared the medium clusters, and a 150 ms hold cleared each tall spire.

Edit `MEADOW_OBSTACLES` or `COURSE_SECTIONS` near the top of `game.js` to move an obstacle. Each later position is measured from the start of that surface in artwork pixels (8 pixels per metre). The `clusters` entries in `art.js` set the sizes used by both the artwork and the collision checks.

### Try the hills

Select **Hill practice** from the **Trail** menu. Start the run and hold **Space** as the dinosaur reaches the yellow pennant on the first climb. A full hold carries it over the crest onto the far slope. The second hill has a short drop after its level top. Let the dinosaur run off it to see gravity take over. The grass course repeats every 112 metres and is clear of crystals. Press **R** to replay it from the start. Entering or leaving practice during a run starts a fresh run.

The obstacle course uses the same three hills after the meadow. Their positions and heights are in `hills.js`. The grade eases to zero at flat joins. The ground grade adjusts the target running pace by up to 12% in either direction. The existing surface acceleration and braking still govern how quickly the runner reaches that pace.

### Compare surfaces

After the grass opening, **Mixed trail** cycles through sand, snow, ice and grass in 112-metre sections. The ground texture shows the next section as it comes into view. The label above the valley identifies the surface beneath the dinosaur, alongside its actual speed in metres per second.

Use the **Trail** menu to run entirely on one surface. Your choice carries over when you restart. Switch surfaces during a run to feel the transition at your current speed. To compare from a standing start, select a surface and press **R**. Check **Ease pace** to aim for 80% of that surface's running pace, then uncheck it to accelerate again.

| Surface | Target pace | Acceleration (px/s²) | Braking (px/s²) | Grounded stamina recovery |
| --- | ---: | ---: | ---: | ---: |
| Grass | 100% | 240 | 240 | 30 points/s |
| Sand | 78% | 170 | 130 | 15 points/s |
| Snow | 100% | 65 | 240 | 30 points/s |
| Ice | 100% | 34 | 18 | 30 points/s |

The percentages are relative to the normal pace at the same distance. Edit **Surface tuning** in `game.js` to adjust them. Each grounded physics step moves the actual speed toward the target. During a jump the dinosaur carries its horizontal speed until landing. Gravity stays at the same setting throughout the course. Distance scoring, approaching crystals and the moving ground all use the distance travelled at the actual speed.

### Tune the jump

Open `game.js` in a text editor and find **Jump tuning** at the top.

| Setting | Default | Effect when increased on its own |
| --- | --- | --- |
| `MIN_TAKEOFF_SPEED` | 140 px/s upward | Higher minimum jump |
| `TAKEOFF_SPEED` | 223 px/s upward | Higher full jump |
| `FULL_HOLD_MS` | 150 ms | Longer hold to reach full height |
| `GRAVITY` | 510 px/s² downward | Lower peak and earlier landing |

Save the file and reload the game after changing a value. Keep the settings positive and the minimum speed below the full speed.

The hold adds upward speed at takeoff to the vertical motion the dinosaur already has from running along the slope. With enough stamina, releasing halfway through the hold adds halfway between the minimum and maximum speeds. In the air, `updateJump()` reduces upward speed by `GRAVITY × STEP_SECONDS` each tick, then uses the average of the old and new speeds to move the feet. On the first tick where the falling feet meet the trail, foot height matches the local ground. The dinosaur then follows the slope at its current horizontal speed.

`advanceTo()` counts elapsed time in steps of 1/120 second. The browser draws as often as it can and runs the number of physics steps due. On flat ground a full jump peaks about 49 artwork pixels above the ground and lands 105 steps (0.875 seconds) after takeoff.

### Tune stamina

Every run starts with 100 stamina. Find **Stamina tuning** near the top of `game.js`, edit these values, save and reload.

| Setting | Default | Controls |
| --- | --- | --- |
| `SMALL_JUMP_COST` | 8 points | Cost of the shortest tap |
| `FULL_JUMP_COST` | 24 points | Cost of a fully charged jump |
| `RECOVERY_DELAY_SECONDS` | 0.4 seconds | Grounded time after landing before recovery begins |
| `RECOVERY_PER_SECOND` | 30 points/s | Base refill speed while grounded, multiplied by the surface's recovery scale |

Jump cost scales with hold time and is deducted once at takeoff. With 16 points left, a full hold spends those 16 points and adds a half-strength jump impulse (181.5 px/s). Below 8 points, the dinosaur stays grounded and the bar briefly shows **Too tired to jump**. Recovery stops at 100. Set jump costs between 0 and 100, with the full jump cost at least as large as the small jump cost.

### Source files

- `index.html` contains the game canvas, controls and scoreboard.
- `game.js` handles input, jump physics, obstacle spacing, collisions, scoring and restart.
- `study-data.js` stores playtest assignments and measurements and exports the CSV. `study-ui.js` runs the two rounds and their surveys.
- `hills.js` defines the repeating ground profile and its grade.
- `art.js` draws the original dinosaur, crystals, scenery and icons.
- `styles.css` controls layout. The `assets` folder contains the local fonts, their licences and the footprint icon.
