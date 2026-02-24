declare module "pg-copy-streams" {
  import { Readable, Writable } from "stream";
  import type { Submittable } from "pg";

  interface CopyToQueryStream extends Readable, Submittable {}
  interface CopyFromQueryStream extends Writable, Submittable {}

  export function to(query: string, options?: object): CopyToQueryStream;
  export function from(query: string, options?: object): CopyFromQueryStream;
}
