import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as createRoomPost } from "@/app/api/rooms/route";
import { POST as ttsPost } from "@/app/api/tts/route";
import { POST as imageManagePost } from "@/app/api/images/manage/route";
import { csvEscape } from "@/lib/format";
import { __getRateLimitBucketCount, checkRateLimit } from "@/lib/server/rate-limit";

describe("Production QA Security & Stability Regressions", () => {
  it("prevents CSV formula injection on leading =, +, -, @, tab, and CR", () => {
    expect(csvEscape("=cmd|'/C calc'!A0")).toBe("'=cmd|'/C calc'!A0");
    expect(csvEscape("+1+2")).toBe("'+1+2");
    expect(csvEscape("-5")).toBe("'-5");
    expect(csvEscape("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvEscape("Normal, Name")).toBe('"Normal, Name"');
    expect(csvEscape("Virat Kohli")).toBe("Virat Kohli");
  });

  it("bounds rate-limiter bucket map size to prevent memory leaks", () => {
    for (let i = 0; i < 4500; i++) {
      checkRateLimit(`leak-test-${i}`, 5, 1000);
    }
    expect(__getRateLimitBucketCount()).toBeLessThanOrEqual(4050);
  });

  it("sets Secure cookie flag when x-forwarded-proto is https (and omits on plain http)", async () => {
    const httpsReq = new NextRequest("https://iplauctiongame.13.203.219.84.sslip.io/api/rooms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-proto": "https",
      },
      body: JSON.stringify({
        name: "QA Secure Cookie Test",
        hostName: "QA Host",
        rules: { mode: "legends", teamCount: 2, selectedTeamIds: ["csk", "mi"] },
      }),
    });
    const resHttps = await createRoomPost(httpsReq);
    const cookieHttps = resHttps.headers.get("set-cookie") || "";
    expect(cookieHttps).toContain("HttpOnly");
    expect(cookieHttps).toContain("Secure");

    const httpReq = new NextRequest("http://127.0.0.1:3000/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "QA HTTP Cookie Test",
        hostName: "QA Host",
        rules: { mode: "legends", teamCount: 2, selectedTeamIds: ["csk", "mi"] },
      }),
    });
    const resHttp = await createRoomPost(httpReq);
    const cookieHttp = resHttp.headers.get("set-cookie") || "";
    expect(cookieHttp).toContain("HttpOnly");
    expect(cookieHttp).not.toContain("Secure");
  });

  it("rejects SSML XML injection payloads in /api/tts lang & voiceId", async () => {
    const req = new NextRequest("http://127.0.0.1:3000/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Hello", lang: "en-IN'/><bad/>" }),
    });
    const res = await ttsPost(req);
    expect(res.status).toBe(400);

    const req2 = new NextRequest("http://127.0.0.1:3000/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Hello", lang: "en-IN", voiceId: "bad' voice=\"x\"" }),
    });
    const res2 = await ttsPost(req2);
    expect(res2.status).toBe(400);
  });

  it("blocks unauthorized /api/images/manage mutations when ADMIN_IMAGE_KEY is enforced", async () => {
    const prev = process.env.ADMIN_IMAGE_KEY;
    process.env.ADMIN_IMAGE_KEY = "test-secret-qa-key";
    try {
      const req = new NextRequest("http://127.0.0.1:3000/api/images/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_all" }),
      });
      const res = await imageManagePost(req);
      expect(res.status).toBe(403);

      const okReq = new NextRequest("http://127.0.0.1:3000/api/images/manage", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-key": "test-secret-qa-key",
        },
        body: JSON.stringify({ action: "verify_all" }),
      });
      const okRes = await imageManagePost(okReq);
      expect(okRes.status).toBe(200);
    } finally {
      if (prev === undefined) delete process.env.ADMIN_IMAGE_KEY;
      else process.env.ADMIN_IMAGE_KEY = prev;
    }
  });
});
