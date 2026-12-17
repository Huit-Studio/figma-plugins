# Huit Image Import

A Figma plugin that puts images, and text from a CSV, into the layers they belong to. It takes a zip, loose images and CSV files, in any mix.

## Install (once per person)
1. Download the `plugin` folder from this repo.
2. In the Figma desktop app: Plugins > Development > Import plugin from manifest, and pick `plugin/manifest.json`.
3. Run it from Plugins > Development > Huit Image Import.

After that it updates itself. Each time it opens it loads the current version from the `main` branch of this repo. The version and what changed show at the bottom of the window. With no connection it runs the copy built into the folder.

## How a file finds its layer
1. `frames.json` in the zip, if there is one: `{ "file.jpg": { "id": "1:2", "slot": "Layer name" } }`.
2. A layer with the same name as the file. Numbers in front (`001 `), the extension, case and punctuation are ignored.
3. In "Fill the selected layers" mode, the next selected layer, left to right and top to bottom.
4. With "Place images that match no layer on the canvas" on, a new frame at the image's size, to the right of the page content.

Select a frame first to limit name matching to it. With nothing selected the whole page is searched.

JPG, PNG and GIF, up to 4096 px on the long side (Figma's limit).

## SVG

An SVG is not flattened: it is placed inside the layer it matches as editable layers, scaled to fit. Text stays text, and its weight and letter spacing are restored from the SVG (Figma's own importer drops both). Groups keep the names of their `id` attributes. The matching layer must be a frame. Importing the same file again replaces the earlier copy.

## Sending edits back

Every SVG the plugin imports remembers where its named groups and its text started. The **Send back** tab lists what changed since, for the selection or the whole page:

- each named group (a `<g id>` in the SVG): how far it moved and how much it was scaled, in the SVG's own pixels, or that it was hidden or deleted
- each text that was reworded: the words before and after, with the lines of one group joined

The main button copies the edits, to paste in the tool that made the SVGs. **Save as a file** writes the same thing as a JSON file. If the SVG's root carries a `data-studio` attribute with JSON, it is passed through untouched, so the tool can tell which frame is which. SVGs like that are placed on the canvas at full size when no layer matches.

Rotation, colors and new layers are not written. The tab warns when it sees one of them. SVGs imported before v1.4 have no record: import them again first.

## Pasting frames

In place of a zip, the Import tab takes a paste: JSON of the form `{ "frames": [{ "name": "01 Hook.svg", "svg": "<svg ...>" }] }`.

## CSV

**To say which image goes where.** Columns `file` and `layer` (or `id`). Drop it together with the images, or put it in the zip. See `examples/mapping.csv`.

**To fill frames with content.** Every column is a layer name. Select the frames to fill, then drop the CSV: each row fills one frame, left to right and top to bottom. Text goes into text layers. A cell with an image file name fills the layer of that name with that image, if the image is dropped with the CSV. Select a single frame and it is copied for every extra row. An empty cell clears the text. See `examples/content.csv`.

Comma, semicolon and tab separated files all work.

## Releasing an update
1. Change `app/main.js` (the Figma side) or `app/ui.html` (the window).
2. Raise `version` in `app/version.json` and say what changed in `notes`.
3. Run `python3 image-import/build.py` so the built-in copy in `plugin/` matches.
4. Push to `main`. Everyone has the update the next time they open the plugin. GitHub can take about five minutes to serve the new files.

Whatever is on `main` runs in people's Figma files, so only merge what you would install yourself.

If `shell.js`, `plugin/loader.html` or `plugin/manifest.json` change, raise `SHELL` in `shell.js` and `minShell` in `version.json`. People then see a note to download the folder again.
