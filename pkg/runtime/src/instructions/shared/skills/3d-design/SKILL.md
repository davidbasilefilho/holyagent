---
name: 3d-design
description: "@catalog"
---

# 3D Design

## Aim and tools

Everything serves the aim of the work, whether it is a game, a scene, a product shot, or a print. Settle how the model will be used before building it: seen once in a still, seen from all sides, played in a game, animated, or printed. A render from one angle can look finished while the model cannot be used; a character with 1.4 million triangles fails in a game where a main character uses about 50,000.

Three.js is lighter and faster for simple scenes and previews. Blender gives more control over form, material, light, physics, and later changes. Start with rough blocks for proportion, layout, camera, and timing, and add detail only after those hold. A quick Three.js preview of a scene meant for Blender shows whether the timing works within minutes.

Weigh heavy technical work against the aim before starting it. Writing a simulation tool from scratch once produced the best water, but it took five hours and 55 GB of disk space. Blender also uses a lot of memory, so build scenes with that limit in mind and close Blender processes afterward.

## Ideas, references, and outside assets

Left to default habits, you repeat favourite motifs, such as putting bells everywhere. Choose an idea that belongs to the work, try a few options that differ in form rather than colour alone, and keep unusual choices only where they serve the aim. Ideas built around play in space work well, such as a room that is small and then giant, or a book page that turns under the player.

References decide much of the result, and pictures from every side give a better model than words. Generated references introduce their own mistakes, such as a car 6 percent too long or six wheel nuts instead of five, so check generated references for real objects against real measurements first. A picture pasted onto a shape is not a 3D model.

An existing asset made by a person is sometimes a better answer than building a new model. Use models and textures made by others only under a license that allows it, and state that they were used.

## Mesh and real-time geometry

It is easy to get the rendered look right while getting the underlying geometry wrong. Good renders can hide edges that wander around the form, overly dense meshes, parts sticking through each other, gaps closed with a loose cube, misaligned buttons, and bent reflections.

Inspect the mesh as well as the rendered picture. Check the wireframe, verify how edges run around eyes, mouths, and joints on models that will move, and inspect smooth surfaces such as car bodies under striped lighting, where a bend in the stripes shows a bump.

For real-time use, bake detail into textures over a light mesh to keep the look within budget. Three models of 2 to 19 million triangles kept their appearance when reduced to 50,000 triangles each and ran in a browser.

## Review and iteration

A model improves by rendering it from several sides and close up, naming what is wrong, and fixing those faults. One dragon took 172 inspections. A separate reviewer that only judges finds mistakes the maker overlooks.

Living beings are harder than machines and buildings, especially limbs, faces, hands, weight in movement, and people in the background. Water and other fluids look fake most easily. Inspect these areas first.

Judge what will be played by playing it, and judge what will be animated by watching it move, not from stills. A recording of a person playing and talking is good feedback.

Most quality comes in the first full round. Three later rounds of polishing can cost four times as much and lose what was already good, such as scales becoming softer or a thinner nose cutting into the cheeks. Thorough fixing and stopping early pull apart, and side-by-side comparison against the aim decides: keep every version, compare it directly with the previous one, and stop polishing once a round adds no gain the aim needs.
