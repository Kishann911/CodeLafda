# Credits

Everything the game ships that somebody else made, with its licence.

## Office: textures and models

From [Poly Haven](https://polyhaven.com), all [CC0 1.0](https://polyhaven.com/license). They were resized, recoloured and
packed by `tools/textures.mts` and `tools/models.mts` into `public/world`.

| Used for | Asset |
| --- | --- |
| Concrete floor | [concrete_floor_worn_001](https://polyhaven.com/a/concrete_floor_worn_001) |
| Plaster | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) |
| Brick | [red_brick_03](https://polyhaven.com/a/red_brick_03) |
| Oak | [oak_veneer_01](https://polyhaven.com/a/oak_veneer_01) |
| Floor boards | [laminate_floor_02](https://polyhaven.com/a/laminate_floor_02) |
| Tiles | [long_white_tiles](https://polyhaven.com/a/long_white_tiles) |
| Fabric | [poly_wool_herringbone](https://polyhaven.com/a/poly_wool_herringbone) |
| Leather | [brown_leather](https://polyhaven.com/a/brown_leather) |
| Paving | [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008) |
| Sofa, armchair, desk lamp | [sofa_02](https://polyhaven.com/a/sofa_02), [modern_arm_chair_01](https://polyhaven.com/a/modern_arm_chair_01), [desk_lamp_arm_01](https://polyhaven.com/a/desk_lamp_arm_01) |
| Fire extinguisher, camera, plant, boxes | [korean_fire_extinguisher_01](https://polyhaven.com/a/korean_fire_extinguisher_01), [security_camera_01](https://polyhaven.com/a/security_camera_01), [potted_plant_04](https://polyhaven.com/a/potted_plant_04), [cardboard_box_01](https://polyhaven.com/a/cardboard_box_01) |

The carpet, raised floor, terrazzo and metal textures, the other furniture, the building, the city, the posters and the
screens are drawn or built by this project's own code.

## People

Bodies, skins, hair, eyes, shoes and clothes come from [MakeHuman](https://static.makehumancommunity.org) and its system
assets, released as CC0 in September 2020 by Data Collection AB, Joel Palmius and Jonas Hauquier. `tools/people.mts`
turns them into the small rigged set in `public/world`. All movement is computed by the game.

## Type

Under the [SIL Open Font License 1.1](https://openfontlicense.org), as Latin subsets in `public/fonts`:

- [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) for the interface
- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) for code and clocks
- [Caveat](https://github.com/googlefonts/caveat) for handwriting

## Sound

Every sound is synthesised in the browser by `sound/`. There are no recordings. Standups are read aloud with the voices
already on your device.

## Code

[three.js](https://threejs.org), [React](https://react.dev), [Next.js](https://nextjs.org),
[CodeMirror](https://codemirror.net), [PartyServer and PartySocket](https://github.com/cloudflare/partykit) and
[meshoptimizer](https://github.com/zeux/meshoptimizer), all MIT or ISC. The full list is in `package.json`.
