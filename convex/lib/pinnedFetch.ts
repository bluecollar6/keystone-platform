"use node";

import { request } from "node:https";
import { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * One https GET that connects to an address already looked up and checked,
 * rather than letting the request look the name up again. Without this, a
 * site could answer the safety check with a public address and the real
 * request a moment later with a private one ("DNS rebinding").
 *
 * The certificate is still checked against the site's name, so pinning the
 * address does not weaken https. The answer is a standard Response, so the
 * caller reads it like any fetch. `timeoutMs` covers the whole request,
 * including reading the body.
 */
export function pinnedFetch(
  url: string,
  init: { headers: Record<string, string>; timeoutMs: number },
  address: { address: string; family: number },
): Promise<Response> {
  const target = new URL(url);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        protocol: "https:",
        hostname: target.hostname,
        port: 443,
        path: `${target.pathname}${target.search}`,
        method: "GET",
        servername: target.hostname,
        // A fresh connection every time: a pooled one may have been opened to a different address.
        agent: false,
        headers: { ...init.headers, Host: target.host, "Accept-Encoding": "gzip, deflate, br" },
        lookup: (_host, options, callback) => {
          if ((options as { all?: boolean }).all) {
            (callback as unknown as (error: null, addresses: { address: string; family: number }[]) => void)(null, [address]);
          } else callback(null, address.address, address.family);
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = new Headers();
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
          else if (value !== undefined) headers.set(key, String(value));
        }
        res.on("close", () => clearTimeout(timer));
        if (status < 200 || status > 599) {
          res.resume();
          reject(new Error("The site answered strangely"));
          return;
        }
        if ([204, 205, 304].includes(status)) {
          res.resume();
          resolve(new Response(null, { status, headers }));
          return;
        }
        // Undo the compression here, so size limits count what is really read.
        const encoding = (headers.get("content-encoding") ?? "").toLowerCase();
        const unpack = encoding === "gzip" ? createGunzip() : encoding === "deflate" ? createInflate() : encoding === "br" ? createBrotliDecompress() : null;
        let body: Readable = res;
        if (unpack) {
          headers.delete("content-encoding");
          headers.delete("content-length");
          body = res.pipe(unpack);
          res.on("error", (error) => unpack.destroy(error));
        }
        resolve(new Response(Readable.toWeb(body) as ReadableStream<Uint8Array>, { status, headers }));
      },
    );
    const timer = setTimeout(() => req.destroy(new Error("The site took too long to answer")), init.timeoutMs);
    req.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    req.end();
  });
}
