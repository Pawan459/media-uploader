# media-uploader

Copies a file from a URL into S3-compatible storage, in parallel parts, without ever holding the whole file in memory. Node.js and TypeScript.

<picture>
  <source media="(min-width: 801px) and (prefers-color-scheme: dark)" srcset="docs/lost-part-dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/lost-part-narrow-dark.svg">
  <source media="(max-width: 800px)" srcset="docs/lost-part-narrow-light.svg">
  <img alt="Two recorded uploads of a 24.1 MB file in five parts, with a slow part 1. Before: success is reported at 1.7 seconds, part 1 arrives at 2.9 seconds and is refused with 404, and 18.9 MB are stored. After: success is reported at 2.7 seconds, when part 1 has arrived, and all 24.1 MB are stored." src="docs/lost-part-light.svg" width="100%">
</picture>

The upload once reported success while a fifth of the file was missing. These are two recorded runs against MinIO, an S3-compatible server, with a slow connection for part 1.

## What went wrong

The uploader keeps a list of the parts still on their way, so it knows when to go on. After waiting for **one** part to finish, it took **all** of them off the list. A slow part was then waited for by nobody. The file was completed without it, the call returned success, and when the part landed 1.3 seconds later the store refused it: 404, no such upload. All 28 tests were green, because in the tests no part was ever slow.

The [fix](https://github.com/Pawan459/media-uploader/commit/ab6b3c2) lets each part leave the list only when it has settled itself. Four new tests decide in which order the parts finish, so the slow case is now checked every time:

- the file completes only after the slowest part, with every part in order
- never more parts open than the limit allows
- a late failure waits for the open parts, then aborts once, so nothing is left behind in the store
- part number and upload id go as parameters, not inside the key

**See it yourself**, no storage needed:

```bash
git clone https://github.com/Pawan459/media-uploader && cd media-uploader && pnpm install
npx tsx lost-part.mts                                     # stored 24.1 MB (identical)
git checkout d377287 -- src && npx tsx lost-part.mts      # stored 18.9 MB (not the same file)
git checkout main -- src
```

## How it is built

| Part | Why |
| --- | --- |
| [Strategy factory](src/strategies/strategy-factory.ts) | Below 5 MB one PUT is enough. Above it, or when the size is unknown, the file goes in parts |
| [Multipart strategy](src/strategies/multipart.strategy.ts) | At most 3 parts of 5 MB on their way at once, so memory stays flat however large the file is |
| [Single PUT strategy](src/strategies/single-put.strategy.ts) | Counts bytes while streaming and stops at the size limit, even when the source did not tell its size |
| [Logging decorator](src/strategies/decorators/logging.decorator.ts) | Logs around any strategy without touching it |
| [Typed errors](src/errors/error.ts) | Too large, wrong type and a failing source are different problems for the caller |

## Use it

```ts
const media = new Media({
  s3Endpoint: "http://localhost:9000",
  s3Region: "us-east-1",
  bucket: "dummy-bucket",
  accessKeyId: "dummy-user",
  secretAccessKey: "dummy-password",
});

const key = await media.uploadUrl({
  sourceUrl: "https://example.com/film.mp4",
  destinationDir: "videos",
  maxFileSize: 50 * 1024 * 1024,
});
```

`docker compose up -d` starts a local store, `pnpm start` copies the sample files into it, `pnpm test` runs the 32 tests.

BSD 3-Clause. Written by [Pawan Yadav](https://github.com/Pawan459).
