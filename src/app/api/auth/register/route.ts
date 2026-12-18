import { rateLimit } from "@/server/limits";
import { generateRegistrationOptions, verifyRegistrationResponse, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { docs, newId } from "@/server/docs";
import { publicUser, setSession, type User } from "@/server/session";
import { rememberChallenge, rp, takeChallenge } from "@/server/webauthn";

export async function POST(req: Request) {
  const limited = rateLimit(req, "auth", 20, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { step?: "options" | "verify"; name?: string; response?: RegistrationResponseJSON };
  const site = rp(req);
  if (!site) return Response.json({ error: "Sign-in is not set up on this server yet." }, { status: 503 });
  const { rpID, origin } = site;
  if (body.step === "options") {
    const name = String(body.name ?? "").trim().slice(0, 60);
    if (name.length < 2) return Response.json({ error: "Choose a name of at least 2 characters." }, { status: 400 });
    const userId = newId(12);
    const options = await generateRegistrationOptions({
      rpName: "Moshimo",
      rpID,
      userName: name,
      userDisplayName: name,
      userID: new TextEncoder().encode(userId),
      attestationType: "none",
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    });
    await rememberChallenge(options.challenge, "register", { uid: userId, name });
    return Response.json(options);
  }
  if (body.step === "verify" && body.response) {
    const ch = await takeChallenge<{ c: string; uid: string; name: string }>("register");
    if (!ch || typeof ch.uid !== "string" || !/^[A-Za-z0-9_-]{8,}$/.test(ch.uid) || typeof ch.name !== "string") return Response.json({ error: "The sign-up timed out. Start again." }, { status: 400 });
    try {
      const v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: ch.c, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false });
      if (!v.verified) return Response.json({ error: "The passkey could not be verified." }, { status: 400 });
      const cred = v.registrationInfo.credential;
      if (await docs().get("creds", cred.id)) return Response.json({ error: "This passkey is already registered. Sign in instead." }, { status: 409 });
      if (await docs().get("users", ch.uid)) return Response.json({ error: "The sign-up timed out. Start again." }, { status: 409 });
      const user: User = { id: ch.uid, name: ch.name, createdAt: new Date().toISOString(), credentials: [{ id: cred.id, publicKey: Buffer.from(cred.publicKey).toString("base64url"), counter: cred.counter, transports: cred.transports }] };
      await docs().put("users", user);
      await docs().put("creds", { id: cred.id, userId: user.id });
      await setSession(user.id);
      return Response.json({ user: publicUser(user) });
    } catch (err) {
      console.error("passkey registration failed", err);
      return Response.json({ error: "The passkey could not be verified. Try again, or use a different passkey." }, { status: 400 });
    }
  }
  return Response.json({ error: "Unknown step." }, { status: 400 });
}
