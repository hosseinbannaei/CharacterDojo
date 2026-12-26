# Doll authoring and MCP

In CharacterDojo, choose **Procedural** under **Body & Loadout**, then **Doll**. Change each floating arm independently and use the skirt controls to shape the garment. Use the face toggle to check the separate projected eyes against the face surface.

In Head Lab, load **Doll** to edit the head with viewport handles. Turn off **Mirror Symmetry** to make a sided edit. In Hair Lab, select **Doll**, click **Edit Doll Hair**, select a guide, and drag its points in Front or Profile. In the character editor, equip the locally saved Head Lab and Hair Lab recipes. Use **Behavior & Export** to save and reopen the full character. In Playtest, **F** previews the Doll's assigned action.

## Connect an MCP client

From CharacterDojo, build the runtime with `npm run build:runtime`. Create a directory for character documents. Configure your MCP client to launch `node` with the absolute path to `scripts/doll-mcp.mjs` and the absolute path to that output directory as its two arguments. This keeps stdout reserved for the MCP protocol.

- `create_doll_variant` accepts an ID and one of `scout`, `heavy`, or `specter`, with an optional name, seed, and typed overrides. It writes an editable `<id>.character.json` document and rejects an existing ID.
- `read_character` opens and validates a document in the configured directory by ID. Open the JSON in **Behavior & Export** to continue editing it in CharacterDojo.

Run `npm run mcp:doll:smoke` to create, reopen, and animate the three variants in a temporary directory. Add `-- <existing-directory>` to keep the three generated documents for inspection.
