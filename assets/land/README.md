# The land under the agent websites

Real pictures and heights of Batangas, used by `js/agent_land.js`.

| File | What it is |
| --- | --- |
| `wide.webp`, `wide-m.webp` | The province from above (computer, phone). The map is 1000 wide, as in `js/batangas_map_data.js`; the picture runs from x -160 to 1160 and y -170 to 790 |
| `near.webp`, `near-m.webp` | The same, sharper, for x 570 to 850 and y 120 to 400 (Lipa, Malvar, Tanauan and around) |
| `flat.webp` | The map itself, x 0 to 1000, y 0 to 748, for data savers and devices without 3D |
| `height.js` | Heights, 660 x 480, one byte each, every row kept as differences: metres = (value / 255)² x 2160 |
| `towns/*.webp` | A finished picture of each of the 34 towns and of the province (`batangas.webp`), drawn from this land by `js/agent_land.js` |

**Sources, both free to use with the credit line the pages show**
- Pictures: Copernicus Sentinel-2, 2025 to 2026, cloud-free parts joined, colours evened, hills lightly shaded.
  "Contains modified Copernicus Sentinel data 2025 to 2026".
- Heights: Copernicus DEM GLO-30. Drawn 1.7 times taller than real, so hills read from the air.

One point in the pictures is about 10 metres on the ground, so the camera never goes closer than a view about 10 km wide.
