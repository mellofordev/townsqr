# The look

The validator reads text. This is what only eyes can check. Do it every time the figure changes.

This copy has no automated look script (upstream's installed a browser from npm). Use a browser this session already has, such as a preview or browser tool, on the page `build.mjs` wrote. With none, use "Without a browser" at the end.

## The pictures

Four parameters in the address make every picture, in any browser; join two with `&`:

- `?w=240` narrows the page to 240px, the size of a thumbnail.
- `?at=x,y` holds the pointer at a point of the 400 × 320 viewBox, for tools that cannot hover. x runs right and y down from the viewBox's top-left. Take the point from your figure: the screen point `P(x, y, z)` of the part you want answered, rounded. Work it out from your camera, or log it once from `mount` while you look and remove the log afterwards.
- `?intensity=` sets the slider, from 0 to 1, before the figure mounts.
- `?theme=light` or `?theme=dark` sets the theme.

| Shot | Picture | Address |
| --- | --- | --- |
| `rest` | full size, at rest | `hairline-<name>.html` |
| `answer` | full size, answering | `hairline-<name>.html?at=<x>,<y>` |
| `small` | 240px, at rest | `hairline-<name>.html?w=240` |
| `small-answer` | 240px, answering | `hairline-<name>.html?w=240&at=<x>,<y>` |
| `low` | slider at 0, pointer at the figure's edge | `hairline-<name>.html?intensity=0&at=<x>,<y>` |
| `high` | slider at 1, pointer at the figure's edge | `hairline-<name>.html?intensity=1&at=<x>,<y>` |
| `dark` | dark theme, answering | `hairline-<name>.html?theme=dark&at=<x>,<y>` |
| `light` | light theme, answering | `hairline-<name>.html?theme=light&at=<x>,<y>` |

Keep the window at least 800 × 900; `?w=240` narrows the page, not the window. Wait 1.5 seconds after loading before each picture: strokes fade over 260ms, tweens take 700ms and springs about a second. Check the console on every picture.

## What to see

Answer each with yes or no. A no is fixed in the figure before anything is handed over.

1. **The silhouette reads at 240px.** For each kind of part, point in the `small` picture to the features you named for it in the concept (`concepts.md`, step 2). A part that shows none of them there is a no, however it looks at full size.
2. **Rest is a composition** (rule 05). Not flat, not empty, not a regular grid; something is bright where the eye should start.
3. **The answer falls off with distance, or spreads out from the pointer** (rules 02 and 03). Not everything at once, and not one part alone.
4. **Nothing flickers** (rule 01). With the pointer held on a part that moves when touched, the drawing comes to rest. The hit test picks from the rest pose or the target, never from the pose on screen.
5. **Bright outside, dim inside** (rule 09). Every solid is a silhouette and one crease; no vertical corner is drawn; no corner is sharp.
6. **Nothing shows through** (rule 06). No far edge crosses a near solid; no guide crosses its own plate.
7. **One highlight** (rule 04). At rest, one bright mark says where to start. When the pointer chooses, the bright goes to what it chose and the rest mark gives it up. A stroke or a dot, never a fill.
8. **The read-out names what is under the pointer**, in a few characters, and says `rest` at rest.
9. **Nothing leaves the frame.** At `?intensity=0` and `?intensity=1`, with the pointer at the figure's edges, every part stays inside the plate, strokes included. The rest pose should cover roughly a third of the frame; under a quarter is too small.
10. **Both themes.** In `?theme=dark` and `?theme=light`, nothing vanishes and nothing is left the wrong colour.
11. **No words** (rule 10). Nothing in the drawing is a letter, a digit, an arrow or an icon, unless a glyph built as a solid is the figure's whole subject.
12. **The page is clean.** No line under the stage reporting an error, and nothing on the console.
13. **An empty state says something is missing.** Only for an empty state: in the smallest picture, at rest, with no read-out, can you say what the object would hold and that it holds none?

To judge weight, build an example the same way and compare: `node <skill folder>/build.mjs <skill folder>/examples/terrain.js`.

## Without a browser

Answer the same questions from the code, each with the line that makes it true: the rest values for 2, the falloff or stagger for 3, the hit test for 4, the paint order for 6. Then say at hand-over, in these words, that the figure was **not looked at in a browser**. Do not skip the list and do not guess a yes.
