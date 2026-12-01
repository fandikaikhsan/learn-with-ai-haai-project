import { aiConfiguration } from "@/lib/ai-server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json(
    { configured: Boolean(aiConfiguration().apiKey) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
