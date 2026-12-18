import { rateLimit } from "@/server/limits";
import { generateAuthenticationOptions, verifyAuthenticationResponse, type AuthenticationResponseJSON } from "@simplewebauthn/server";
import { docs } from "@/server/docs";
import { publicUser, setSession, type User } from "@/server/session";
import { rememberChallenge, rp, takeChallenge } from "@/server/webauthn";

export async function POST(req: Request) {
  const limited = rateLimit(req, "auth", 30, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { step?: "options" | "verify"; response?: AuthenticationResponseJSON };
  const site = rp(req);
  if (!site) return Response.json({ error: "Sign-in is not set up on this server yet." }, { status: 503 });
  const { rpID, origin } = site;
  if (body.step === "options") {
    const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
    await rememberChallenge(options.challenge, "login");
    return Response.json(options);
  }
  if (body.step === "verify" && body.response) {
    const ch = await takeChallenge<{ c: string }>("login");
    if (!ch) return Response.json({ error: "Sign-in timed out. Try again." }, { status: 400 });
    const link = await docs().get<{ id: string; userId: string }>("creds", body.response.id);
    const user = link ? await docs().get<User>("users", link.userId) : null;
    const cred = user?.credentials.find((c) => c.id === body.response!.id);
    if (!user || !cred) return Response.json({ error: "This passkey is not known here. Create an account first." }, { status: 400 });
    try {
      const v = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: ch.c,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: { id: cred.id, publicKey: new Uint8Array(Buffer.from(cred.publicKey, "base64url")), counter: cred.counter, transports: cred.transports },
        requireUserVerification: false,
      });
      if (!v.verified) return Response.json({ error: "The passkey could not be verified." }, { status: 400 });
      await docs().update<User>("users", user.id, (cur) => (cur ? { ...cur, credentials: cur.credentials.map((c) => (c.id === cred.id ? { ...c, counter: v.authenticationInfo.newCounter } : c)) } : cur));
      await setSession(user.id);
      return Response.json({ user: publicUser(user) });
    } catch (err) {
      console.error("passkey login failed", err);
      return Response.json({ error: "The passkey could not be verified. Try again, or use a different passkey." }, { status: 400 });
    }
  }
  return Response.json({ error: "Unknown step." }, { status: 400 });
}
