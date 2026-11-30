import { accessParty, errorResponse, HttpError, normalizeCode, toPublic } from "@/lib/party";
import { kv } from "@/lib/store";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, { params }: Ctx) {
  try {
    const { code } = await params;
    const { party, host } = await accessParty(code, req);
    return Response.json(toPublic(party, host, req), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Host ends the party for everyone. */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const { code } = await params;
    const { host } = await accessParty(code, req);
    if (!host) throw new HttpError(403, "Only the host can end the party");
    await kv.del(`party:${normalizeCode(code)}`);
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
