# Own Query language by default, raw mode optional

`packages/query` parses the Query into an AST and compiles it per Source, applying client-side what a Source cannot do (for example Danbooru's free tag limit). The frontend uses the same package to validate and highlight terms. Aliases and implications are read from the Source's tag data. Power users can enable raw mode to send the Source's own syntax untouched. Safe mode is applied by the backend after compilation in both modes.
