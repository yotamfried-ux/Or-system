# Exercise demonstrations

`public/exercises/<slug>.gif` is a silent looping demonstration, `<slug>.png` its still first frame for people who
ask for reduced motion. `src/lib/demos.ts` matches them to catalog exercises by English or Hebrew name, so renaming
both names of an exercise unlinks its demonstration. A video the coach approved replaces it for trainees.

**Source.** Line drawings from the Flow exercise dataset (`ozansozuozgit/flow-exercise-dataset`, artwork CC0-1.0).
Its notice says the drawings were AI-generated and were not professionally certified. They were shaded, the working
muscles were coloured red, and the poses were assembled into loops for this project. No attribution is required.

Equipment is dark in every drawing, so that it stands apart from the figure (26 drawings had it white until 2026-12-28).
The body is drawn at one scale: 45 drawings had it up to half as large again until 2026-12-28. Where equipment above or beside
the person fills the picture (cables, pull-up bar, machines) the body stays somewhat smaller.
Browsers keep the files for a week: raise the number in `demoFile` (`src/lib/demo-file.ts`) whenever a picture changes.

**Not drawn one-to-one in the dataset.** These were assembled from neighbouring drawings and deserve a closer look by
the coach: hip thrust, quadruped hip extension, fire hydrant, clamshell, frog pump, B-stance deadlift, pike push-up, bird dog,
stability ball rollout, cat cow, seated figure four, child's pose, thoracic rotation, dumbbell floor press,
reverse crunch, cable woodchop. Cable pull-through is shown with
a band, and the one-arm dumbbell row with the free hand on the knee.
