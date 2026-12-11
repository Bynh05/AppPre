/**
 * Locket_Photobooth.js — Proxy toàn bộ /generateFilteredImage (khung + photobooth + filter AI)
 * sang Backend Vercel.
 *  - iOS < 27: http-request -> $httpClient.post -> $done({ response })  (httpclient-v6)
 *  - iOS >= 27: http-request gọi Vercel và lưu kết quả, cho request đi tiếp;
 *               http-response thay body/status bằng kết quả đã lưu (httpclient-v7-resp).
 *    Lý do: trên iOS 27 Locket bỏ qua phản hồi giả $done({ response }) ở pha http-request.
 */
(() => {
  const TARGET_URL = "https://hnyb05-locket.vercel.app/api/generateFilteredImage";
  const STORE_KEY = "HNYB05_PB_RESULT";
  const RESULT_MAX_AGE_MS = 120000;
  const FORWARD_HEADERS = {
    authorization: "Authorization",
    "content-type": "Content-Type",
    "user-agent": "User-Agent",
    "accept-language": "Accept-Language",
    "x-firebase-appcheck": "x-firebase-appcheck",
  };

  const isResponsePhase = typeof $response !== "undefined" && $response;

  function readStore() {
    try {
      const raw = typeof $persistentStore !== "undefined" && $persistentStore.read(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeStore(value) {
    try {
      if (typeof $persistentStore !== "undefined") {
        $persistentStore.write(value ? JSON.stringify(value) : "", STORE_KEY);
      }
    } catch {
      // ignore
    }
  }

  // ---------- PHA HTTP-RESPONSE (iOS >= 27) ----------
  if (isResponsePhase) {
    const saved = readStore();
    if (!saved || !saved.body || Date.now() - Number(saved.ts || 0) > RESULT_MAX_AGE_MS) {
      console.log("[hnyb05-pb] response phase: no saved result, pass-through");
      return $done({});
    }
    writeStore(null);
    console.log(`[hnyb05-pb] response phase: replace body status=${saved.status} len=${saved.body.length}`);
    return $done({
      status: saved.status || 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
      body: saved.body,
    });
  }

  // ---------- PHA HTTP-REQUEST ----------
  if (typeof $request === "undefined" || !$request || typeof $httpClient === "undefined") {
    return $done({});
  }

  const srcHeaders = $request.headers || {};
  let userAgent = "";
  for (const key of Object.keys(srcHeaders)) {
    if (key.toLowerCase() === "user-agent") userAgent = String(srcHeaders[key]);
  }
  const iosMatch = userAgent.match(/iPhone\/(\d+)/i);
  const useResponsePhase = Boolean(iosMatch && Number(iosMatch[1]) >= 27);

  const rawBody =
    typeof $request.body === "string"
      ? $request.body
      : $request.body
        ? JSON.stringify($request.body)
        : "{}";

  const headers = {
    "Content-Type": "application/json",
    "X-Hnyb05-Proxy": useResponsePhase ? "httpclient-v7-resp" : "httpclient-v6",
  };
  for (const key of Object.keys(srcHeaders)) {
    const canonical = FORWARD_HEADERS[key.toLowerCase()];
    if (canonical && srcHeaders[key] !== undefined && srcHeaders[key] !== null) {
      headers[canonical] = String(srcHeaders[key]);
    }
  }

  console.log(
    `[hnyb05-pb] forwarding ${rawBody.length} bytes to Vercel mode=${useResponsePhase ? "resp-phase" : "synthetic"}`,
  );

  writeStore(null);

  $httpClient.post(
    {
      url: TARGET_URL,
      headers,
      body: rawBody,
      timeout: 50,
    },
    (err, resp, data) => {
      const hasData = typeof data === "string" && data.length > 0;
      let status = Number((resp && (resp.status || resp.statusCode)) || 200);
      let bodyStr = hasData ? data : "{}";

      if (err || (!resp && !hasData)) {
        status = 502;
        bodyStr = JSON.stringify({
          error: "Proxy request to hnyb05 backend failed",
          detail: String(err || "empty response"),
        });
        console.log(`[hnyb05-pb] upstream error: ${String(err || "empty response")}`);
      } else {
        console.log(
          `[hnyb05-pb] upstream status=${status} len=${bodyStr.length} preview=${bodyStr.slice(0, 64)}`,
        );
      }

      if (useResponsePhase) {
        writeStore({ ts: Date.now(), status, body: bodyStr });
        // Cho request đi tiếp tới server Locket; pha http-response sẽ thay body bằng kết quả Vercel.
        return $done({});
      }

      return $done({
        response: {
          status,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
          body: bodyStr,
        },
      });
    },
  );
})();
