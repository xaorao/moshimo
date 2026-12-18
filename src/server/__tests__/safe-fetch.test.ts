import { describe, expect, it } from "vitest";
import { isPrivateAddress, isPublicUrl } from "../safe-fetch";
import { checkLinks } from "../build";

describe("link checks cannot reach private networks", () => {
  it("classifies private and public addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
  });
  it("rejects internal and odd URLs", async () => {
    for (const u of ["http://169.254.169.254/latest/meta-data", "http://localhost:3311/api/me", "http://127.0.0.1/", "file:///etc/passwd", "http://user:pw@example.com/", "http://example.com:8080/", "http://[::1]/", "http://metadata.google.internal/"]) {
      expect(await isPublicUrl(u)).toBeNull();
    }
  });
  it("never reports internal URLs as alive and only checks new links", async () => {
    const program = `x = Source("a", "http://127.0.0.1:3311/api/me")\ny = Source("b", "http://169.254.169.254/")`;
    const r = await checkLinks(program, `x = Source("a", "http://127.0.0.1:3311/api/me")`);
    expect(r.dead).toEqual(["http://169.254.169.254/"]);
    expect(r.program).toContain("http://127.0.0.1:3311/api/me");
  });
});
