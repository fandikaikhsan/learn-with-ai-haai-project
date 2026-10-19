import { NextResponse } from "next/server";

export async function readJsonRequest(
  request: Request,
  limit = 128000,
): Promise<unknown> {
  const fail = (error: string, status: number) =>
    NextResponse.json({ error }, { status });
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (
        new URL(origin).host !==
        (request.headers.get("host") ?? new URL(request.url).host)
      )
        throw new Error();
    } catch {
      throw fail("This request must come from the learning app.", 403);
    }
  }
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw fail("Expected a JSON request.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw fail("Please provide a request.", 400);
  const decoder = new TextDecoder();
  let raw = "",
    bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw fail("The request is too long.", 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } catch (error) {
    if (error instanceof Response) throw error;
    throw fail("Could not read the request. Please try again.", 400);
  }
}
