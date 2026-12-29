# toon

Reads and writes [TOON](https://github.com/toon-format/spec) 4.4, and turns JSON text into the same values and back. It
has everything `@toon-format/toon` 4.4.0 has, with the same defaults, the same output byte for byte, and failures on the
same lines.

```blood
let value = toon.Value.from_json("{\"id\":1,\"tags\":[\"a\",\"b\"]}")?
toon.encode(value)                                  // id: 1
                                                    // tags[2]: a,b
toon.encode(value, toon.EncodeOptions { indent_size: 4, delimiter: .Tab })
toon.decode("id: 1")?.to_json()                     // {"id":1}
toon.decode("a: 1\na: 2")?                          // fails with toon.Error { line: 2, source: "a: 2", .. }
toon.decode("a: 1\na: 2", toon.DecodeOptions { strict: false })?.to_json()   // {"a":2}
```

## Changing values as they are written

`replace` shows each value with its key and path, from the root in, and gives a changed copy:

```blood
let safe = value.replace { key, value, path =>
    if key == "password" { .Omit }
    else if key == "zip" && value is .Text(zip) { .With(toon.raw_string("\"${toon.escape_string(zip)}\"") ?? .Null) }
    else { .Keep }
}
toon.encode(safe)
```

`raw_string` makes a value that is written as it is. It refuses text that would start a line with `#`, a comment.

## Without the whole document in memory

```blood
for line in toon.encode_lines(value) { std.sys.Stdio.write_out("$line\n")? }

let decoder = toon.Decoder.new()
while read_part()? is .Some(part) {                 // parts can end anywhere
    decoder.push(part)
    while decoder.next()? is .Some(event) { .. }    // .StartObject, .Key("id"), .Number(1.0), ..
}
decoder.finish()
while decoder.next()? is .Some(event) { .. }
```

A decoder can also fetch its lines, with `decoder.next_from({ => reader.next_line()? })?`.

## Coming from JavaScript

| `@toon-format/toon`                 | Here                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `encode`, `decode`, `encodeLines`   | `encode`, `decode`, `encode_lines`                                                  |
| `decodeFromLines`                   | `decode_lines` for a slice, `decode_from` for anything that gives a line at a time  |
| `decodeStreamSync`                  | `Decoder` with `next_from`                                                          |
| `decodeStream`                      | `Decoder` with `push`, `finish` and `next`, or `next_from` over a reader that waits |
| `indentSize`, `delimiter`, `strict` | The same fields in `EncodeOptions` and `DecodeOptions`                              |
| `replacer`                          | `Value.replace`, as an options struct cannot hold a closure that captures           |
| `undefined` from a replacer         | `.Omit`; `.Keep` and `.With(value)` are the other answers                           |
| `rawString`, `escapeString`         | `raw_string`, `escape_string`                                                       |
| `DELIMITERS`, `DEFAULT_DELIMITER`   | `Delimiter`; the default is `.Comma`, in `EncodeOptions`                            |
| `ToonDecodeError`                   | `Error`, with `line`, `source` and `message`; the messages differ                   |

What stays out, and why:

- The `indent` option: it is deprecated in favour of `indentSize`.
- An error's `cause`: a failure here has no other one behind it.
- The conversions of `Date`, `Map`, `Set`, `bigint` and `toJSON`, and the checks for unpaired surrogates and invalid
  delimiters: a `Value` cannot hold any of them, and `Value.from_json` refuses an unpaired surrogate.

What differs:

- `encode_printable`, or `printable: true`, also quotes and escapes DEL and the C1 controls, for text that a terminal
  shows.
- Numbers are `f64`. The decoder keeps a number past that range as text; JSON gives `null`, as JavaScript does.
- Objects keep the order of their keys. JavaScript moves keys like `"1"` to the front, so there the order can differ.
- `decode`, `Decoder` and `Value.from_json` refuse more than 128 levels.
- An array's declared length counts up to `u64`; `StartArray` gives a longer one as the largest.
- `Decoder.push` takes UTF-8 bytes and refuses invalid ones.

`fixtures/` holds the specification's cases, from its tag `v4.4.0`, under the license in that folder; only their JSON
layout is changed. The tests run all 564.
