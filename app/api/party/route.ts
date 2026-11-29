import { createParty, errorResponse, HttpError, toPublic } from "@/lib/party";

export async function POST(req: Request) {
  try {
    const pin = process.env.HOST_PIN;
    if (pin) {
      const body = (await req.json().catch(() => ({}))) as { pin?: string };
      if (body.pin !== pin) throw new HttpError(401, "Wrong host PIN", { needPin: true });
    }
    const party = await createParty(req);
    return Response.json({ code: party.code, hostToken: party.hostToken, party: toPublic(party, true) });
  } catch (e) {
    return errorResponse(e);
  }
}
