# toon

Reads and writes [TOON](https://github.com/toon-format/spec) 4.4, and turns JSON text into the same values and back. The
output is byte for byte that of `@toon-format/toon` 4.4.0 with its default options.

```blood
let value = toon.Value.from_json("{\"id\":1,\"tags\":[\"a\",\"b\"]}")?
toon.encode(value)                       // id: 1
                                         // tags[2]: a,b
toon.decode("id: 1")?.to_json()          // {"id":1}
toon.decode("a: 1\na: 2")?               // fails with toon.Error { line: 2, .. }
```

- `encode_printable` also quotes and escapes DEL and the C1 controls, for text that a terminal shows.
- There are no options: the encoder writes commas and two spaces a level, and the decoder is strict. The decoder still
  reads headers that declare tabs or pipes.
- Numbers are `f64`. The decoder keeps a number past that range as text; JSON gives `null`, as JavaScript does.
- Objects keep the order of their keys. JavaScript moves keys like `"1"` to the front, so there the order can differ.
- `decode` refuses more than 128 levels, and so does `Value.from_json`.

`fixtures/` holds the specification's cases, from its tag `v4.4.0`, under the license in that folder; only their JSON
layout is changed. The tests skip the 77 that need a missing option: non-strict decoding, another indentation, or another
delimiter for the encoder.
