# Green Long Enough

Is the walk light long enough for someone who walks slowly?

Stand on the sidewalk, time the walk light with your phone, and see where a slow walker would be when it turns red. If they are still in the road, the app fills in a letter you can send to your city.

It is for families who worry about a parent's daily route, senior centers, and neighborhood groups. Engineers already have signal timing calculators. This one starts from what a resident can measure without leaving the sidewalk.

## Try it

Live app: <https://hyeongukjeon.github.io/green-long-enough/>

There is nothing to install and no account.

1. Press **Try sample numbers** to see a result and a letter right away. The numbers are made up and labelled as a sample everywhere, including in the letter.
2. Press **Check a crossing** to do it yourself. The map opens on a mapped corner in New York. Tap a crossing, drag its two ends to the kerbs, and press **Use this length**.
3. No traffic light near you? Press **Practise with a pretend light** and time the signal in the picture.

## How it works

| Step | What happens |
|---|---|
| Length | Crossings come from OpenStreetMap. If one is mapped as a line, its ends are used. If it is a single point, the ends are placed square to the road using the mapped width, then the lane count, then a guess from the road type (the app says when it is a guess). You can also mark both kerbs or type the length. |
| Green time | Two taps: walk light on, steady red. Up to three times, and the middle one is used. |
| Result | Time needed = length ÷ walking speed + seconds before setting off. |
| Letter | A fixed form in English or Korean. You copy or print it. The app never sends anything. |

Each number is rounded to 0.1 before the next step, so anyone can redo the sums in the letter by hand and get the same answer. A test checks this over thousands of combinations.

## Where the numbers come from

| Number | Source |
|---|---|
| 0.77 m/s, average usual speed of 1,110 people aged 65 and over with limited mobility; 1.5% reached 1.2 m/s | [Western et al., Age and Ageing, 2025](https://academic.oup.com/ageing/article/54/12/afaf345/8371949) |
| 1.2 m/s, the speed crossings typically assume | Same study |
| 1.07 m/s (3.5 ft/s), US speed for pedestrian clearance time | [MUTCD 11th edition, section 4I.06](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part4.pdf) |
| US comparison in the letter: 3 ft/s from 6 ft behind the kerb, for the walk interval and clearance time together | MUTCD 4I.06, paragraph 14 (guidance) |
| Korean comparison in the letter: 1 s per metre plus 7 s, or down to 0.7 m/s plus 7 s in protected zones | [Seoul city, 16 October 2024](https://www.seoul.go.kr/news/news_report.do?nttNo=420933) (in Korean) |

## What it cannot tell you

- A length from the map can be off by about 1 m. The result page says whether that would change the answer.
- Some signals change their timing through the day or when a button is pressed. The app warns you when your times differ by more than 2 seconds.
- This is a resident's measurement, not an engineering survey. The letter says so.

## Privacy

There is no server. Measurements and saved crossings stay in your browser's local storage. A name typed into the letter is not stored. Opening the map contacts OpenFreeMap (map tiles) and Overpass (crossings). Pressing Search sends the text to Nominatim.

## Run it yourself

Needs Node.js 22 or newer. No API keys.

```
npm install
npm run dev
```

`npm test` runs the tests. `npm run build` writes a static site to `dist/`.

| Folder | Contents |
|---|---|
| `src/core` | Arithmetic, stopwatch, letter, OpenStreetMap parsing. No screen code, all tested |
| `src/ui` | The crossing picture, the map, data requests |
| `src/screens` | One file per screen |
| `art` | Blender scripts that make the street, the signal and the walker |

## Built with

Made for Syntax Hacks 2026. All the code was written during the hackathon, starting on 27 December 2026.

Not written by us:

- [MapLibre GL JS](https://maplibre.org/) draws the map
- [Turf.js](https://turfjs.org/) (`distance`, `bearing`, `destination`) measures on the map
- [Overpass](https://fontsource.org/fonts/overpass) typeface through Fontsource
- [Vite](https://vite.dev/), [TypeScript](https://www.typescriptlang.org/) and [Vitest](https://vitest.dev/) for building and testing
- [OpenFreeMap](https://openfreemap.org/) map tiles with OpenMapTiles
- Crossing and place data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), through Overpass API and Nominatim

The street, the signal and the walker were modelled by the scripts in `art/` and rendered with [Blender](https://www.blender.org/); [Pillow](https://python-pillow.org/) and [NumPy](https://numpy.org/) pack the results. No bought or downloaded models, textures or AI-generated images are used.

AI tools: the code, tests, Blender scripts and drafts of the text were written with Claude Code (Anthropic). Aside, an AI browser assistant, helped with research and planning. The app itself uses no AI. The letter is a fixed form, so its numbers are always the ones on screen.

## License

MIT, see [LICENSE](LICENSE). OpenStreetMap data is under the ODbL.
