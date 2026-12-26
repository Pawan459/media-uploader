// Run from the root of github.com/Pawan459/media-uploader:
//   git checkout d377287 && npx tsx lost-part.mts   (before the fix)
//   git checkout ab6b3c2 && npx tsx lost-part.mts   (after the fix)
// A 23 MiB file is served locally. The store keeps parts in memory. Part 1 is the slow one: it lands half a
// second after the last part, whatever the speed of the machine.
import http from "node:http";
import crypto from "node:crypto";
const { MultipartStrategy } = await import("./src/strategies/multipart.strategy.ts");

const file = crypto.randomBytes(23 * 1024 * 1024);
const server = http.createServer((_, res) => res.end(file)).listen(0);
await new Promise((r) => server.once("listening", r));
const { port } = server.address() as { port: number };

const last = Math.ceil(file.length / (5 * 1024 * 1024)); // 5 parts of up to 5 MiB
let lastLanded = () => {};
const afterLast = new Promise<void>((r) => (lastLanded = r)).then(() => new Promise<void>((r) => setTimeout(r, 500)));
const parts = new Map<number, Buffer>();
let stored: Buffer | undefined;
const partOf = (p: any) => p.PartNumber ?? Number(/partNumber=(\d+)/.exec(p.Key)![1]);
const s3: any = {
  CreateMultipartUpload: async () => ({ UploadId: "u1" }),
  UploadPart: async (p: any) => {
    const n = partOf(p);
    await (n === 1 ? afterLast : new Promise((r) => setTimeout(r, 50)));
    parts.set(n, Buffer.from(p.Body));
    if (n === last) lastLanded();
    return { ETag: `"${n}"` };
  },
  // Like S3: the object is made of the parts named in this call and nothing else.
  CompleteMultipartUpload: async (p: any) => {
    stored = Buffer.concat(p.MultipartUpload.Parts.map((x: any) => parts.get(x.PartNumber)!));
  },
  AbortMultipartUpload: async () => {},
};

const mb = (n: number) => (n / 1e6).toFixed(1) + " MB";
let said = "success";
await new MultipartStrategy()
  .uploadFile({ sourceUrl: `http://localhost:${port}/`, s3, bucket: "b", key: "k", contentType: "video/mp4", maxFileSize: 1e9 } as any)
  .catch((e: Error) => { said = "error: " + e.message; });
console.log("sent  ", mb(file.length));
console.log("said  ", said);
console.log("stored", stored ? mb(stored.length) : "nothing", stored?.equals(file) ? "(identical)" : "(not the same file)");
server.close();
